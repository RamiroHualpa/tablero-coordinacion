## ADDED Requirements

### Requirement: Un snapshot por comisión
La skill SHALL producir un snapshot `seguimiento.snapshot` v1 por comisión relevada, con una sola entrada en `comisiones`. Todos los snapshots de una corrida sobre un dictado MUST compartir `fecha_corte`: el instante en que empezó la lectura de ese dictado, en hora de Buenos Aires con desplazamiento explícito. `generado.modo` es `tutor`, `materia` o `coordinacion` según el comando.

#### Scenario: Curso de 15 comisiones
- **WHEN** se releva un curso con 15 comisiones
- **THEN** se generan 15 archivos, cada uno con una comisión
- **AND** los 15 tienen idéntica `fecha_corte`

#### Scenario: Encabezado de generación
- **WHEN** se arma un archivo con `relevar --curso`
- **THEN** `generado.modo` es `materia` y `generado.herramienta` es `relevamiento-seguimiento <versión>`
- **AND** `generado.en` es el instante en que se armó ese archivo

### Requirement: Hash declarado en el snapshot
`generado.hash` SHALL calcularse con `calcular_hash` del paquete `contrato_tablero` sobre el documento final (el hash excluye `generado`) y escribirse en ese bloque antes de validar y guardar. El hash forma parte del nombre del archivo local.

#### Scenario: Hash verificable
- **WHEN** se valida el archivo guardado con `contrato_tablero.validar`
- **THEN** no aparece el error `HASH_NO_COINCIDE`

### Requirement: Encabezado, campus y dictado
`campus.alias` y `campus.url` SHALL salir de la configuración del campus (`tupad` = `https://tup.sied.utn.edu.ar`, `frm` = `https://campustest.frm.utn.edu.ar`). `dictado.moodle_course_id` es el id del curso y `dictado.nombre_curso` su nombre completo informado por Moodle. `dictado.materia_codigo` y `dictado.periodo` MUST tomarse del catálogo de Supabase, no deducirse del nombre del curso.

#### Scenario: Dictado del catálogo
- **WHEN** el catálogo tiene el curso 57 como materia `PROG4` en el periodo `2026-2C`
- **THEN** el snapshot lleva `materia_codigo: "PROG4"` y `periodo: "2026-2C"`

### Requirement: Actividades calificables del curso
`actividades` SHALL incluir toda actividad visible del curso que sea tarea (`assign`) o tenga columna de nota en el calificador. Cada una lleva `cmid` (el `id` del módulo, no la instancia), `modulo`, `titulo`, `seccion`, `visible`, `vence`, `nota_max` y `escala`. El módulo se mapea a sí mismo para `assign`, `quiz`, `forum`, `lesson` y `workshop`; cualquier otro (`hvp`, `glossary`) es `otro`.

#### Scenario: Módulo no previsto
- **WHEN** una actividad es de tipo `hvp`
- **THEN** su `modulo` es `otro`

#### Scenario: Total del curso
- **WHEN** el calificador devuelve un ítem `itemtype: "course"`
- **THEN** no aparece como actividad

#### Scenario: Actividad oculta
- **WHEN** el módulo está oculto para los alumnos
- **THEN** la actividad lleva `visible: false`

### Requirement: Fecha de vencimiento
`vence` SHALL ser el `duedate` de la tarea o, para otros módulos, la fecha de cierre que Moodle informe en las fechas del módulo (`dataid` `timeclose` o `duedate`). Un valor 0 o ausente MUST informarse como `null`: sin fecha, no «venció en 1970».

#### Scenario: Tarea sin fecha de entrega
- **WHEN** `mod_assign_get_assignments` devuelve `duedate: 0`
- **THEN** la actividad lleva `vence: null`

#### Scenario: Cuestionario con cierre
- **WHEN** las fechas del módulo incluyen un `timeclose`
- **THEN** `vence` es esa fecha en ISO 8601 con zona

### Requirement: Una sola columna de nota por actividad
Si un mismo `cmid` trae más de una columna de nota en el calificador (típico del foro calificado), la nota de la actividad SHALL ser la de `itemnumber` 0 y las demás MUST ignorarse con un aviso en el informe de corrida. La clave de lectura del calificador es el `id` del ítem, nunca el `cmid` solo, para que una columna no pise a la otra.

#### Scenario: Foro con dos columnas
- **WHEN** un foro devuelve ítems con `itemnumber` 0 y 1
- **THEN** los resultados usan la columna 0
- **AND** el informe avisa que se ignoró la columna 1 de ese `cmid`

