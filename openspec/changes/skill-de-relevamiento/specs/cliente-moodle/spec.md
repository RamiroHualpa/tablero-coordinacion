## ADDED Requirements

### Requirement: Emisión del token mobile
El cliente SHALL obtener su token con `POST {base}/login/token.php` enviando `username`, `password` y `service=moodle_mobile_app`, sin usar credenciales de administrador. El token SHALL vivir solo en memoria del proceso: no se escribe en disco, en el `.env` ni en el registro de ejecución. Si la respuesta no trae `token`, el cliente MUST fallar con un mensaje que indique el motivo informado por Moodle y MUST NOT incluir usuario ni contraseña en el texto del error.

#### Scenario: Token emitido con credenciales válidas
- **WHEN** el cliente hace su primera llamada y Moodle responde `{"token": "abc"}` en `login/token.php`
- **THEN** la llamada REST siguiente usa `wstoken=abc`
- **AND** no se vuelve a emitir token mientras no venza

#### Scenario: Credenciales rechazadas
- **WHEN** `login/token.php` responde `{"error": "Invalid login", "errorcode": "invalidlogin"}`
- **THEN** el cliente lanza un error con el texto «Invalid login»
- **AND** el mensaje no contiene el usuario ni la contraseña

### Requirement: Llamadas REST con parámetros aplanados
El cliente SHALL invocar cada función con `POST {base}/webservice/rest/server.php` enviando `wstoken`, `wsfunction` y `moodlewsrestformat=json`. Los parámetros anidados SHALL aplanarse al formato de Moodle (`courseids[0]=38`, `options[0][name]=groupid`, `options[0][value]=7822`). Un parámetro con valor `None` MUST omitirse (no enviarse como texto) y un booleano MUST enviarse como `1` o `0`.

#### Scenario: Lista de opciones aplanada
- **WHEN** se llama a `core_enrol_get_enrolled_users` con `options=[{"name":"groupid","value":7822},{"name":"onlyactive","value":1}]`
- **THEN** el cuerpo enviado contiene `options[0][name]=groupid`, `options[0][value]=7822`, `options[1][name]=onlyactive` y `options[1][value]=1`

#### Scenario: Parámetro nulo
- **WHEN** un parámetro vale `None`
- **THEN** la clave no aparece en el cuerpo enviado

### Requirement: Reintento al vencer el token
Cuando Moodle responda con una excepción cuyo `errorcode` sea `invalidtoken`, `accessexception`, `servicerequireslogin` o `webservicecannotusetoken`, el cliente SHALL emitir un token nuevo y repetir la llamada una sola vez. Si varias llamadas concurrentes detectan el vencimiento a la vez, MUST emitirse un único token nuevo (las demás esperan y lo reutilizan). Si la segunda llamada también falla, el cliente MUST lanzar `MoodleWSError` con el `errorcode` y el mensaje de Moodle.

#### Scenario: Token vencido a mitad de una corrida
- **WHEN** una llamada recibe `invalidtoken` y la reemisión devuelve un token válido
- **THEN** la llamada se repite con el token nuevo y devuelve su resultado

#### Scenario: Seis llamadas ven el vencimiento a la vez
- **WHEN** seis llamadas concurrentes reciben `invalidtoken`
- **THEN** `login/token.php` se invoca una sola vez
- **AND** las seis se repiten con el mismo token nuevo

#### Scenario: Falta de permiso real
- **WHEN** la reemisión no cambia el resultado y Moodle sigue respondiendo `accessexception`
- **THEN** se lanza `MoodleWSError` con `errorcode == "accessexception"`

### Requirement: Reintentos de red con espera creciente
Ante un error de conexión, un tiempo de espera agotado o una respuesta HTTP 429, 502, 503 o 504, el cliente SHALL reintentar hasta 3 veces con espera exponencial (0,5 s, 1 s, 2 s, con variación aleatoria de hasta 25 %). Una excepción de negocio de Moodle (`exception` en el cuerpo, salvo las de token) MUST NOT reintentarse. El tiempo máximo por request SHALL ser 60 s.

#### Scenario: Servicio caído una vez
- **WHEN** la primera respuesta es HTTP 503 y la segunda es 200
- **THEN** la llamada devuelve el resultado de la segunda

#### Scenario: Excepción de negocio
- **WHEN** Moodle responde `{"exception": "...", "errorcode": "nopermissiontoviewgrades"}`
- **THEN** se lanza `MoodleWSError` sin ningún reintento

### Requirement: Concurrencia acotada a 6
El cliente SHALL limitar a 6 las llamadas simultáneas a un mismo campus mediante un único semáforo compartido por todos los módulos de la skill. El límite MUST poder bajarse (nunca superar 6) con la variable `RELEVAMIENTO_CONCURRENCIA`.

#### Scenario: Veinte llamadas encoladas
- **WHEN** se lanzan 20 llamadas a la vez contra un servidor simulado que registra el máximo de solicitudes en vuelo
- **THEN** el máximo observado es 6 o menos

### Requirement: Solo lectura por lista cerrada de funciones
El cliente SHALL aceptar únicamente estas funciones: `core_webservice_get_site_info`, `core_enrol_get_users_courses`, `core_enrol_get_enrolled_users`, `core_group_get_course_groups`, `core_group_get_course_user_groups`, `core_course_get_contents`, `mod_assign_get_assignments`, `mod_assign_get_submissions`, `mod_assign_get_grades` y `gradereport_user_get_grade_items`. Cualquier otra función MUST rechazarse con `FuncionNoPermitida` antes de enviar nada a la red.

#### Scenario: Intento de escritura
- **WHEN** código de la skill pide `mod_assign_save_grade`
- **THEN** se lanza `FuncionNoPermitida` y no sale ninguna solicitud

### Requirement: Secretos fuera de los registros
El cliente MUST NOT registrar ni imprimir `wstoken`, contraseñas, ni el cuerpo de las respuestas. Los mensajes de registro SHALL contener solo el alias del campus, el nombre de la función, el código HTTP y la duración. La representación textual (`repr`) del cliente y de la configuración MUST ocultar usuario, contraseña y token.

#### Scenario: Registro de una llamada
- **WHEN** se ejecuta una llamada con nivel de registro DEBUG
- **THEN** la línea de registro contiene alias, función, estado y milisegundos
- **AND** no contiene el token ni parámetros de la solicitud

#### Scenario: Impresión accidental
- **WHEN** se imprime el objeto de configuración del campus
- **THEN** el texto muestra `***` en lugar de la contraseña y el token
