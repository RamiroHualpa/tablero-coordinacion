# Design: base-de-datos-y-acceso

## Context

Supabase ofrece PostgreSQL con RLS, PostgREST y Auth. El navegador usa la clave `anon` y, tras el login, el JWT del usuario (rol Postgres `authenticated`, identidad en `auth.uid()`). El modelo sale de la sección 5 de `docs/arquitectura.md`; la ingesta (change 4) y los indicadores (change 7) escriben con funciones `security definer`. No hay PostgreSQL ni Docker local: las pruebas usan PGlite (PostgreSQL 17 en WASM, paquete npm), que soporta RLS, roles y `SET ROLE`. Ver `proposal.md` para el motivo.

## Goals / Non-Goals

**Goals:**
- Un modelo completo y estable que los changes 4, 7 a 12 usen sin migraciones de rescate.
- Aislamiento por alcance verificado por pruebas por rol, con un canario que detecta si el arnés evade RLS.
- Que las escrituras de hechos sean imposibles para cualquier usuario del tablero, incluido el administrador.

**Non-Goals:**
- Particionado, vistas materializadas o réplicas: el volumen (~90 000 resultados por periodo) no lo justifica.
- Multi-organización (un proyecto de Supabase por institución): la v1 es una institución, varias carreras y campus.

## Decisiones

### Migraciones (nombres reservados; los otros changes agregan las suyas con prefijo posterior)

| Archivo | Contenido |
|---|---|
| `20261201000100_utilidades.sql` | `tocar_actualizado_en()` y convenciones |
| `20261201000200_catalogo.sql` | `carrera`, `campus`, `periodo`, `materia`, `dictado`, `comision`, `docente_comision`, `actividad` |
| `20261201000300_acceso.sql` | `perfil`, `alcance`, `rol_capacidad` (con su carga inicial), disparadores de integridad |
| `20261201000400_hechos.sql` | `alumno`, `inscripcion`, `snapshot`, `resultado`, `resultado_historial`, `estado_alumno` |
| `20261201000500_indicadores_y_gestion.sql` | `indicador_comision`, `alerta`, `bitacora`, `vista_guardada` |
| `20261201000600_funciones_de_alcance.sql` | funciones auxiliares de la lista que sigue, incluidas `perfiles_del_alcance()` y `usuarios_sin_perfil()` |
| `20261201000700_rls_y_permisos.sql` | `ENABLE ROW LEVEL SECURITY`, políticas, `GRANT`/`REVOKE`, permisos de columna |

Reservas de prefijo (cada change usa el suyo y no comparte día con otro): change 3 → `20261201…`; change 4 → `20261202…`; change 7 → `20261203…`; change 13 (`ping()`) → `20261213…`; si los changes 9 a 12 agregaran migraciones, usan `20261209…` a `20261212…` según su número. Todas en `supabase/migrations/`. Cada change que agrega una tabla agrega también su RLS y su entrada en la matriz de pruebas por rol.

### Tablas (columnas relevantes; `id uuid pk`, `creado_en`, `actualizado_en` implícitos salvo indicación)

**Catálogo**
- `carrera(codigo uk, nombre)`; `campus(alias uk, url, sede)`; `periodo(codigo uk, nombre, inicio date, fin date)`.
- `materia(carrera_id fk, codigo, nombre, anio_plan smallint, uk(carrera_id, codigo))`.
- `dictado(materia_id fk, periodo_id fk, campus_id fk, moodle_course_id int, nombre_curso, reglas jsonb='{}', umbrales jsonb='{}', estado ∈ {activo, cerrado}='activo', uk(campus_id, moodle_course_id))`.
- `comision(dictado_id fk, moodle_group_id int, nombre, estado ∈ {activa, cerrada}='activa', uk(dictado_id, moodle_group_id))`.
- `docente_comision(comision_id fk, moodle_user_id int, nombre, rol ∈ {tutor, profesor, coordinador, otro}, uk(comision_id, moodle_user_id))`.
- `actividad(dictado_id fk, cmid int, modulo ∈ {assign, quiz, forum, lesson, workshop, otro}, titulo, seccion null, vence timestamptz null, nota_max numeric null, escala jsonb null, visible bool, clave text null, tipo ∈ {tp, parcial, recuperatorio, tpi, cierre_unidad, cuestionario, otro}='otro', obligatoria bool=false, aprobacion_min numeric null, aprobacion_etiquetas text[] null, incluida bool=false, clasificada bool=false, uk(dictado_id, cmid), uk parcial(dictado_id, clave) where clave is not null)`.

