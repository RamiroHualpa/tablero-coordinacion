# Base de datos y acceso

Guía de la base PostgreSQL del tablero (Supabase): tablas, roles y alcances, seguridad por fila (RLS), cómo agregar una tabla y cómo correr las pruebas. El modelo sale de la sección 5 de [`arquitectura.md`](arquitectura.md); la spec está en `openspec/changes/base-de-datos-y-acceso/`.

## Principios

- **La clave `anon` es pública.** La única barrera entre un usuario y los datos de otra comisión es la seguridad por fila de la propia base. Por eso `anon` no tiene ningún privilegio y todas las tablas tienen RLS.
- **Defensa en dos capas.** Cada operación necesita el privilegio de tabla o columna *y* una política que la admita. Sin privilegio o sin política, no pasa.
- **Los hechos entran solo por funciones `security definer`.** Ningún rol del tablero, ni `admin`, inserta, actualiza o borra alumnos, inscripciones, resultados, series, snapshots ni indicadores. Tampoco `alerta`: la abre y cierra el cálculo de indicadores y se gestiona con funciones definidoras (changes 7 y 10).
- **Registro cerrado.** No hay creación automática de perfiles. Una cuenta sin perfil activo no ve ninguna fila.
- **Nada se borra en cascada.** Las claves foráneas de catálogo y hechos son `ON DELETE RESTRICT`; la baja es un estado. Solo `perfil`, `alcance` y `vista_guardada` siguen al usuario eliminado de `auth.users`.

## Migraciones

En `supabase/migrations/`, con el prefijo `20261201` de este change. Se aplican en orden de nombre sobre una base vacía que ya tenga el esquema `auth` (Supabase lo trae), sin extensiones.

| Archivo | Contenido |
|---|---|
| `20261201000100_utilidades.sql` | `tocar_actualizado_en()` y privilegios por defecto cerrados para `anon` y `authenticated` |
| `20261201000200_catalogo.sql` | `carrera`, `campus`, `periodo`, `materia`, `dictado`, `comision`, `docente_comision`, `actividad` |
| `20261201000300_acceso.sql` | `perfil`, `alcance`, `rol_capacidad` (con su matriz) y los disparadores de referencia de alcance y de último administrador |
| `20261201000400_hechos.sql` | `alumno`, `inscripcion`, `snapshot`, `resultado`, `resultado_historial`, `estado_alumno` |
| `20261201000500_indicadores_y_gestion.sql` | `indicador_comision`, `alerta`, `bitacora`, `vista_guardada` |
| `20261201000600_funciones_de_alcance.sql` | las 14 funciones de alcance |
| `20261201000700_rls_y_permisos.sql` | RLS, políticas, `GRANT` y permisos de columna |

El change 4 (`20261202`) agrega la RPC `ingestar_snapshot` y sus funciones internas: ver [`ingesta.md`](ingesta.md). `ingestar_snapshot` es la única función con `EXECUTE` para `authenticated` fuera de las 14 de alcance y las seis del change 7.

El change 7 (`20261203`) agrega los umbrales, el esquema interno `calculo`, el cálculo de indicadores y alertas y la gestión de alertas: ver [`indicadores.md`](indicadores.md). Agrega `indicador_dictado` e `indicador_carrera` (lectura por alcance de dictado y de carrera; nadie escribe por la API), columnas a `estado_alumno`, `indicador_comision` y `alerta`, una restricción CHECK en `dictado.umbrales` y seis funciones para `authenticated`: `umbrales_por_defecto`, `validar_umbrales`, `umbrales_efectivos`, `recalcular_dictado`, `gestionar_alerta` y `gestionar_alertas`.

Prefijos reservados para el resto: change 4 `20261202`, change 7 `20261203`, changes 9 a 12 `20261209` a `20261212`, change 13 `20261213`.

## Tablas

```
 Catálogo                                   Hechos (los escribe la ingesta)
 ────────                                   ────────────────────────────────
 carrera ─< materia ─< dictado >─ periodo   alumno >─ campus
   │                    │   └─ campus          │
   │                    ├─< comision ─< docente_comision
   │                    │     │                │
   │                    │     └─< inscripcion >┘
   │                    └─< actividad         │ (id, comision_id)
   │                                           ├─< resultado >─ actividad
   │                                           │      └─< resultado_historial
   │                                           └─< estado_alumno >─ snapshot >─ comision
 Indicadores y gestión                                        └─ subido_por ─ auth.users
 ─────────────────────
 indicador_comision >─ comision        Acceso
 alerta (ámbito comision|dictado|carrera, sin FK)   ──────
 bitacora >─ perfil, alerta (opcional)  auth.users ─1:1─ perfil ─< alcance (carrera|dictado|comision, sin FK)
 vista_guardada >─ perfil               rol_capacidad (rol × capacidad)
```

Convenciones: nombres en español, `snake_case`, singular; `id uuid default gen_random_uuid()` (salvo `perfil` y `rol_capacidad`); `creado_en` y `actualizado_en` en todas, con el disparador común. `resultado`, `resultado_historial` y `estado_alumno` repiten `comision_id` para que la política compare contra un conjunto sin unir; una clave foránea compuesta `(inscripcion_id, comision_id)` hacia `inscripcion` impide que difieran.

