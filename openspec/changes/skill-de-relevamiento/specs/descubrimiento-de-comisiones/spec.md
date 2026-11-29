## ADDED Requirements

### Requirement: Cursos visibles para el usuario
La skill SHALL listar los cursos del usuario con `core_enrol_get_users_courses` (usando el `userid` de `core_webservice_get_site_info`) y devolver `course_id`, nombre completo y nombre corto. Solo esos cursos son relevables: un `course_id` ajeno MUST producir un error de alcance antes de pedir datos.

#### Scenario: Curso fuera de alcance
- **WHEN** el usuario pide relevar el curso 99 y Moodle no lo incluye entre sus cursos
- **THEN** el comando termina con el error «el curso 99 no está entre tus cursos en este campus»
- **AND** no se llama a ninguna otra función sobre ese curso

### Requirement: Clasificación de grupos
La skill SHALL clasificar cada grupo (`core_group_get_course_groups`) en `comision`, `regional` u `otro` con una única función pura, sobre el nombre completo y sin distinguir mayúsculas. Las expresiones MUST estar ancladas en ambos extremos y el número de la comisión es el último número del nombre. Lo que no es comisión SHALL informarse por nombre en `grupos_ignorados`; un grupo no reconocido nunca se oculta.

#### Scenario: Los dos vocabularios del campus
- **WHEN** el curso tiene los grupos «A26 C1-06», «Comisión 7», «R-Rosario», «Entrego_1er_examen» y «Miercoles 19:00 Hs.»
- **THEN** las comisiones son «A26 C1-06» (com6) y «Comisión 7» (com7)
- **AND** `grupos_ignorados` contiene los otros tres nombres

#### Scenario: Nombre con sufijo
- **WHEN** un grupo se llama «A26 C1-06 (baja)» o «Comisión 1 - Coloquio»
- **THEN** se clasifica como `otro`

#### Scenario: Regional con distinta capitalización
- **WHEN** un grupo se llama «r-córdoba»
- **THEN** se clasifica como `regional`

### Requirement: Patrones de nombre de comisión
Los patrones SHALL ser `^\s*[A-Z]\d{2}\s+C\d+\s*-\s*(\d+)\s*$` (cohorte, como «A26 C1-06» o «M25 C4-03»), `^\s*comisi[oó]n\s*(?:n\s*[°ºo]?\s*)?(\d{1,3})\s*$` (simple, como «Comisión 7» o «COMISIÓN N° 7») y `^\s*R\s*-\s*(.+?)\s*$` (regional). En «A26 C1-06» la letra es la cohorte de ingreso, `C1` la materia y `06` la comisión.

#### Scenario: Número de comisión
- **WHEN** el grupo se llama «M25 C4-03»
- **THEN** la etiqueta es `com3`

#### Scenario: Ordinal escrito
- **WHEN** el grupo se llama «COMISIÓN N° 7»
- **THEN** la etiqueta es `com7`

#### Scenario: Texto que menciona comisiones
- **WHEN** un grupo se llama «Inscripción a Comisiones»
- **THEN** se clasifica como `otro`

### Requirement: Padrón de una comisión
Para cada comisión la skill SHALL leer los matriculados con `core_enrol_get_enrolled_users` filtrando por `groupid`. Es alumno quien tiene rol `student` o quien no declara ningún rol; es docente quien tiene algún rol y ninguno es `student`. Un matriculado sin roles MUST contarse como alumno: no se nombra responsable a nadie por un campo vacío.

#### Scenario: Docente matriculado en la comisión
- **WHEN** el padrón trae a un usuario con rol `editingteacher` y 25 con rol `student`
- **THEN** la comisión tiene 25 alumnos y 1 docente

#### Scenario: Matriculado sin roles
- **WHEN** un matriculado llega con la lista de roles vacía
- **THEN** cuenta como alumno

### Requirement: Alumnos activos y suspendidos
La skill SHALL hacer dos lecturas del padrón por comisión: una con `onlyactive=1` y otra sin filtrar. Un alumno presente solo en la segunda MUST informarse con `activo_en_moodle: false`. Si falla la lectura sin filtrar, todos los de la primera quedan activos y la corrida agrega un aviso.

#### Scenario: Alumno suspendido
- **WHEN** un alumno aparece en la lectura sin filtrar y no en la de `onlyactive=1`
- **THEN** figura en el snapshot con `activo_en_moodle: false`

#### Scenario: Falla la lectura completa
- **WHEN** la lectura sin filtrar devuelve un error
- **THEN** todos los alumnos activos quedan con `activo_en_moodle: true` y la corrida registra el aviso