**Hechos** (todas con `comision_id` donde corresponde, para que RLS filtre sin uniones)
- `alumno(campus_id fk, moodle_user_id int, apellido, nombres, uk(campus_id, moodle_user_id))`.
- `inscripcion(alumno_id fk, comision_id fk, estado ∈ {activa, baja}, motivo_baja ∈ {suspendido_en_moodle, ausente_del_snapshot} null, baja_en null, primera_vez_visto, ultima_vez_visto, uk(alumno_id, comision_id))`.
- `snapshot(dictado_id fk, comision_id fk, fecha_corte, modo ∈ {tutor, materia, coordinacion}, subido_por uuid fk→auth.users on delete set null, subido_en, version_contrato, herramienta, hash char(64), resumen jsonb, errores jsonb null, estado ∈ {aplicado, rechazado}, uk parcial(comision_id, hash) where estado='aplicado')`.
- `resultado(inscripcion_id fk, actividad_id fk, comision_id fk, entrega ∈ {entregada, borrador, sin_entrega, no_aplica}, entregada_en null, correccion ∈ {corregida, pendiente, no_aplica}, nota numeric null, nota_texto null, calificada_en null, snapshot_id fk, vigente_desde timestamptz, uk(inscripcion_id, actividad_id))`.
- `resultado_historial(resultado_id fk, inscripcion_id, actividad_id, comision_id, entrega, entregada_en, correccion, nota, nota_texto, calificada_en, vigente_desde, vigente_hasta, reemplazado_por_snapshot_id fk)`: guarda el estado **anterior**; la línea de tiempo completa es historial ordenado + fila vigente.
- `estado_alumno(snapshot_id fk, inscripcion_id fk, comision_id fk, fecha_corte, activo_en_moodle bool, acceso_materia text ∈ {registrado, nunca, sin_dato}='sin_dato', ultimo_acceso_materia null, acceso_campus text ∈ {registrado, nunca, sin_dato}='sin_dato', ultimo_acceso_campus null, entregadas int, vencidas_sin_entregar int, dias_sin_abrir int null, clasificacion text null ∈ {activo, en_riesgo, inactivo, baja}, motivos text[] null, uk(snapshot_id, inscripcion_id))`.

**Indicadores y gestión**
- `indicador_comision(comision_id fk, fecha date, snapshot_id fk null, matriculados, activos, en_riesgo, inactivos, bajas int, tasa_desercion numeric, entregas_al_dia numeric, correccion_pendiente int, espera_max_dias numeric, frescura_horas numeric, calculado_en, uk(comision_id, fecha))`. Es **tabla** (no vista materializada) porque las vistas materializadas no admiten RLS. La rellena el change 7.
- `alerta(clave text, tipo, nivel ∈ {aviso, critica}, ambito ∈ {comision, dictado, carrera}, ambito_id uuid, valor numeric, umbral numeric, estado ∈ {abierta, en_revision, resuelta, descartada}='abierta', responsable_id uuid null fk→perfil, notas text null, abierta_en, cerrada_en null, uk parcial(clave) where estado in ('abierta','en_revision'))`. `clave` identifica la condición (por ejemplo `desercion:<comision_id>`) para que el change 7 abra y cierre sin duplicar.
- `bitacora(ambito ∈ {comision, dictado, carrera}, ambito_id uuid, fecha date, texto, autor_id uuid fk→perfil, alerta_id fk null, automatica boolean not null default false)`. `automatica` marca las entradas que genera el tablero (cambios de estado, asignaciones, reglas, umbrales, alcances); las notas y decisiones humanas la dejan en falso.
- `vista_guardada(usuario_id fk→perfil, nombre, definicion jsonb, compartida bool=false)`.

**Acceso**
- `perfil(user_id uuid pk fk→auth.users on delete cascade, nombre, rol ∈ {admin, coordinacion_carrera, coordinacion_materia, tutor, lectura}, activo bool=true)`.
- `alcance(user_id fk→perfil on delete cascade, tipo ∈ {carrera, dictado, comision}, ref_id uuid, uk(user_id, tipo, ref_id))`. `ref_id` es polimórfico, sin FK; un disparador `BEFORE INSERT OR UPDATE` verifica que exista en la tabla del `tipo`.
- `rol_capacidad(rol, capacidad, pk(rol, capacidad))` con la matriz de la spec, cargada por la propia migración.