## Roles, capacidades y alcances

`perfil.rol` es un rol de aplicación (los usuarios de Supabase comparten el rol de PostgreSQL `authenticated`). `rol_capacidad` define qué puede hacer cada uno:

| Rol | `ingestar` | `catalogo_escribir` | `gestion_escribir` | `usuarios_administrar` |
|---|:-:|:-:|:-:|:-:|
| `admin` | sí | sí | sí | sí |
| `coordinacion_carrera` | sí | sí | sí | |
| `coordinacion_materia` | sí | | sí | |
| `tutor` | sí | | | |
| `lectura` | | | | |

`alcance(user_id, tipo, ref_id)` dice **dónde**: `carrera` cubre sus materias, dictados y comisiones; `dictado` cubre sus comisiones; `comision` solo esa comisión. La cobertura es descendente: una comisión no alcanza su dictado. Permiso efectivo = capacidad del rol ∩ cobertura del alcance. El administrador cubre todo sin alcances.

**Alcanzado** (da acceso a los datos) y **visible** (suma los ancestros, solo da contexto: nombre, reglas, umbrales del dictado de la propia comisión) son conjuntos distintos.

### Funciones de alcance

Todas `SECURITY DEFINER`, con `search_path = public, pg_temp`, ejecutables solo por `authenticated`.

| Función | Devuelve |
|---|---|
| `id_usuario()`, `perfil_activo()`, `rol_usuario()`, `es_admin()`, `tiene_capacidad(text)` | identidad, perfil activo, rol (nulo sin perfil activo), administrador, capacidad |
| `carreras_alcanzadas()`, `dictados_alcanzados()`, `comisiones_alcanzadas()` | `setof uuid` cubierto por los alcances (hacia abajo) |
| `dictados_visibles()`, `carreras_visibles()` | alcanzados más sus ancestros, para mostrar contexto |
| `alumnos_visibles()` | alumnos con inscripción en una comisión alcanzada |
| `tiene_alcance(tipo, ref)` | ¿cubre algún alcance ese nodo? Para RPC, `alerta` y `bitacora` |
| `perfiles_del_alcance()` | `user_id, nombre, rol` (nunca email) del perfil propio, de administración y de quienes comparten alguna comisión; sirve para mostrar autores y responsables |
| `usuarios_sin_perfil()` | `user_id, email, ultimo_ingreso` de los invitados sin perfil; solo `admin` |

Un perfil ausente o inactivo no tiene rol, capacidades ni conjuntos de alcance.

## Políticas

| Tabla | Lectura | Escritura |
|---|---|---|
| `carrera` | carreras visibles | `admin` |
| `campus`, `periodo` | cualquier perfil activo | `admin` |
| `materia` | carreras visibles | `catalogo_escribir` con alcance de carrera |
| `dictado` | dictados visibles | ídem; `UPDATE` solo `reglas`, `umbrales`, `estado` |
| `comision` | comisiones alcanzadas | `catalogo_escribir` con alcance; `UPDATE` solo `nombre`, `estado` |
| `docente_comision` | comisiones alcanzadas | ninguna |
| `actividad` | dictados visibles | `UPDATE` solo `clave`, `tipo`, `obligatoria`, `aprobacion_min`, `aprobacion_etiquetas`, `incluida`, `clasificada`; sin `INSERT` ni `DELETE` |
| `alumno` | alumnos visibles | ninguna |
| `inscripcion`, `resultado`, `resultado_historial`, `estado_alumno`, `indicador_comision` | comisiones alcanzadas | ninguna |
| `indicador_dictado` | dictados alcanzados (un tutor no los ve) | ninguna |
| `indicador_carrera` | carreras alcanzadas | ninguna |
| `snapshot` | comisiones alcanzadas, y las cargas propias con perfil activo | ninguna |
| `alerta` | `tiene_alcance(ambito, ambito_id)` | **ninguna** (funciones definidoras) |
| `bitacora` | `tiene_alcance(ambito, ambito_id)` | solo `INSERT` con `gestion_escribir`, alcance y `autor_id = id_usuario()`; sin `UPDATE` ni `DELETE` |
| `vista_guardada` | las propias y las compartidas | solo el dueño |
| `perfil`, `alcance` | las propias, o todas con `usuarios_administrar` | `usuarios_administrar` |
| `rol_capacidad` | cualquier perfil activo | ninguna |

Un `UPDATE` o `DELETE` que una política deja sin filas no falla: afecta cero filas. Un `INSERT` rechazado por política o sin privilegio falla con SQLSTATE `42501`.

## Registro cerrado y primer administrador

