# Diseño: skill-de-relevamiento

## Contexto

`docs/arquitectura.md` (secciones 4, 8 y 11) fija el contrato, la lista de funciones de Moodle, la concurrencia, el objetivo de tiempo, los tres modos y las reglas de credenciales. Este diseño decide cómo se organiza el paquete, de dónde sale cada campo del contrato y qué conocimiento de `tup-campus-navigator` se porta y cuál no.

## Decisiones

### 1. Estructura del paquete

```
skill/
├─ pyproject.toml            httpx, tzdata, validador del contrato (change 2); pytest, pytest-asyncio (dev)
├─ SKILL.md
├─ relevamiento/
│  ├─ __main__.py, cli.py    argparse; un subcomando por archivo en comandos/
│  ├─ config.py              lee .env, campus (alias, url), rutas; repr sin secretos
│  ├─ moodle/
│  │  ├─ cliente.py          token mobile, REST, reintentos, semáforo 6, lista cerrada
│  │  ├─ grupos.py           clasificar(nombre) -> comision|regional|otro      [portado]
│  │  ├─ padron.py           alumnos/docentes, relojes de acceso, elegir_tutor  [portado]
│  │  ├─ estructura.py       get_contents + assignments -> actividades
│  │  ├─ entregas.py         submissions/grades -> entrega, correccion, nota    [portado]
│  │  ├─ calificador.py      grade_items -> nota por (usuario, cmid); limpiar_nota [portado]
│  │  └─ titulos.py          sugerencias de clasificación (solo `descubrir`)    [portado]
│  ├─ mapeo.py               arma el snapshot de una comisión (función pura)
│  ├─ catalogo.py            lee dictados/comisiones/actividades de Supabase
│  ├─ supabase.py            login, refresh, rpc/ingestar_snapshot
│  ├─ salidas.py             copia local, registro.jsonl, informe.json
│  ├─ validacion.py          adaptador al validador del change 2 + controles propios
│  └─ comandos/              configurar, descubrir, relevar, validar, subir, estado
└─ tests/ (fixtures/moodle/*.json, fixtures/supabase/*.json)
```

`mapeo.py` es puro: recibe las respuestas ya leídas (padrón, estructura, entregas, notas) y devuelve el snapshot y los avisos. Toda la red vive en `moodle/` y `supabase.py`. Así los gotchas se prueban sin transporte.

### 2. Qué se porta de `tup-campus-navigator` y qué no

| Origen | Se porta | Cómo queda |
|---|---|---|
| `cliente.py` | `_flatten`, emisión de token, reintento por `_TOKEN_ERRORS` | Reescrito con lock de reemisión única, reintentos de red, semáforo global y lista cerrada de funciones. Se saca `token_download` (no se bajan archivos) |
| `grupos.py` | las tres expresiones y `clasificar`, `etiqueta`, `numero` | Igual, con tests de los casos del docstring original |
| `panorama.py` | `_comisiones_del_curso`, `_padron_comision`, `elegir_tutor`, `_prioridad_rol` | Sin los informes de coordinación (no son parte del contrato) |
| `ws_api.py` | `_es_estudiante`, `_lectura_aula`, `submissions_map`, `grades_map` | `_clasificar_riesgo` y `_vencidas` **no** se portan: riesgo y vencidas son indicadores en SQL (change 7) |
| `ws_api.py` | `nota_display` y la tabla `_ESCALAS` | **No se portan.** Sirven para escribir notas. Aquí las escalas se leen por texto (ver 5) |
| `calificador.py` | `limpiar_nota`, `_acceso`, la regla «un cmid puede tener dos grade items» | Se portan. El catálogo de unidades y semanas no: la unidad y el tipo los clasifica coordinación en el catálogo de Supabase |
| `titulos.py` | `leer`, `semana_prefijo` | Solo para las sugerencias de `descubrir` |

### 3. Cliente Moodle

- Un `MoodleClient` por campus. `httpx.AsyncClient` único con `Limits(max_connections=6)` y un `asyncio.Semaphore(6)`; el navigator creaba un cliente por request, aquí se reutiliza la conexión.
- Reemisión de token con un contador de «generación»: cada llamada recuerda con qué generación de token salió; si falla por token y la generación vigente es la misma, toma el lock y reemite; si ya cambió, solo repite.
- `accessexception` figura entre los códigos de token (herencia del navigator). Como también es el error de falta de permiso real, la reemisión se intenta una sola vez y el segundo fallo se informa como `MoodleWSError`.
- La lista cerrada de funciones es una constante `FUNCIONES_DE_LECTURA`. Se compara antes de armar la request.

### 4. Origen de cada campo del contrato

