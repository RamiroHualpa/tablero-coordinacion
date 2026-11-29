# Diseño: administracion

## Contexto

Vista de gestión de la sección 9.10 de `docs/arquitectura.md`. Escribe en el catálogo, en `actividad` (clasificación), en `dictado` (`reglas`, `umbrales`, `estado`), en `perfil` y `alcance`, siempre con el cliente y la sesión del usuario: la autoridad es RLS (change 3), la interfaz solo la refleja. Alineado con el diseño del change 3: capacidades `catalogo_escribir` y `usuarios_administrar`, `actividad` solo con `UPDATE` de columnas de clasificación, `dictado` solo con `UPDATE` de `reglas`, `umbrales` y `estado`.

## Carpetas y componentes compartidos

Escribe **solo** en `app/src/vistas/administracion/`:

```
administracion/
├─ index.ts              DefinicionDeVista { id:'administracion', ruta:'/administracion/*', orden:90, roles:[admin, coordinacion_carrera] }
├─ paginas/              catalogo, actividades, reglas, usuarios (esta solo para admin)
├─ datos/                consultas y mutaciones propias (usan useCliente)
├─ validacion/           esquemas del formulario, sugeridor de claves, formulario de umbrales
└─ pruebas/
```

Reusa del change 8: `DefinicionDeVista`, `useSesion`, `useCliente`, `useCatalogo` y `clavesConsulta` (para invalidar), `useDetalleDictado`, `evaluarCondiciones`, `TablaDatos`, `EstadoVacio`, `EstadoError`, `Cargando`, `ModalConfirmar`, tokens de tema. Usa del change 6 `validarReglas`, `evaluarVarios`, `reglas.schema.json` y las plantillas. Los filtros globales solo dan el periodo inicial de los selectores.

Fuera de la carpeta solo agrega dependencias a `app/package.json` (`ajv`, `ajv-formats`, `@uiw/react-codemirror`, `@codemirror/lang-json`) y `docs/administracion.md`. Las entradas que escribe en `bitacora` llevan `automatica = true` (columna del change 3, que el change 10 usa para el conmutador de entradas automáticas).

## Decisiones técnicas

1. **Una vista, cuatro páginas por subruta** (`/administracion/catalogo`, `/actividades`, `/reglas`, `/usuarios`), cargadas de forma diferida. La barra superior muestra solo las permitidas al rol (`usuarios` solo a `admin`).
2. **La seguridad vive en RLS.** La interfaz oculta controles según `useSesion()`, pero toda operación se envía igual y si la base la rechaza se muestra un mensaje de permiso. Nunca se usa `service_role`. Matriz de edición: `carrera`, `campus`, `periodo` → `admin`; `materia`, `dictado`, `comision`, `actividad` → `catalogo_escribir` con alcance sobre la carrera; `perfil`, `alcance` → `usuarios_administrar`.
3. **Escrituras sin RPC.** La base no ofrece funciones de administración en lote (decisión 5 del change 3: solo tablas con políticas). Entonces: (a) un mismo valor para N actividades = una sola sentencia `update … in (ids)`, atómica; (b) valores distintos por fila (sugerencias, copiar clasificación) = una actualización por fila con **compensación**: se guardan los valores previos y, si una falla, se restauran las ya aplicadas. Si el volumen o la fragilidad lo justifican, se pide al change 3 una función `clasificar_actividades(jsonb)`; la v1 no la requiere.
4. **Validación de reglas con lo que ya existe.** (a) JSON válido; (b) JSON Schema 2020-12 `contrato/reglas/reglas.schema.json` con `ajv`; (c) `validarReglas(reglas, catalogo)` del change 6, que ya cubre ids únicos, claves desconocidas, condiciones inexistentes, ciclos, pesos y estado final. La vista no reimplementa ninguna regla semántica: solo traduce los hallazgos (`nivel`, `codigo`, `ruta`, `mensaje`) a marcas en el editor.
5. **Editor de JSON, no constructor visual.** CodeMirror 6 con linting enlazado a las capas anteriores y panel de problemas con salto a la línea. El constructor de bloques queda para una versión posterior; el simulador (change 11) cubre el cambio de parámetros sin tocar JSON.
6. **«Probar» con el evaluador por lotes.** Llama a `evaluarVarios(reglas, catalogo, alumnos)` sobre el detalle ya cargado y agrega por condición y comisión. Es una función pura de `validacion/`; el change 11 hace su propio cálculo sobre el mismo evaluador sin importar esta carpeta.
7. **Control de concurrencia optimista.** `update … where id = ? and actualizado_en = ?`; si afecta 0 filas se trata como conflicto y se muestra la diferencia con la versión actual.
8. **Registro en `bitacora`.** Cada guardado de reglas, umbrales y clasificación inserta una fila (ámbito `dictado`) y cada alta o baja de alcance otra (ámbito del nodo del alcance), con `fecha`, `autor_id = usuario actual`, `automatica = true` y un texto corto generado (no el JSON completo). Requiere `gestion_escribir` y alcance, que `admin` y `coordinacion_carrera` tienen. Los cambios de rol de un perfil no van a la bitácora (no tienen ámbito); quedan en los registros de Supabase.
9. **Sugerencia de claves.** Patrones sobre el título normalizado (sin acentos, minúsculas): `tp|trabajo practico` + número → `tp_<n>`; con `u<n>` o «unidad n» → `tp_u<n>`; `parcial n` → `p<n>`; `recuperatorio`/`recup` → `rec_p<n>`; `tpi|trabajo practico integrador` → `tpi`. Lo que no coincide queda sin sugerencia. Nunca se aplica solo.
10. **`clasificada` como estado explícito.** La ingesta crea actividades con `clasificada = false` e `incluida = false`; la vista pone `clasificada = true` al guardar cualquier clasificación, de modo que «excluida a propósito» y «todavía sin revisar» se distingan.
11. **Usuarios.** La base no permite leer `auth.users` ni perfiles ajenos a quien no administra usuarios. La v1 funciona con el UUID pegado (se copia de Authentication → Users). El change 3 ofrece `usuarios_sin_perfil()` (`security definer`, solo `admin`: `user_id`, `email`, `ultimo_ingreso`), con la que la sección lista a los invitados sin perfil y el administrador les asigna rol; el UUID pegado queda solo como alternativa manual. Solo `admin` administra usuarios; `coordinacion_carrera` no ve la página.
12. **Guardas**: no se puede desactivar ni degradar al propio usuario; el último `admin` activo está protegido por un disparador de la base y la interfaz lo anticipa.
13. **Umbrales con esquema declarativo.** Una lista de campos (clave, etiqueta, tipo, rango, valor por defecto) en `validacion/umbrales.ts` genera el formulario y las validaciones; las claves que no estén en la lista se conservan intactas.
14. **Sin datos de alumnos.** Esta vista no muestra nombres de alumnos; «Probar» muestra solo agregados.
15. **Modo demo.** Las escrituras van al cliente demo en memoria; la lista de usuarios usa los perfiles del seed.