### Funciones de alcance (nombres y firmas estables)

Todas `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp`, `REVOKE ALL … FROM PUBLIC`, `GRANT EXECUTE … TO authenticated`.

| Función | Devuelve |
|---|---|
| `id_usuario()` | `auth.uid()` |
| `perfil_activo()` | boolean |
| `rol_usuario()` | rol del perfil activo, o nulo |
| `es_admin()` | boolean |
| `tiene_capacidad(p_cap text)` | boolean |
| `carreras_alcanzadas()` | `setof uuid`: admin → todas; si no, las de alcances `carrera` |
| `dictados_alcanzados()` | `setof uuid`: alcances `dictado` ∪ dictados de las carreras alcanzadas |
| `comisiones_alcanzadas()` | `setof uuid`: alcances `comision` ∪ comisiones de los dictados alcanzados |
| `dictados_visibles()` | alcanzados ∪ dictado de cada comisión alcanzada |
| `carreras_visibles()` | alcanzadas ∪ carrera de cada dictado visible |
| `alumnos_visibles()` | alumnos con inscripción en una comisión alcanzada |
| `tiene_alcance(p_tipo text, p_ref uuid)` | `p_ref` ∈ conjunto alcanzado del tipo; para uso en RPC y para `alerta`/`bitacora` |
| `perfiles_del_alcance()` | `table(user_id uuid, nombre text, rol text)`: el perfil propio y los perfiles (activos o no, para conservar el nombre de autores y responsables que ya no están) con algún alcance que intersecta el del usuario; `admin` ve todos. Sirve para mostrar autores de bitácora, responsables de alertas y quien subió una carga, sin abrir la lectura de `perfil` |
| `usuarios_sin_perfil()` | `table(user_id uuid, email text, ultimo_ingreso timestamptz)`: usuarios de `auth.users` sin fila en `perfil`; solo `admin` (`es_admin()`), cualquier otro recibe cero filas. Sirve para asignar rol tras la invitación |

Las políticas usan `col IN (SELECT comisiones_alcanzadas())`: la subconsulta no correlacionada se evalúa una vez por consulta (InitPlan) y evita el costo por fila de llamar una función escalar.

### Políticas (resumen)

| Tabla | SELECT | Escritura |
|---|---|---|
| `carrera` | `id IN carreras_visibles()` | `es_admin()` |
| `campus`, `periodo` | `perfil_activo()` | `es_admin()` |
| `materia` | `carrera_id IN carreras_visibles()` | `tiene_capacidad('catalogo_escribir') AND carrera_id IN carreras_alcanzadas()` |
| `dictado` | `id IN dictados_visibles()` | ídem vía carrera de la materia; `UPDATE` solo `reglas`, `umbrales`, `estado` |
| `comision` | `id IN comisiones_alcanzadas()` | `catalogo_escribir` y `dictado_id IN dictados_alcanzados()` |
| `docente_comision` | `comision_id IN comisiones_alcanzadas()` | ninguna |
| `actividad` | `dictado_id IN dictados_visibles()` | `UPDATE` de `clave, tipo, obligatoria, aprobacion_min, aprobacion_etiquetas, incluida, clasificada` con `catalogo_escribir` y `dictado_id IN dictados_alcanzados()`; sin `INSERT`/`DELETE` |
| `alumno` | `id IN alumnos_visibles()` | ninguna |
| `inscripcion`, `resultado`, `resultado_historial`, `estado_alumno` | `comision_id IN comisiones_alcanzadas()` | ninguna |
| `snapshot` | `comision_id IN comisiones_alcanzadas() OR subido_por = id_usuario()` | ninguna |
| `indicador_comision` | `comision_id IN comisiones_alcanzadas()` | ninguna |
| `alerta` | `tiene_alcance(ambito, ambito_id)` | Ninguna escritura directa: sin `INSERT`, `UPDATE` ni `DELETE` para `authenticated`. Las abre y cierra el cálculo del change 7 y se gestionan solo con `gestionar_alerta` / `gestionar_alertas` (security definer) |
| `bitacora` | `tiene_alcance(ambito, ambito_id)` | `INSERT` (incluida la columna `automatica`) con `gestion_escribir`, alcance y `autor_id = id_usuario()`; sin `UPDATE`/`DELETE` |
| `vista_guardada` | `usuario_id = id_usuario() OR (compartida AND perfil_activo())` | dueño: `usuario_id = id_usuario()` |
| `perfil` | `user_id = id_usuario() OR tiene_capacidad('usuarios_administrar')` | `usuarios_administrar` |
| `alcance` | ídem | `usuarios_administrar` |
| `rol_capacidad` | `perfil_activo()` | ninguna |