| Campo del snapshot | Origen en Moodle (o Supabase) | Regla |
|---|---|---|
| `generado.en`, `herramienta`, `modo` | reloj local, versión del paquete, comando usado | `tutor` / `materia` / `coordinacion` |
| `fecha_corte` | reloj local al iniciar el dictado | igual para todas las comisiones de la corrida |
| `campus.alias`, `url` | configuración | `tupad`, `frm` |
| `dictado.moodle_course_id` | argumento / catálogo | debe estar en `core_enrol_get_users_courses` |
| `dictado.nombre_curso` | `fullname` de `core_enrol_get_users_courses` | |
| `dictado.materia_codigo`, `periodo` | catálogo Supabase (`materia.codigo`, `periodo.codigo`) | no se deducen del nombre |
| `actividades[].cmid` | `core_course_get_contents` → `modules[].id` | es el id del módulo, no `instance` |
| `.modulo` | `modules[].modname` | `assign quiz forum lesson workshop`; el resto `otro` |
| `.titulo`, `.seccion` | `modules[].name`, `sections[].name` | sin etiquetas HTML |
| `.visible` | `modules[].visible` | `false` si está oculto |
| `.vence` | `mod_assign_get_assignments` → `duedate`; otros: `modules[].dates` con `dataid` `timeclose`/`duedate` | 0 o ausente → `null` |
| `.nota_max`, `.escala` | `assign.grade` (>0 puntos; <0 escala `-grade`, con `nota_max` = `grademax` = cantidad de valores); otros `grademax` | tipo ilegible → ambos `null` + aviso. `escala = {nombre: "escala-<id>", valores}` con textos observados (ver 5) |
| `comisiones[].moodle_group_id`, `nombre` | `core_group_get_course_groups` | solo `tipo == comision` |
| `docentes[]` | `core_enrol_get_enrolled_users` (grupo), roles ≠ `student` | `Apellido, Nombre`; rol `tutor` (elegido), `profesor` (cátedra) u `otro` |
| `alumnos[].moodle_user_id`, `apellido`, `nombres` | `id`, `lastname`, `firstname` | sin email, DNI, ciudad |
| `.activo_en_moodle` | presencia en la lectura `onlyactive=1` | |
| `.acceso_materia`, `.ultimo_acceso_materia` | `lastcourseaccess` | > 0 → `registrado` + fecha; 0 → `nunca` + `null`; campo ausente o sin permiso → `sin_dato` + `null` + aviso (si falta en toda la comisión no se emite) |
| `.acceso_campus`, `.ultimo_acceso_campus` | `lastaccess` | ídem |
| `resultados[].entrega`, `entregada_en` | `mod_assign_get_submissions` → `status`, `timemodified` | solo `submitted` entrega |
| `.correccion` | `submissions[].gradingstatus` | `graded`/`released` corregida; otro no vacío pendiente; ausente pendiente + aviso |
| `.nota`, `.nota_texto` | `gradereport_user_get_grade_items` → `graderaw` (4 decimales), `gradeformatted` limpio | escala: `nota` = posición de Moodle y `nota_texto` = texto; `-1` → `null` |
| `.calificada_en` | `mod_assign_get_grades` → `timemodified` (el más reciente) o `gradedategraded` | solo si `correccion = corregida` |
| `generado.hash` | `contrato_tablero.calcular_hash` | se escribe antes de validar y guardar |
| resultados de actividades no incluidas | — | `entrega` y `correccion` = `no_aplica` (matriz completa que exige el contrato) |

### 5. Las escalas se leen por texto

El navegador de origen escribía notas y por eso tenía una tabla de índices (`5: aprobado=1, desaprobado=2`). La skill solo lee. El contrato v1 pide `nota` = posición del valor (desde 1) y `nota_texto` = etiqueta; la skill informa la posición que dio Moodle tal cual y el texto que el campus renderizó, sin interpretar ninguno de los dos. El índice solo se lee como «mejor» o «peor» en una escala ordenada, y las del campus pueden estar invertidas (en la 5, la posición 1 es «Aprobado»). Por eso la interpretación («esta etiqueta aprueba») queda en el catálogo (change 6: `aprobacion_etiquetas`) y se hace por texto.

`escala.valores`: las funciones permitidas no devuelven la definición de la escala. Se arma con las parejas (posición, texto) observadas en la corrida y se completa con un caché `~/.relevamiento/escalas.json` por (campus, `scaleid`). Lo que no se observó lleva `Valor N` y un aviso. Si el campus ofreciera una función de lectura de escalas, se agrega a la lista cerrada y el caché deja de hacer falta.

### 6. Lectura por lotes (objetivo de tiempo)

- Estructura del curso: 1 llamada. Tareas: 1 llamada con `courseids`. Grupos: 1 llamada.
- Entregas y notas de tareas: `mod_assign_get_submissions` y `mod_assign_get_grades` aceptan una lista de `assignmentids` y devuelven todo el curso. Se piden en lotes de 10 tareas para no armar respuestas gigantes y se cruzan con el padrón por `userid`, igual que `_tarea_cruda` del navigator.
- Calificador: `gradereport_user_get_grade_items` con `groupid`, una llamada por comisión. Es la fuente de `nota` y `nota_texto` de todos los módulos.
- Padrón: dos llamadas por comisión (activos y todos) para poder marcar `activo_en_moodle = false`.
- En modo tutor `core_group_get_course_user_groups` (grupos del usuario) acota las comisiones sin leer las ajenas.

