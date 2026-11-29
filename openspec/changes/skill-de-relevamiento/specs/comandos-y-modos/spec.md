## ADDED Requirements

### Requirement: Interfaz de línea de comandos
El paquete SHALL ejecutarse con `python -m relevamiento <comando>` y ofrecer exactamente `configurar`, `descubrir`, `relevar`, `validar`, `subir` y `estado`. Todos MUST aceptar `--campus <alias>` (`tupad` o `frm`) y `--json` (salida legible por máquina). Una opción desconocida MUST terminar con código 1 y la ayuda del comando.

#### Scenario: Ayuda
- **WHEN** se ejecuta `python -m relevamiento --help`
- **THEN** la salida lista los seis comandos con una línea cada uno en español

#### Scenario: Opción desconocida
- **WHEN** se ejecuta `relevar --rapido`
- **THEN** termina con código 1 y muestra la ayuda de `relevar`

### Requirement: Códigos de salida
Los códigos de salida SHALL ser: 0 correcto; 1 error de uso o configuración; 2 error de Moodle o de red; 3 snapshot inválido; 4 subida con rechazos.

#### Scenario: Subida con rechazo
- **WHEN** `subir` termina con al menos un snapshot rechazado
- **THEN** el código de salida es 4

#### Scenario: Error de Moodle
- **WHEN** el token de Moodle no se puede emitir
- **THEN** el código de salida es 2

### Requirement: Alcances de relevar
`relevar` SHALL aceptar `--comision <group_id o nombre>`, `--curso <course_id>` o `--todo`, mutuamente excluyentes. `--comision` produce `generado.modo = tutor`; `--curso`, `materia`; `--todo`, `coordinacion` y recorre todos los dictados activos del catálogo para el campus. Con `--subir` sube al terminar; sin esa opción solo guarda y valida.

#### Scenario: Banderas excluyentes
- **WHEN** se pasan `--curso 57` y `--todo`
- **THEN** el comando termina con código 1 y explica que son excluyentes

#### Scenario: Comisión por nombre
- **WHEN** se ejecuta `relevar --comision "M25 C4-03" --curso 57`
- **THEN** se resuelve el grupo por nombre exacto dentro del curso 57 y se releva solo ese

### Requirement: Alcance por defecto según el perfil
Sin `--comision`, `--curso` ni `--todo`, `relevar` SHALL consultar el rol del perfil en Supabase y elegir el alcance que le corresponde: `tutor` releva todas sus comisiones; `coordinacion_materia`, cada dictado de su alcance; `coordinacion_carrera` y `admin`, todo. `--sin-red` MUST impedir toda llamada a Supabase: se usa la copia `catalogo.json` si existe y, si no, el comando falla con un mensaje claro.

#### Scenario: Tutor sin opciones
- **WHEN** un usuario con perfil `tutor` ejecuta `relevar`
- **THEN** releva las comisiones de su alcance con modo `tutor`

#### Scenario: Sin red y sin catálogo guardado
- **WHEN** se ejecuta `relevar --sin-red` y no existe `catalogo.json`
- **THEN** termina con código 1 y el mensaje «sin catálogo local: ejecutá relevar una vez con conexión»

### Requirement: Presupuesto de llamadas por curso
La skill SHALL leer cada curso con un número acotado de llamadas, sin recorrer alumno por alumno: por curso una llamada a `core_course_get_contents`, `mod_assign_get_assignments` y `core_group_get_course_groups`, y `ceil(tareas / 10)` a `mod_assign_get_submissions` y a `mod_assign_get_grades`; por comisión dos a `core_enrol_get_enrolled_users` y una a `gradereport_user_get_grade_items`. El total MUST NOT superar `6 + 2 * ceil(tareas / 10) + 3 * comisiones`.

#### Scenario: Presupuesto de llamadas
- **WHEN** se releva el curso simulado de 15 comisiones y 30 tareas
- **THEN** el servidor simulado registra 57 llamadas o menos

### Requirement: Objetivo de tiempo
Con concurrencia 6, un curso de 15 comisiones SHOULD relevarse en menos de 60 segundos y el campus completo en pocos minutos. Una prueba automática con un servidor simulado de 15 comisiones y 25 alumnos MUST verificar que la corrida completa, con 50 ms de latencia simulada por llamada, termina en menos de 10 segundos.

#### Scenario: Corrida simulada
- **WHEN** la prueba releva el curso simulado con 50 ms de latencia por llamada
- **THEN** termina en menos de 10 segundos