Los `GRANT` coinciden con la tabla: `authenticated` solo recibe `SELECT` donde hay lectura, y `INSERT`/`UPDATE` (con lista de columnas cuando corresponde) donde hay escritura. `anon` no recibe nada (`REVOKE ALL … FROM anon` y `ALTER DEFAULT PRIVILEGES` para tablas futuras). Defensa en dos capas: sin privilegio y sin política.

### Decisiones técnicas

1. **Roles de aplicación en `perfil.rol`, no roles de PostgreSQL.** Los usuarios de Supabase comparten el rol `authenticated`. La diferencia de permisos se resuelve en las políticas con `tiene_capacidad` y alcances. Permiso efectivo = capacidad del rol ∩ cobertura del alcance; por eso no hace falta un disparador que ate rol con tipo de alcance (un tutor con alcance de carrera vería la carrera pero solo con capacidades de tutor).
2. **Tabla de capacidades en lugar de literales de rol en las políticas.** Cambiar quién puede hacer qué es un `UPDATE` de `rol_capacidad` en una migración, no reescribir políticas. Supuesto registrado: coordinación de materia **no** escribe catálogo (la arquitectura dice «solo admin y coordinación de carrera»); ampliarlo es agregar una fila.
3. **`carreras_visibles`/`dictados_visibles` para contexto.** Un tutor necesita el dictado de su comisión (nombre, reglas) sin ver comisiones hermanas. Se separa «alcanzado» (cubre hacia abajo, da acceso a datos) de «visible» (suma los ancestros, solo da acceso al contexto).
4. **`comision_id` denormalizado en `resultado`, `resultado_historial`, `estado_alumno`.** La política queda en una comparación contra un conjunto, sin unir con `inscripcion`. Costo: 16 bytes por fila y un CHECK (a cargo de la RPC) de coherencia. Alternativa descartada: política con `EXISTS` a `inscripcion`, que degrada con 90 000 filas.
5. **Hechos con `ON DELETE RESTRICT`**: nada borra datos en cascada. La baja es un estado. Evita que un error de catálogo destruya historia.
6. **Último administrador protegido por disparador** (`BEFORE UPDATE OR DELETE ON perfil`): impide dejar el sistema sin administrador activo.
7. **Sin disparador de alta de perfil** sobre `auth.users`: el patrón habitual de Supabase (crear perfil al registrarse) se evita a propósito; el administrador crea el perfil y los alcances.
8. **`supabase/config.toml` solo con `[auth] enable_signup = false`** y metadatos. El CLI de Supabase no se usa en local (requiere Docker); el archivo documenta la intención y sirve si más adelante se usa `supabase db push --db-url`. La seguridad no depende de él (RLS + sin perfil).
9. **Vistas con `security_invoker = true`** obligatorio; una prueba recorre `pg_views`/`pg_class` y falla si una vista de `public` no lo tiene.
10. **Sin extensiones.** `gen_random_uuid()` y `sha256()` son nativas desde PostgreSQL 13 y 11, y existen en PGlite y en Supabase. Evita depender de contribs distintos entre PGlite y producción.
11. **Arnés.** `supabase/pruebas/`: `stub_auth.sql` (schema `auth`, `users(id uuid pk, email text)`, `uid()`, `role()`, `jwt()`, roles `anon`/`authenticated`/`service_role` con `NOLOGIN`), `arnes.ts` (`crearBase`, `como`, `cargarCatalogo`, `agregarCarreraAjena`), archivos `*.test.ts` por tema (`esquema`, `rls-lectura`, `rls-escritura`, `registro-cerrado`, `funciones-de-alcance`, `auditoria-de-tablas`). Cada prueba corre dentro de `como(...)`, que abre `BEGIN`, `SET LOCAL ROLE`, `set_config('request.jwt.claim.sub', …, true)` y termina con `ROLLBACK`; la base se crea una vez por archivo (`beforeAll`) y los datos de prueba (catálogo sintético + hechos mínimos) se cargan una vez.
12. **Canario de RLS**: primera prueba de la suite: con el catálogo cargado, un usuario sin perfil cuenta cero filas en `carrera` y, además, `current_user` dentro de `como` es `authenticated` y no es superusuario. Si PGlite cambiara su semántica de roles, la suite falla en lugar de aprobar en falso.
13. **UUID deterministas en pruebas.** `cargarCatalogo` deriva UUID de `sha256(tabla/clave natural)` con formato de versión 5, de modo que las pruebas escriban literales cortos de ayuda (`ids.comision('PROG3','sede-a',1)`).
14. **Hechos mínimos de prueba.** `supabase/pruebas/hechos-minimos.ts` inserta con privilegios de dueño 2 comisiones × 3 alumnos × 3 actividades, un alumno en las dos, para que las pruebas de lectura tengan qué contar. La ingesta real se prueba en el change 4.