### Requirement: Tipo de nota numérica o escala
Una tarea con `grade` positivo SHALL informar `nota_max` igual a ese valor y `escala: null`. Una tarea con `grade` negativo usa la escala de id `-grade`: `escala` es `{nombre, valores}` y `nota_max` es la cantidad de valores. Si `grade` no se puede leer como entero, `nota_max` y `escala` MUST ser `null` con un aviso: no se adivina el tipo. En actividades que no son tareas, `nota_max` es `grademax` del calificador y `escala` es `null`.

#### Scenario: Escala de dos valores
- **WHEN** la tarea tiene `grade: -5` y el calificador informa `grademax: 2`
- **THEN** la actividad lleva `nota_max: 2` y una `escala` de dos valores

#### Scenario: Tipo ilegible
- **WHEN** `grade` viene vacío
- **THEN** la actividad lleva `nota_max: null`, `escala: null` y la corrida registra el aviso

### Requirement: Definición de la escala por texto observado
Moodle no entrega la definición de una escala por las funciones permitidas, así que la skill SHALL armar `escala.valores` con el texto que el campus mostró para cada posición (`gradeformatted` sin HTML, para el `graderaw` correspondiente) observado en cualquier alumno de la corrida, completado con un caché local `escalas.json`. Una posición nunca observada MUST llevar el texto `Valor N` y un aviso. `escala.nombre` es `escala-<scaleid>`. La skill MUST NOT usar una tabla fija de índices.

#### Scenario: Escala completa observada
- **WHEN** hay alumnos con `graderaw` 1 («Aprobado») y 2 («Desaprobado»)
- **THEN** `escala.valores` es `["Aprobado", "Desaprobado"]`, en el orden de posición de Moodle

#### Scenario: Posición no observada
- **WHEN** nadie tiene todavía la posición 3 de una escala de tres valores y el caché no la conoce
- **THEN** `valores[2]` es `Valor 3` y el informe avisa que la escala está incompleta

### Requirement: Escalas leídas por texto, nunca por índice
Para actividades con escala, `nota` SHALL ser la posición que informa Moodle (`graderaw`, entero desde 1) y `nota_texto` el texto que muestra el campus. La skill MUST NOT interpretar la posición como mejor o peor ni deducir la etiqueta desde ella, porque las escalas del campus pueden estar invertidas (en la escala 5 la posición 1 es «Aprobado»): quien interpreta el resultado lo hace por el texto.

#### Scenario: Escala invertida
- **WHEN** un alumno tiene `graderaw: 1` y `gradeformatted: "<i class=\"fa fa-check\"></i>Aprobado"` en una tarea con escala 5
- **THEN** el resultado lleva `nota: 1` y `nota_texto: "Aprobado"`

#### Scenario: Texto vacío
- **WHEN** un alumno tiene `graderaw: 2` y `gradeformatted` vacío en una actividad con escala
- **THEN** el resultado lleva `nota: 2` y `nota_texto: null`
- **AND** la corrida registra un aviso con el `cmid`

### Requirement: Entrega de una tarea
Para una tarea, `entrega` SHALL derivarse del estado en `mod_assign_get_submissions`: `submitted` es `entregada` (con `entregada_en` igual a `timemodified`), `draft` es `borrador` y `new`, `reopened` o ausencia de registro son `sin_entrega`. Las entregas se leen por lotes de hasta 10 tareas, para todo el curso, y se cruzan con el padrón por `userid`.

#### Scenario: Abrió pero no entregó
- **WHEN** la entrega de un alumno tiene `status: "new"`
- **THEN** su `entrega` es `sin_entrega` y `entregada_en` es `null`

#### Scenario: Borrador
- **WHEN** la entrega tiene `status: "draft"`
- **THEN** su `entrega` es `borrador`

#### Scenario: Lote de tareas
- **WHEN** el curso tiene 25 tareas
- **THEN** las entregas se piden en 3 llamadas de 10, 10 y 5 tareas

### Requirement: Corrección de una tarea por estado de calificación
Para una tarea entregada, `correccion` SHALL decidirse por `gradingstatus`, no por la existencia de un registro de nota: `graded` y `released` son `corregida`; cualquier otro valor no vacío es `pendiente`. Si `gradingstatus` está ausente, `correccion` MUST ser `pendiente` con un aviso: decir «corregido» sin saberlo es el peor error posible. Sin entrega ni nota, `correccion` es `no_aplica`.

