# Spec Delta

## Purpose

Determina qué parte del catálogo puede nacer de una carga y qué debe estar registrado de antemano, de modo que la skill descubra actividades y comisiones nuevas sin permitir que un snapshot invente carreras, dictados ni permisos.

## ADDED Requirements

### Requirement: Campus y dictado registrados de antemano
La función SHALL resolver el campus por `campus.alias` y el dictado por el campus y `moodle_course_id`, y SHALL rechazar con `CAMPUS_NO_REGISTRADO` o `DICTADO_NO_REGISTRADO` si no existen, sin crear ninguno.

#### Scenario: Curso nuevo
- **WHEN** el snapshot trae un `moodle_course_id` que no está en el catálogo
- **THEN** la respuesta es `ok` falso con `DICTADO_NO_REGISTRADO` y el catálogo no cambia

#### Scenario: Alias desconocido
- **WHEN** `campus.alias` no existe
- **THEN** la respuesta es `ok` falso con `CAMPUS_NO_REGISTRADO`

### Requirement: Consistencia con el catálogo
La función SHALL rechazar con `DICTADO_INCONSISTENTE` un snapshot cuyo `materia_codigo`, `periodo` o `carrera_codigo` (si viene) no coincidan con los del dictado registrado, y con `DICTADO_CERRADO` si el dictado tiene estado `cerrado`.

#### Scenario: Materia distinta
- **WHEN** el curso corresponde en el catálogo a `PROG3` y el snapshot dice `PROG4`
- **THEN** la respuesta es `ok` falso con `DICTADO_INCONSISTENTE`

#### Scenario: Dictado cerrado
- **WHEN** el dictado está cerrado
- **THEN** la respuesta es `ok` falso con `DICTADO_CERRADO`

### Requirement: Actividades nuevas sin clasificar
La función SHALL crear toda actividad cuyo `cmid` no exista en el dictado con `clasificada` falsa, `incluida` falsa, `tipo` `otro` y `obligatoria` falsa, sin clave, y SHALL registrar la cantidad de actividades nuevas y de actividades sin clasificar en el resumen.

#### Scenario: Primera carga de un dictado
- **WHEN** se ingesta el primer snapshot de un dictado con 15 actividades
- **THEN** se crean 15 actividades sin clasificar, se guardan los resultados de todas y el resumen informa `actividades.nuevas` 15 y `actividades.sin_clasificar` 15

#### Scenario: Actividad nueva a mitad del periodo
- **WHEN** Moodle agrega una actividad y la skill sube un nuevo corte
- **THEN** la actividad nueva aparece sin clasificar y las ya clasificadas conservan su clasificación

### Requirement: La clasificación no se pisa
La función SHALL NOT modificar `clave`, `tipo`, `obligatoria`, `aprobacion_min`, `incluida` ni `clasificada` de una actividad existente.

#### Scenario: Reingesta de actividad clasificada
- **WHEN** se ingesta un snapshot con una actividad ya clasificada como `tp` incluida
- **THEN** sigue clasificada como `tp` incluida

### Requirement: Actualización de datos de origen
La función SHALL actualizar `modulo`, `titulo`, `seccion`, `vence`, `nota_max`, `escala` y `visible` de las actividades existentes solo cuando el usuario que carga tiene alcance sobre el dictado completo; un usuario con alcance solo de comisión SHALL poder agregar actividades nuevas pero no modificar las existentes.

#### Scenario: Coordinación corrige un vencimiento
- **WHEN** coordinación de materia sube un snapshot con una fecha de vencimiento distinta
- **THEN** la actividad queda con el vencimiento nuevo y el resumen informa una actividad actualizada

#### Scenario: Tutor con otra vista del curso
- **WHEN** un tutor sube un snapshot con un título distinto para una actividad existente
- **THEN** el título no cambia y no se informa error

### Requirement: Comisiones nuevas
La función SHALL crear una comisión cuyo `moodle_group_id` no exista en el dictado solo si el usuario tiene alcance sobre el dictado, y de lo contrario SHALL rechazar con `COMISION_NO_REGISTRADA`; la comisión creada SHALL tener estado `activa`.

#### Scenario: Coordinación descubre una comisión
- **WHEN** un usuario con alcance de dictado sube el snapshot de un grupo nuevo
- **THEN** se crea la comisión y se carga

#### Scenario: Tutor sin comisión registrada
- **WHEN** un tutor con alcance solo de comisión sube un grupo no registrado
- **THEN** la respuesta es `ok` falso con `COMISION_NO_REGISTRADA`

### Requirement: Docentes de la comisión
La función SHALL reemplazar el conjunto de `docente_comision` de cada comisión por los docentes del snapshot, actualizando nombre y rol de los existentes.

#### Scenario: Cambio de tutor
- **WHEN** el snapshot trae un docente nuevo y omite uno anterior
- **THEN** la comisión queda solo con los docentes del snapshot

### Requirement: Contenido no previsto
La función SHALL ignorar el bloque `extensiones` y SHALL NOT escribir en el catálogo nada que el contrato no defina.

#### Scenario: Extensiones presentes
- **WHEN** el snapshot incluye `extensiones` en la raíz y en un alumno
- **THEN** la carga se aplica y ningún dato de las extensiones se guarda