## Risks / Trade-offs

- [PGlite difiere de PostgreSQL de Supabase] → solo se usan funciones nativas y estándar; la guía del change 13 incluye un chequeo de humo manual con el SQL editor de Supabase (conteos por rol con usuarios de prueba).
- [Políticas con subconsultas lentas con más datos] → conjuntos no correlacionados + índices por `comision_id`; la prueba de plan verifica el uso del índice; si hiciera falta, se materializa el alcance efectivo por usuario.
- [Un rol nuevo en el futuro obliga a revisar políticas] → las políticas dependen de capacidades; solo hay que agregar filas a `rol_capacidad`.
- [El administrador puede verlo todo, incluidos datos personales mínimos] → esperado; la minimización (sin email ni DNI) y la bitácora de Supabase son las medidas; no hay vista de «super-lectura» extra.
- [Un tutor con alcance de carrera por error vería todo] → mitigado por pantalla de administración con resumen de alcances (change 9); no se agrega un disparador rol↔tipo para no rigidizar.

## Supuestos

- Una institución por proyecto de Supabase; carreras y campus conviven.
- `moodle_user_id`, `moodle_course_id`, `moodle_group_id` y `cmid` caben en `integer` (< 2 147 483 648).
- Coordinación de materia no escribe catálogo en la v1 (ver decisión 2).
- `lectura` ve según sus alcances; sin alcances ve solo `campus`, `periodo` y `rol_capacidad`.
- Las alertas las abre y cierra el change 7 con funciones definidoras; coordinación gestiona estado, responsable y notas, y lo hace con `gestionar_alerta(...)` (change 7), que valida las transiciones y registra la bitácora en una sola operación.
- `estado_alumno.clasificacion` y `motivos` nacen nulos: los completa el cálculo del change 7. `acceso_materia` y `acceso_campus` los escribe la ingesta (change 4) con el estado informado por el contrato.
- `perfiles_del_alcance()` devuelve solo nombre y rol (nunca email); `usuarios_sin_perfil()` es la única vía para que el tablero vea un email de `auth.users`, y solo para `admin`.
- La bitácora es de solo agregado para los usuarios (correcciones se hacen con una nota nueva).
- `supabase/config.toml` no se aplica en local; la desactivación del registro la hace el usuario en el panel (guía del change 13).
- PGlite soporta `SET LOCAL ROLE`, RLS y funciones `security definer` con la semántica de PostgreSQL 17; si algún detalle difiere, se documenta en `docs/base-de-datos.md` y el canario lo detecta.

### Supuestos agregados al implementar