#### Scenario: Pendiente con registro de nota en -1
- **WHEN** una entrega `submitted` tiene `gradingstatus: "notgraded"` y una fila de nota con `grade: "-1.00000"`
- **THEN** el resultado es `entrega: entregada`, `correccion: pendiente`, `nota: null`

#### Scenario: Estado de corrección ausente
- **WHEN** la entrega está `submitted` y no trae `gradingstatus`
- **THEN** `correccion` es `pendiente` y se registra un aviso

#### Scenario: Sin entrega ni nota
- **WHEN** el alumno no tiene entrega ni nota cargada
- **THEN** `correccion` es `no_aplica`

### Requirement: Nota de una tarea y valor sin calificar
La nota SHALL salir de `graderaw` del calificador. El valor `-1` (`"-1.00000"` en `mod_assign_get_grades`) significa sin calificar y MUST informarse como `nota: null`, nunca como -1. Una entrega corregida con calificación vacía es `pendiente` con `nota: null` y se cuenta como «calificada sin nota». Con nota (mayor o igual a 0) y sin entrega, `entrega` es `sin_entrega` y `correccion` es `corregida`. `calificada_en` es el `timemodified` más reciente de la nota o `gradedategraded`.

#### Scenario: Corregida
- **WHEN** la entrega tiene `gradingstatus: "graded"` y nota 80 sobre un máximo de 100
- **THEN** el resultado es `correccion: corregida`, `nota: 80`, `nota_texto: "80,00"` y `calificada_en` informada

#### Scenario: Corregida pero sin calificación
- **WHEN** `gradingstatus` es `graded` y la nota es -1
- **THEN** el resultado es `correccion: pendiente`, `nota: null`
- **AND** el informe suma una «calificada sin nota»

#### Scenario: Nota sin entrega
- **WHEN** el docente cargó 70 a un alumno que no entregó
- **THEN** el resultado es `entrega: sin_entrega`, `correccion: corregida`, `nota: 70`

#### Scenario: Pendiente sin fecha de calificación
- **WHEN** la entrega está pendiente de corrección
- **THEN** `nota` y `calificada_en` son `null`

### Requirement: Actividades que no son tareas
Para una actividad que no es `assign`, la nota SHALL salir de `graderaw` del calificador pedido con `groupid` (una llamada por comisión) y `nota_texto` de `gradeformatted` limpio. Con nota, `entrega` es `entregada` (con `entregada_en: null`) y `correccion` es `corregida`; sin nota, `entrega` es `sin_entrega` y `correccion` es `no_aplica`. Un `graderaw` ausente es `nota: null`; un `0` es una nota válida.

#### Scenario: Cuestionario con nota cero
- **WHEN** un cuestionario tiene `graderaw: 0` y `gradeformatted: "0,00"`
- **THEN** el resultado lleva `nota: 0` y `correccion: corregida`

#### Scenario: Video sin nota
- **WHEN** una actividad `hvp` no tiene nota para un alumno
- **THEN** el resultado es `entrega: sin_entrega`, `correccion: no_aplica`, `nota: null`

### Requirement: Matriz completa con datos solo de las actividades incluidas
El contrato exige un resultado por alumno y por actividad de `actividades`. La skill SHALL informar datos reales solo de las actividades incluidas en el catálogo del dictado (también cuando el alumno no entregó). Para las que Moodle muestra y no están incluidas o el catálogo no conoce, MUST informar `entrega: no_aplica`, `correccion: no_aplica` y el resto nulo; la actividad figura en `actividades` para que el sistema la conozca.

#### Scenario: Actividad nueva en el aula
- **WHEN** el aula tiene un `cmid` que no está en el catálogo
- **THEN** figura en `actividades`
- **AND** cada alumno tiene para ese `cmid` un resultado `no_aplica` en entrega y corrección

#### Scenario: Alumno sin ninguna entrega
- **WHEN** hay 30 actividades incluidas y el alumno no entregó nada
- **THEN** su lista tiene 30 filas con `entrega: sin_entrega` además de las filas `no_aplica` de las no incluidas

#### Scenario: Actividad catalogada que ya no existe
- **WHEN** el catálogo incluye un `cmid` que el curso ya no tiene
- **THEN** se omite y el informe lo avisa

#### Scenario: Catálogo sin actividades incluidas
- **WHEN** el dictado no tiene ninguna actividad incluida
- **THEN** todos los resultados son `no_aplica` y el informe dice «el catálogo no incluye actividades: clasificalas en el tablero»