### Requirement: Una comisión que falla no frena a las demás
Si la lectura de una comisión falla, esa comisión MUST quedar fuera de los snapshots y figurar en el informe con su `group_id` y el código de error, y las demás se relevan normalmente. El código de salida es 2.

#### Scenario: Calificador sin permiso
- **WHEN** el calificador de una comisión devuelve `nopermissiontoviewgrades`
- **THEN** esa comisión no genera snapshot y figura como error
- **AND** las otras 14 se relevan y el código de salida es 2

### Requirement: Informe de corrida
Cada `relevar` SHALL producir un informe (pantalla e `informe.json`) con campus, curso, `fecha_corte`, comisiones relevadas y fallidas, `grupos_ignorados`, comisiones sin docente, alumnos y actividades por comisión, recuento de entregadas, pendientes de corrección y «calificadas sin nota», y todos los avisos del mapeo. Un grupo, actividad o campo que la skill no entienda nunca se descarta en silencio.

#### Scenario: Aviso visible
- **WHEN** hay una actividad del aula que el catálogo no conoce
- **THEN** el informe la lista con su `cmid` y título y el motivo «sin catalogar: sin resultados hasta que coordinación la incluya»

#### Scenario: Recuentos
- **WHEN** una comisión tiene 25 alumnos y 40 entregas pendientes de corrección
- **THEN** el informe muestra esas cantidades para esa comisión

### Requirement: SKILL.md para Claude Code
`skill/SKILL.md` SHALL ser una skill de Claude Code en español, con `name: relevamiento-seguimiento` y una `description` que la active ante pedidos como relevar el campus, actualizar el tablero, subir el seguimiento de una comisión o ver el estado de las cargas. Debe guiar el flujo por perfil (tutor, profesor, coordinación) y ordenar los pasos `estado`, `relevar`, revisar el informe, `subir`.

#### Scenario: Primer uso
- **WHEN** el usuario pide «subí mi comisión al tablero» y no hay `.env`
- **THEN** la skill le indica ejecutar `configurar` en su terminal y espera su confirmación
- **AND** no le pide la contraseña en la conversación

#### Scenario: Informe con avisos
- **WHEN** el informe de corrida trae avisos
- **THEN** la skill los resume en lenguaje llano y pregunta si subir antes de ejecutar `subir`

### Requirement: Prohibiciones de la skill
`SKILL.md` SHALL prohibir expresamente leer o mostrar el `.env`, pegar nombres de alumnos en la conversación, escribir en Moodle y subir un snapshot que no pasó `validar`. SHALL indicar que los comandos se ejecutan con `python -m relevamiento` desde la carpeta `skill/` del repositorio (en la PC del autor, bajo `C:\Python Scripts`).

#### Scenario: Pedido de mostrar credenciales
- **WHEN** el usuario pide que la skill muestre el contenido del `.env`
- **THEN** la skill se niega y explica dónde está el archivo para que lo abra él

### Requirement: Portado con aviso de licencia
Cada módulo portado de `tup-campus-navigator` SHALL llevar en su encabezado la leyenda «Adaptado de tup-campus-navigator (MIT, © 2026 Juan Ignacio Sarmiento). Ver THIRD_PARTY_NOTICES.md». `THIRD_PARTY_NOTICES.md` en la raíz MUST incluir el texto completo de la licencia MIT de ese proyecto. El paquete MUST NOT importar módulos de `tup-campus-navigator` ni depender de él en tiempo de ejecución.

#### Scenario: Revisión de licencias
- **WHEN** CI recorre `skill/relevamiento/`
- **THEN** cada módulo portado contiene la leyenda
- **AND** `THIRD_PARTY_NOTICES.md` contiene «Permission is hereby granted, free of charge»

### Requirement: Pruebas con respuestas grabadas sintéticas
Las pruebas SHALL usar fixtures JSON de respuestas de Moodle y de Supabase 100 % sintéticas (nombres tipo «Alumno Uno», correos solo `@example.edu`, ids inventados, semilla fija), servidas con un transporte HTTP simulado. MUST NOT existir en el repositorio ninguna respuesta real de un campus. Las pruebas cubren cada gotcha del mapeo y de la clasificación de grupos, el token vencido, el reintento de red, la subida duplicada y el 401 con renovación.

#### Scenario: Fixture con datos personales
- **WHEN** alguien agrega a `skill/tests/fixtures/` un correo que no termina en `@example.edu`
- **THEN** la guardia de datos personales del change 1 falla en CI

#### Scenario: Salida válida
- **WHEN** la prueba de contrato corre el mapeo sobre las fixtures de un curso de 3 comisiones
- **THEN** los 3 snapshots generados validan contra el esquema v1
