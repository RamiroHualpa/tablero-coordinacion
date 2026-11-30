## ADDED Requirements

### Requirement: Credenciales en un .env fuera del repositorio
La skill SHALL leer sus credenciales de un `.env` fuera del repositorio: por defecto `~/.relevamiento/.env` (en Windows, `C:\Users\<usuario>\.relevamiento\.env`), reemplazable con `RELEVAMIENTO_ENV`. Las claves son `MOODLE_<ALIAS>_USUARIO` y `MOODLE_<ALIAS>_PASSWORD` por campus (`TUPAD`, `FRM`), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_EMAIL` y `SUPABASE_PASSWORD`. La skill MUST NOT imprimir ningún valor, ni parcialmente, ni escribirlo dentro del repositorio.

#### Scenario: Archivo dentro del repositorio
- **WHEN** `RELEVAMIENTO_ENV` apunta a una ruta dentro de un repositorio git
- **THEN** la skill se niega a usarlo e indica mover el archivo

#### Scenario: Falta una clave
- **WHEN** el `.env` no tiene `SUPABASE_EMAIL`
- **THEN** el comando falla con código 1 y nombra la clave faltante sin mostrar las demás

### Requirement: Comando configurar
`configurar` SHALL pedir los valores por entrada oculta (sin eco ni argumentos de línea de comandos), escribir el `.env` con permisos de solo lectura para el usuario y, con `--verificar`, emitir un token de Moodle por campus y hacer login en Supabase informando solo «OK» o el motivo. Sin terminal interactiva MUST terminar con código distinto de cero indicando que se ejecute en la terminal del usuario o se edite el `.env` a mano, y MUST NOT leer secretos de la entrada estándar.

#### Scenario: Verificación exitosa
- **WHEN** el usuario ejecuta `configurar --verificar` con el `.env` completo
- **THEN** la salida dice «tupad: token OK», «frm: token OK» y «supabase: login OK»
- **AND** no muestra usuarios, contraseñas ni tokens

#### Scenario: Sin terminal interactiva
- **WHEN** `configurar` corre sin terminal interactiva y falta el `.env`
- **THEN** termina con código distinto de cero y explica cómo crear el archivo
- **AND** no pide secretos por la entrada estándar

### Requirement: Catálogo desde Supabase
La skill SHALL leer qué relevar con el JWT del usuario y la API REST de Supabase: dictados activos del campus (`moodle_course_id`, materia, periodo), comisiones activas (`moodle_group_id`, nombre) y actividades (`cmid`, `incluida`). El resultado queda limitado por RLS al alcance del usuario y la skill MUST NOT intentar saltarlo.

#### Scenario: Tutor con alcance de una comisión
- **WHEN** el catálogo devuelve un dictado con una sola comisión para el usuario
- **THEN** `relevar` trabaja solo sobre esa comisión

#### Scenario: Copia local del catálogo
- **WHEN** la lectura del catálogo termina bien
- **THEN** se guarda `~/.relevamiento/catalogo.json` sin datos personales

### Requirement: Comisiones y dictados no catalogados
Una comisión que Moodle muestra y el catálogo no conoce MUST informarse en la corrida y no relevarse. Un dictado que no está en el catálogo MUST rechazarse con el mensaje de pedir el alta a coordinación.

#### Scenario: Comisión nueva en el aula
- **WHEN** Moodle tiene la comisión «M25 C4-16» y el catálogo no
- **THEN** el informe dice «comisión no catalogada: M25 C4-16 (no se relevó)»

#### Scenario: Dictado desconocido
- **WHEN** se pide `relevar --curso 99` y el catálogo no lo tiene
- **THEN** el comando termina con código 1 y el mensaje de pedir el alta a coordinación

### Requirement: Validación antes de guardar y de subir
La skill SHALL validar cada snapshot con `contrato_tablero.validar` (esquema, coherencia y hash del change 2) y con un control propio: ningún texto contiene un correo ni un número de 7 a 8 dígitos que parezca un DNI. Un snapshot inválido MUST NOT subirse. `validar` corre sobre un archivo, la carpeta del día o los pendientes y lista código y ruta JSON de cada error sin copiar valores.

#### Scenario: Resultado de una actividad inexistente (código del contrato)
- **WHEN** un resultado referencia el `cmid` 999 que no está en `actividades`
- **THEN** `validar` falla con el código `RESULTADO_ACTIVIDAD_INEXISTENTE` y la ruta del resultado

#### Scenario: Email colado
- **WHEN** un `apellido` contiene «ana@example.edu»
- **THEN** `validar` falla señalando la ruta del campo
- **AND** el mensaje no repite el texto

#### Scenario: Snapshot inválido
- **WHEN** un archivo no valida
- **THEN** `subir` lo omite y el código de salida es 3

### Requirement: Copia local antes de subir
Antes de cualquier intento de subida, la skill SHALL guardar cada snapshot en `<RELEVAMIENTO_HOME>/salidas/AAAA-MM-DD/` (por defecto `~/.relevamiento/salidas/`, fuera del repositorio), con el nombre `<alias>_<course_id>_<group_id>_<fecha_corte compacta>_<hash[:12]>.json` y el día de `fecha_corte` en hora de Buenos Aires. Un archivo escrito MUST NOT modificarse después. La carpeta `salidas/` SHALL estar ignorada por git.

#### Scenario: Sin conexión
- **WHEN** la corrida termina de armar los snapshots y no hay conexión con Supabase
- **THEN** los archivos quedan en `salidas/AAAA-MM-DD/`
- **AND** el comando informa «N snapshots guardados, pendientes de subir» sin error de datos

#### Scenario: Reintento posterior
- **WHEN** se ejecuta `subir` al día siguiente
- **THEN** sube los archivos pendientes tal cual fueron guardados

### Requirement: Login de Supabase Auth
`subir` SHALL autenticar con `POST {SUPABASE_URL}/auth/v1/token?grant_type=password` (cabecera `apikey` con la clave anon, cuerpo con email y contraseña) y conservar el JWT solo en memoria. Ante una respuesta 401 MUST renovar la sesión (refresh token o nuevo login) una sola vez. La skill MUST usar solo la clave anon: la `service_role` no existe para ella.

#### Scenario: JWT vencido
- **WHEN** una llamada devuelve 401
- **THEN** se renueva la sesión y se repite esa llamada una vez

#### Scenario: Credenciales de Supabase inválidas
- **WHEN** el login devuelve 400 `invalid_credentials`
- **THEN** `subir` termina con código 1 sin imprimir el email ni la contraseña

### Requirement: Llamada a la RPC de ingesta
`subir` SHALL enviar cada archivo con `POST {SUPABASE_URL}/rest/v1/rpc/ingestar_snapshot`, cabeceras `Authorization: Bearer <JWT>`, `apikey`, y el cuerpo `{"p_snapshot": <snapshot>}` (parámetro nombrado de `ingestar_snapshot(p_snapshot, p_opciones)`). Sube un archivo por llamada, en orden, y registra el resultado de cada uno (nuevo, duplicado o rechazado, con el motivo de la RPC) en `registro.jsonl` de la carpeta del día junto con el `hash`.

#### Scenario: Subida nueva
- **WHEN** la RPC responde que el snapshot es nuevo
- **THEN** el registro del día anota el archivo, el `hash` y el estado «nuevo»

#### Scenario: Snapshot repetido
- **WHEN** la RPC responde que el `hash` ya existe
- **THEN** el registro anota «duplicado» y `subir` lo cuenta como correcto

#### Scenario: Rechazo por alcance
- **WHEN** la RPC rechaza un snapshot porque el usuario no tiene alcance sobre la comisión
- **THEN** el archivo queda como «rechazado» con el motivo
- **AND** `subir` continúa con los siguientes y termina con código 4

### Requirement: Reintentos de subida
Ante error de red o respuesta 5xx, `subir` SHALL reintentar cada archivo hasta 3 veces con espera creciente y, si sigue fallando, dejarlo pendiente sin interrumpir los demás. Un rechazo 4xx distinto de 401 y 429 MUST NOT reintentarse.

#### Scenario: Falla transitoria
- **WHEN** la primera llamada devuelve 502 y la segunda 200
- **THEN** el archivo se registra como subido

#### Scenario: Falla persistente
- **WHEN** las tres llamadas devuelven 503
- **THEN** el archivo queda pendiente y los demás se suben

### Requirement: Estado de las cargas
`estado` SHALL mostrar por comisión del catálogo visible: fecha del último snapshot guardado localmente, fecha del último aceptado por Supabase, antigüedad en horas y cantidad de archivos pendientes. Con `--sin-red` muestra solo lo local. La salida MUST contener recuentos y fechas, nunca nombres de alumnos.

#### Scenario: Pendientes
- **WHEN** hay 3 archivos sin registro de subida
- **THEN** `estado` muestra «pendientes: 3» y sugiere ejecutar `subir`

### Requirement: Privacidad de la salida
Los comandos MUST imprimir resúmenes (recuentos, fechas, avisos con `cmid` o `group_id`) y MUST NOT imprimir nombres ni identificadores de alumnos, para que la salida pueda mostrarse en una conversación. El informe de corrida se guarda como `informe.json` en la carpeta del día con el mismo criterio.

#### Scenario: Corrida de una comisión
- **WHEN** `relevar --comision 7822` termina
- **THEN** la salida muestra cantidades de alumnos, entregas y avisos
- **AND** no contiene ningún apellido