### Requirement: Alumnos con datos mínimos
Cada alumno SHALL informar `moodle_user_id`, `apellido` (`lastname`), `nombres` (`firstname`), `activo_en_moodle`, `acceso_materia`, `ultimo_acceso_materia`, `acceso_campus` y `ultimo_acceso_campus`. El snapshot MUST NOT contener email, DNI, teléfono, ciudad ni otro campo personal de Moodle, aunque la respuesta lo traiga.

#### Scenario: Respuesta con email
- **WHEN** el padrón trae `email` y `city` para cada alumno
- **THEN** ningún campo del snapshot los contiene

### Requirement: Docentes con rol de tutor
Cada docente SHALL informar `moodle_user_id`, `nombre` con formato «Apellido, Nombre» y `rol`: `tutor` para el elegido como tutor de la comisión, `profesor` para el docente de cátedra (el que cubre varias comisiones) y `otro` para quien no se pueda clasificar. No lleva ningún dato de contacto.

#### Scenario: Formato del nombre
- **WHEN** Moodle informa `firstname: "Ana"` y `lastname: "Docente Uno"`
- **THEN** el docente lleva `nombre: "Docente Uno, Ana"`

#### Scenario: Docente de cátedra
- **WHEN** un docente cubre cinco comisiones del curso
- **THEN** figura con rol `profesor` en cada una

### Requirement: Estados de acceso
`acceso_materia` (de `lastcourseaccess`) y `acceso_campus` (de `lastaccess`) SHALL ser `registrado` si Moodle devolvió un valor mayor que 0, `nunca` si devolvió 0 y `sin_dato` si el campo falta o no es legible; la fecha ISO 8601 va en `ultimo_acceso_*` solo con `registrado` y es `null` en los otros casos. `sin_dato` MUST NOT convertirse en `nunca`, y sin el campo para toda la comisión la skill MUST NOT emitir el snapshot.

#### Scenario: Nunca abrió la materia
- **WHEN** `lastcourseaccess` vale 0
- **THEN** el alumno lleva `acceso_materia: "nunca"` y `ultimo_acceso_materia: null`

#### Scenario: Con acceso
- **WHEN** `lastcourseaccess` vale una marca de tiempo mayor que 0
- **THEN** el alumno lleva `acceso_materia: "registrado"` y la fecha ISO en `ultimo_acceso_materia`

#### Scenario: Campo ausente en algunos alumnos
- **WHEN** 2 de 25 alumnos no traen `lastcourseaccess`
- **THEN** ambos llevan `acceso_materia: "sin_dato"` y `ultimo_acceso_materia: null`, y el informe avisa «2 alumnos sin dato de acceso a la materia»

#### Scenario: Campo ausente en toda la comisión
- **WHEN** ningún alumno de la comisión trae `lastcourseaccess`
- **THEN** la comisión no genera snapshot y figura como error de permisos

### Requirement: Números y textos que el contrato admite
Las notas MUST redondearse a 4 decimales como máximo y su valor absoluto no superar 1 000 000 000. Todo texto (títulos, nombres, apellidos, etiquetas) SHALL normalizarse a Unicode NFC y sin caracteres de control. Estas reglas existen porque el contrato las valida con `NUMERO_NO_SOPORTADO` y `TEXTO_NO_NORMALIZADO`.

#### Scenario: Nota con decimales de más
- **WHEN** Moodle devuelve `graderaw: 83.333333`
- **THEN** el resultado lleva `nota: 83.3333`

#### Scenario: Apellido descompuesto
- **WHEN** un apellido llega con la `e` y el acento combinante separados
- **THEN** el snapshot lo informa en forma NFC

### Requirement: Fechas con zona y orden determinista
Todo instante SHALL convertirse del epoch de Moodle a ISO 8601 con el desplazamiento de `America/Argentina/Buenos_Aires` (`-03:00`), usando `tzdata`; un epoch menor o igual a 0 es `null`. Para que el `hash` sea estable, las comisiones SHALL ordenarse por número, los alumnos por `moodle_user_id`, las actividades por orden de aparición en el curso y los resultados por `cmid`.

#### Scenario: Epoch convertido
- **WHEN** Moodle devuelve `timemodified: 1788000000`
- **THEN** el snapshot informa la misma fecha con sufijo `-03:00`

#### Scenario: Mismos datos, mismo hash
- **WHEN** se arma dos veces el snapshot a partir de las mismas respuestas y la misma `fecha_corte`
- **THEN** los dos archivos son idénticos salvo `generado`
- **AND** su `hash` coincide