## Entidades

Escribe: `carrera`, `campus`, `periodo`, `materia`, `dictado`, `comision`, `actividad` (solo `clave`, `tipo`, `obligatoria`, `aprobacion_min`, `aprobacion_etiquetas`, `incluida`, `clasificada`), `perfil`, `alcance`, `bitacora` (solo inserta). Lee: lo anterior más el detalle del dictado para «Probar».

## Riesgos

- **Reglas guardadas que rompen el tablero**: mitigado con validación en tres capas y evaluador tolerante en las vistas de lectura.
- **Cambio de clave que invalida reglas**: se detecta y se pide confirmación; las reglas quedarían con aviso `clave_desconocida` hasta corregirlas.
- **Compensación incompleta** si falla la restauración tras un error (decisión 3): se informa exactamente qué filas quedaron distintas y se ofrece reintentar.
- **Edición simultánea**: control optimista con diferencias.
- **Email visible al administrador**: `usuarios_sin_perfil()` muestra el email de los invitados sin perfil solo a `admin`; es la única pantalla del tablero que lo muestra y no se guarda en ninguna tabla.

## Supuestos

- Se alinea con el change 3 y el change 6 tal como están escritos: estados de catálogo `activo/cerrado` y `activa/cerrada`; `actividad.clasificada`; funciones `validarReglas` y `evaluarVarios`; plantillas `{id, nombre, descripcion, catalogo_sugerido, reglas}`.
- Los nombres de claves de `umbrales` son los del change 7 (aún sin escribir al redactar esto); este change fija la lista inicial (`activo_dias`, `riesgo_vencidas_seguidas`, `riesgo_dias_sin_abrir`, `pendiente_dias_sin_abrir`, `inactivo_dias`, `nunca_abrio_semanas`, `desercion_aviso`, `desercion_critica`, `frescura_dias`, `correccion_demorada_dias`, `entrega_baja_pct`, `entrega_baja_dias_antes`) y se ajusta si el change 7 usa otros.
- La skill no propone altas: informa «comisión no catalogada» y el alta se hace acá (alineado con `captura-y-subida` del change 5).
- El change 3 ya ofrece `usuarios_sin_perfil()` y `bitacora.automatica`. Pedido opcional: `clasificar_actividades(jsonb)` si se quisiera atomicidad en lotes por fila.
- Las plantillas de reglas se leen del repositorio empaquetado con la aplicación (importación estática de `contrato/reglas/plantillas/*.json`).
- Los cambios de umbrales o de clasificación se reflejan en alertas e indicadores en la próxima ingesta (no hay botón de recálculo en la v1).