- No hay disparador sobre `auth.users`: invitar a alguien no le da perfil. El administrador lo ve en `usuarios_sin_perfil()`, le crea el perfil y le asigna alcances desde el tablero (change 9).
- Un disparador impide dejar al sistema sin administrador activo (desactivar, cambiar el rol o borrar al último).
- Un perfil con notas en la bitácora no se borra (la clave es `RESTRICT`): se desactiva con `activo = false`, y `perfiles_del_alcance()` conserva su nombre.
- `supabase/config.toml` declara `enable_signup = false`; es documentación y no un control de seguridad: aunque el registro quedara abierto, una cuenta sin perfil no ve nada. La guía del change 13 indica también cerrarlo en el panel de Supabase.

**Primer administrador.** Como nadie tiene todavía `usuarios_administrar`, el primero se crea una sola vez desde el *SQL editor* de Supabase (que corre con privilegios de dueño), después de invitarlo desde el panel:

```sql
INSERT INTO public.perfil (user_id, nombre, rol)
SELECT id, 'Nombre y apellido', 'admin' FROM auth.users WHERE email = '<correo del administrador>';
```

## Cómo agregar una tabla con su RLS

1. Migración propia con el prefijo del change (ver arriba). La tabla lleva `id uuid ... gen_random_uuid()`, `creado_en`, `actualizado_en` y su disparador `BEFORE UPDATE ... tocar_actualizado_en()`.
2. `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` en la misma migración. Sin políticas, nadie del tablero ve filas.
3. Escribir las políticas con `col IN (SELECT conjunto())` y, solo para quien corresponda, el `GRANT` mínimo (con lista de columnas si no son todas). Las tablas nuevas nacen sin privilegios para `anon` y `authenticated`: nada se concede por omisión.
4. Si hay vistas: `WITH (security_invoker = true)`; no se usan vistas materializadas (no admiten RLS).
5. Sumar la tabla a `MATRIZ_DE_LECTURA` en `supabase/pruebas/matriz.ts` (conteo por rol sobre los datos de prueba) y a `PRIVILEGIOS_ESPERADOS` en `auditoria-de-tablas.test.ts`, y escribir las pruebas de escritura permitida y denegada. La auditoría de cobertura falla mientras la tabla no figure.
6. Las funciones nuevas: `SECURITY DEFINER` solo si hace falta, con `SET search_path = public, pg_temp`, y `GRANT EXECUTE` explícito a `authenticated` (las funciones nacen sin `EXECUTE` para `PUBLIC` y `anon`).

## Pruebas

Corren con PGlite (PostgreSQL en WebAssembly, paquete npm): sin servicios, sin red y sin variables de entorno de Supabase.

```bash
npm ci
npm test -w supabase          # toda la suite (~30 s)
npm run lint -w supabase
npm run typecheck -w supabase
```

Un solo archivo: `npx vitest run pruebas/rls-lectura.test.ts` desde `supabase/`.

Cómo está armado el arnés (`supabase/pruebas/`):

- `stub_auth.sql` reemplaza el esquema `auth` de Supabase (`users`, `uid()`, `role()`, `jwt()`) y los roles `anon`, `authenticated` y `service_role`, e imita los privilegios por defecto de Supabase sobre `public` para que las migraciones tengan que quitarlos.
- `crearBase()` aplica el reemplazo y todas las migraciones reales en orden; si una falla, el error nombra el archivo y la línea.
- `como(db, usuario, fn)` abre una transacción, fija `request.jwt.claim.sub`, hace `SET LOCAL ROLE authenticated` (o `anon` con `null`) y siempre termina con `ROLLBACK`. `cliente.intentar(sql)` ejecuta dentro de un punto de guardado para comprobar un rechazo sin abortar la transacción; `cliente.cambiarA(usuario)` cambia de identidad dentro de la misma prueba.
- `comoDueno(db, fn)` hace lo mismo con privilegios de dueño, para preparar datos o alterar el esquema sin que quede nada.
- `cargarCatalogo`, `agregarCarreraAjena`, `cargarHechosMinimos` y `cargarGestionMinima` arman los datos con UUID deterministas por clave natural, a partir de `contrato/ejemplos/sinteticos/catalogo.json`. `crearBaseDePrueba()` los junta. Todos los correos son `@example.edu`.
- `00-canario.test.ts` es la primera prueba: comprueba que `como` no corre como superusuario ni evade RLS. Si PGlite cambiara su semántica de roles, la suite falla en lugar de aprobar en falso.
- `matriz.ts` es la matriz de filas visibles por rol y tabla; `auditoria.ts` y `auditoria-de-tablas.test.ts` verifican RLS en todas las tablas, vistas con `security_invoker`, convenciones y privilegios exactos.

### Diferencias con Supabase

- PGlite 0.6.1 es PostgreSQL 19 en WebAssembly; Supabase corre una versión anterior. Las migraciones usan solo SQL estándar y funciones nativas (`gen_random_uuid()`, `sha256()`), sin extensiones.
- El esquema `auth` de las pruebas es un subconjunto (solo las columnas que usa el modelo). `usuarios_sin_perfil()` lee `auth.users.last_sign_in_at`, que Supabase también tiene.
- Chequeo de humo manual antes de cargar datos reales (guía del change 13): en el SQL editor de Supabase, con usuarios de prueba, comparar los conteos por rol con los de `matriz.ts`.