### Requirement: Los dos relojes de acceso
La skill SHALL tomar de la misma respuesta del padrón `lastcourseaccess` (materia) y `lastaccess` (campus) y MUST tratarlos como relojes distintos: el de la materia decide la actividad en el curso; el del campus solo indica que la persona sigue usando Moodle. Cada reloj tiene tres estados: con fecha (mayor que 0), `nunca` (vino 0) y `sin_dato` (el campo no vino). `sin_dato` MUST NOT convertirse en `nunca`.

#### Scenario: Entra al campus pero no abre la materia
- **WHEN** un alumno tiene `lastaccess` de ayer y `lastcourseaccess` de hace 20 días
- **THEN** el snapshot informa ambas fechas por separado

#### Scenario: Campo ausente
- **WHEN** la respuesta de un alumno no incluye `lastcourseaccess`
- **THEN** el estado de acceso a la materia es `sin_dato`
- **AND** el snapshot no afirma que nunca abrió la materia

### Requirement: Elección del tutor por alcance
En los modos materia y coordinación, la skill SHALL elegir como tutor de cada comisión al docente que aparece en menos comisiones del curso; quien aparece en varias es de cátedra y lleva rol `profesor`. Los empates se resuelven por rol (`teacher` a secas antes que `editingteacher`) y luego por `userid`, y si decide el rol el informe MUST avisar que es un criterio débil.

#### Scenario: Profesor de cátedra en varias comisiones
- **WHEN** el docente A aparece en las comisiones 1, 2 y 3 y el docente B solo en la 2
- **THEN** el tutor de la comisión 2 es B
- **AND** A figura con rol `profesor`

#### Scenario: Empate de alcance
- **WHEN** dos docentes aparecen en una sola comisión cada uno, ambos en la misma
- **THEN** se elige por rol y el informe incluye el aviso de criterio débil

### Requirement: Comisión sin docente y modo tutor
Una comisión sin docentes MUST informarse como hallazgo (`docentes: []` y aviso), no como falla de lectura. En modo tutor, donde las otras comisiones no se pueden leer, el tutor SHALL ser el propio usuario si figura entre los docentes del grupo y el resto es `otro`.

#### Scenario: Comisión sin docente
- **WHEN** el padrón no tiene ningún matriculado sin rol `student`
- **THEN** `docentes` queda vacío y la corrida lista «comisión sin docente asignado»

#### Scenario: Modo tutor
- **WHEN** el usuario es docente del grupo y hay otro docente de cátedra
- **THEN** el usuario lleva rol `tutor` y el otro `otro`

### Requirement: Comando descubrir
`descubrir` SHALL mostrar los cursos del usuario y, por curso, las comisiones reconocidas (con su etiqueta `comN`), los `grupos_ignorados`, la cantidad de actividades calificables y si el curso es un dictado del catálogo. Con `--curso` MUST listar además las actividades con `cmid`, módulo, título, sección y vencimiento.

#### Scenario: Curso fuera del catálogo
- **WHEN** el curso 57 no es un dictado del catálogo
- **THEN** `descubrir` lo marca «no está en el catálogo: pedí a coordinación que lo cree antes de relevar»

#### Scenario: Listado de actividades
- **WHEN** se ejecuta `descubrir --curso 57`
- **THEN** cada actividad aparece con su `cmid`, módulo, título, sección y fecha de vencimiento

### Requirement: Sugerencias de clasificación desde el título
`descubrir --curso` SHALL ofrecer una sugerencia de unidad y semana por actividad con una función pura portada de `titulos.py`: el código `U{n}S{m}` gana sobre las palabras sueltas; `unidad N` da la unidad; un prefijo anclado `S{n}-` da la semana; «integrador», «parcial», «recuperatorio» y «extraordinari» marcan actividad fuera de la cadencia semanal. Las sugerencias son orientativas y MUST NOT incluirse en ningún snapshot.

#### Scenario: Título con código estructurado
- **WHEN** el título es «ENTREGA U2S1: Ejercicio 8 de la Práctica 1»
- **THEN** la sugerencia es unidad 2, semana 1 (no la unidad 1 del cuadernillo)

#### Scenario: Prefijo de semana
- **WHEN** el título es «S5-Cuestionario: técnicas de conteo»
- **THEN** la sugerencia es semana 5 sin unidad

#### Scenario: Instancia fuera de cadencia
- **WHEN** el título contiene «Recuperatorio»
- **THEN** la sugerencia marca fuera de cadencia