- **Versión de PGlite.** El paquete npm vigente (0.6.1, Apache-2.0) es PostgreSQL 19 en WebAssembly y no 17 como decía el contexto. Las migraciones usan solo SQL estándar y funciones nativas, así que corren igual en la versión que use Supabase; el canario y el chequeo de humo manual del change 13 cubren una diferencia de semántica.
- **Privilegios por defecto.** Supabase otorga a `anon`, `authenticated` y `service_role` todos los privilegios en cada objeto nuevo de `public`. La primera migración los quita para `anon` y `authenticated` (`ALTER DEFAULT PRIVILEGES` en tablas, secuencias y funciones, y `EXECUTE` de funciones a `PUBLIC`), de modo que toda tabla o función de un change posterior nace cerrada y debe conceder lo que necesita. `stub_auth.sql` imita los privilegios por defecto de Supabase para que las pruebas detecten si esa migración faltara. `service_role` conserva los suyos.
- **Listas de columnas.** Además de `actividad` y `dictado`, el `INSERT`/`UPDATE` está limitado por columnas en `carrera`, `campus`, `periodo`, `materia`, `comision`, `perfil`, `alcance`, `bitacora` (solo `INSERT`) y `vista_guardada`. `comision` solo permite actualizar `nombre` y `estado`; `materia`, `codigo`, `nombre` y `anio_plan`. Nadie fija `id`, `creado_en` ni `actualizado_en` desde el tablero, ni mueve una fila a otro padre.
- **Claves foráneas compuestas.** `inscripcion` tiene `UNIQUE (id, comision_id)` y `resultado`, `resultado_historial` y `estado_alumno` referencian `(inscripcion_id, comision_id)`: la base garantiza que el `comision_id` repetido coincida con el de la inscripción, sin depender solo de la RPC.
- **Coherencia de accesos en `estado_alumno`.** Un `CHECK` exige que `ultimo_acceso_materia` y `ultimo_acceso_campus` estén informados si y solo si el acceso es `registrado` (regla `ACCESO_INCOHERENTE` del contrato). `dias_sin_abrir` no tiene `CHECK` de signo para no rechazar una carga por un reloj desfasado.
- **Códigos de error.** El borrado bloqueado por `ON DELETE RESTRICT` falla con SQLSTATE `23001`. Un alcance con `tipo` inválido es rechazado por el disparador de referencia (`23503`) antes de llegar al `CHECK` de dominio (`23514`); cualquiera de los dos lo rechaza.
- **`perfiles_del_alcance()`.** Exige perfil activo. Dos perfiles «comparten alcance» si el alcance del otro cubre alguna comisión que el usuario también cubre. Los perfiles con rol `admin` se incluyen siempre (tienen alcance implícito sobre todo), para que un tutor pueda mostrar el nombre del administrador que escribió una nota; no incluye ni email ni perfiles de otras carreras.
- **Perfiles con historia.** `bitacora.autor_id` es `ON DELETE RESTRICT` y `alerta.responsable_id` `ON DELETE SET NULL`: borrar de `auth.users` a quien escribió una nota falla y el perfil se desactiva (`activo = false`), con lo que su nombre se conserva en `perfiles_del_alcance()`. `snapshot.subido_por` queda nulo si se borra al usuario.
- **Lecturas particulares.** `alumnos_visibles()` incluye todos los alumnos para el administrador (también los sin inscripción). El autor de un `snapshot` lo ve solo si su perfil sigue activo. Ni el administrador ve las vistas guardadas privadas de otro. Un tutor ve las materias de toda su carrera (la política de `materia` es por carrera visible, como en la tabla del diseño).
- **Esquema de `auth` de las pruebas.** `auth.users` tiene `id`, `email`, `last_sign_in_at` y `created_at` (lo que usa el modelo); `usuarios_sin_perfil()` devuelve `ultimo_ingreso` desde `last_sign_in_at`.
- **Primer administrador.** No hay forma de crearlo desde el tablero (nadie tiene todavía `usuarios_administrar`): se crea una vez con el SQL editor de Supabase; el comando está en `docs/base-de-datos.md` y la guía del change 13 lo repite.
- **Sin seed SQL.** Los datos de prueba (catálogo sintético, usuarios, hechos mínimos) los carga el arnés con UUID deterministas; no hay `supabase/seed/seed.sql` porque el proyecto real parte vacío y no debe tener datos de ejemplo. `supabase/seed/` queda reservada.
- **Datos del catálogo en las pruebas.** `cargarCatalogo` marca las actividades del catálogo sintético como `clasificada` e `incluida` (ya traen `tipo` y `obligatoria`); las actividades de la carrera ajena y las insertadas por pruebas quedan sin clasificar.
- **Tiempos de la suite.** Cada archivo de prueba levanta su propia base (el arranque de WASM pesa), así que `vitest.config.ts` limita el paralelismo a 4 procesos para que la prueba de tiempo de `crearBase()` (< 5 s) no falle por contención en equipos con muchos núcleos; la suite completa tarda cerca de 30 s.
- **`npm run typecheck -w supabase`.** Se agrega el script (`tsc --noEmit -p .`) para que los archivos del arnés se verifiquen como los de los otros espacios de trabajo.