### 7. Orden y estabilidad del hash

El `hash` del contrato excluye `generado` y ordena claves canónicamente; aun así el orden de las listas importa. Por eso el mapeo ordena comisiones por número, alumnos por `moodle_user_id`, actividades por orden del curso y resultados por `cmid`. Con `fecha_corte` fijada al inicio del dictado, reintentar el mismo archivo da el mismo hash y la RPC lo trata como no-op. Dos corridas distintas siempre difieren en `fecha_corte` y por lo tanto son snapshots distintos: eso es lo que forma la serie temporal.

### 8. Credenciales y archivos locales

`~/.relevamiento/` contiene `.env`, `catalogo.json` (copia del último catálogo leído, sin datos personales) y `salidas/`. Se eligió fuera del repo y no `C:\Python Scripts\...` para que ningún `git add -A` pueda arrastrar datos. El `.gitignore` del repo igual ignora `salidas/` y `.env` como segunda barrera, y la guardia del change 1 es la tercera.

### 9. Relación con Claude Code

La skill corre comandos y lee resúmenes. Por diseño la salida no trae nombres de alumnos; el informe `informe.json` tampoco. Las contraseñas no pasan por la conversación: `configurar` usa entrada oculta del terminal del usuario y, si no hay terminal, se niega. Esto evita que un secreto quede en el historial de una sesión.

## Riesgos

- **Campos ausentes según el rol**: un token `teacher` sin permiso sobre el calificador devuelve error o lista vacía. El informe distingue «error de permiso» de «curso sin notas»; no se emiten snapshots con resultados vacíos por falta de permiso.
- **Cambios en el servicio mobile**: si un campus deshabilita `moodle_mobile_app`, la emisión falla y el mensaje lo dice. No hay alternativa por navegador (decisión: Playwright queda afuera).
- **Respuestas grandes**: lotes de 10 tareas y una llamada por comisión mantienen las respuestas acotadas.

## Supuestos

- **Contrato (change 2)**: se usa tal como está (con los estados de acceso `acceso_materia` y `acceso_campus`): `escala = {nombre, valores}` con `nota_max` = cantidad de valores y `nota` = posición; `docentes[].rol` ∈ {tutor, profesor, coordinador, otro}; `generado.hash` obligatorio; matriz alumno × actividad completa; números a 4 decimales y textos NFC.
- **Accesos con tres estados**: el contrato distingue `registrado`, `nunca` y `sin_dato` en `acceso_materia` y `acceso_campus`. La skill nunca convierte un faltante en `nunca`; además no emite una comisión cuyo padrón no trae el campo para nadie.
- **Validador (change 2)**: se importa `contrato_tablero` (`validar`, `calcular_hash`); `relevamiento/validacion.py` es el único archivo que lo hace por nombre.
- **Actividades no incluidas**: el receptor (change 4) puede ignorar los resultados `no_aplica` de actividades con `incluida = false` en lugar de guardarlos; la skill no depende de ello.
- **RPC (change 4)**: `ingestar_snapshot` acepta el snapshot completo como cuerpo con `Prefer: params=single-object` y responde un JSON con `estado` (`nuevo`, `duplicado` o `rechazado`), `snapshot_id` y `motivo` opcional.
- **Catálogo (change 3)**: `dictado`, `comision`, `actividad`, `materia`, `periodo`, `campus` y `perfil` se leen por PostgREST con RLS por alcance (`perfil` solo la fila propia). No se necesita ninguna columna nueva para esta skill.
- **Fechas de vencimiento de actividades que no son tareas**: salen de `modules[].dates` cuando Moodle las incluye; si no, `vence` queda `null`. No se verificó contra un campus real en este SDD.
- **Estado `reopened`** de una entrega se trata como `sin_entrega` hasta que se observe un caso real.
- **Escala de un foro u otro módulo**: se supone numérica; solo las tareas se identifican como escala por su `grade` negativo.
- **`core_group_get_course_user_groups`** está habilitada en el servicio mobile de ambos campus (no está en la lista de la sección 8; es la forma barata de acotar el modo tutor). Si no estuviera, el modo tutor recorre los padrones de los grupos y se queda con aquellos donde figura como docente.
- **Zona horaria**: `America/Argentina/Buenos_Aires` para todos los campus de v1.
- **Alta de catálogo**: no la hace esta skill; `descubrir` solo informa.
- **Instalación de la skill en Claude Code**: copia o enlace de `skill/` en `~/.claude/skills/relevamiento-seguimiento/`; los comandos se ejecutan en la carpeta del repositorio (en la PC del autor, bajo `C:\Python Scripts`), no desde la carpeta de skills.
