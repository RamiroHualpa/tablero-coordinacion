# Spec Delta

## Purpose

Garantiza que cada persona vea únicamente lo que su alcance permite y que los datos de Moodle solo puedan entrar por la función de ingesta, aun conociendo la clave pública y la estructura de la base.

## ADDED Requirements

### Requirement: RLS en todas las tablas
Toda tabla del esquema `public` SHALL tener la seguridad por fila habilitada, y una tabla sin política aplicable para un rol SHALL devolver cero filas y rechazar escrituras a ese rol.

#### Scenario: Auditoría de tablas
- **WHEN** se consulta el catálogo del sistema por tablas de `public` con `relrowsecurity` falso
- **THEN** no hay ninguna

#### Scenario: Tabla nueva sin política
- **WHEN** un change posterior crea una tabla con RLS y sin políticas
- **THEN** ningún usuario del tablero ve sus filas hasta que se defina una política

### Requirement: Rol anónimo sin acceso
El rol `anon` SHALL NOT tener privilegios sobre tablas, vistas ni funciones del esquema `public`.

#### Scenario: Consulta anónima
- **WHEN** una consulta usa el rol `anon` para leer `carrera`
- **THEN** la base responde con error de permiso denegado

### Requirement: Aislamiento de hechos por comisión
Las filas de `inscripcion`, `resultado`, `resultado_historial`, `estado_alumno` y `snapshot` SHALL ser visibles solo para usuarios cuyo alcance cubre la comisión de la fila, y `alumno` solo cuando existe una inscripción en una comisión alcanzada; el autor de un `snapshot` SHALL ver además los suyos.

#### Scenario: Tutor y otra comisión
- **WHEN** un tutor con alcance sobre la comisión A consulta `resultado`
- **THEN** solo recibe resultados de A y cero de la comisión B del mismo dictado

#### Scenario: Alumno en dos comisiones
- **WHEN** un tutor de A consulta `alumno` y un alumno cursa en A y en B
- **THEN** ve la fila del alumno, pero solo las inscripciones y resultados de A

#### Scenario: Coordinación de carrera
- **WHEN** un usuario con rol `coordinacion_carrera` y alcance sobre la carrera TUP consulta `resultado`
- **THEN** recibe resultados de todas las comisiones de TUP y ninguno de otra carrera

#### Scenario: Coordinación de materia
- **WHEN** un usuario con rol `coordinacion_materia` y alcance sobre el dictado D consulta `comision`
- **THEN** recibe las comisiones de D y ninguna de otro dictado

### Requirement: Lectura del catálogo por contexto
`carrera`, `materia` y `dictado` SHALL leerse por visibilidad de contexto, `comision`, `docente_comision` por alcance, `actividad` por la visibilidad de su dictado, y `campus` y `periodo` por cualquier usuario con perfil activo.

#### Scenario: Usuario con perfil activo y sin alcances
- **WHEN** un usuario con rol `lectura` y sin alcances consulta `campus`
- **THEN** ve todos los campus y cero filas en `comision`, `alumno` y `resultado`

### Requirement: Escritura de catálogo
La inserción y modificación de `carrera`, `campus` y `periodo` SHALL estar permitida solo a `admin`; la de `materia`, `dictado` y `comision` a quien tenga la capacidad `catalogo_escribir` con alcance de carrera sobre el nodo; y el borrado en todas las tablas del catálogo SHALL estar denegado a todo usuario del tablero.

#### Scenario: Coordinación de carrera crea un dictado
- **WHEN** un usuario con rol `coordinacion_carrera` de TUP inserta un dictado de una materia de TUP
- **THEN** la base lo acepta

#### Scenario: Dictado de otra carrera
- **WHEN** el mismo usuario inserta un dictado de una materia de otra carrera
- **THEN** la base lo rechaza por política de seguridad por fila

#### Scenario: Tutor edita catálogo
- **WHEN** un tutor intenta actualizar `comision.nombre`
- **THEN** la base no modifica ninguna fila

### Requirement: Permisos de columna en actividad y dictado
Un usuario con `catalogo_escribir` SHALL poder actualizar en `actividad` solo `clave`, `tipo`, `obligatoria`, `aprobacion_min`, `aprobacion_etiquetas`, `incluida` y `clasificada`, y en `dictado` solo `reglas`, `umbrales` y `estado`; las columnas de origen Moodle SHALL ser inmodificables desde el tablero.

#### Scenario: Clasificar una actividad
- **WHEN** coordinación actualiza `tipo` e `incluida` de una actividad de su carrera
- **THEN** la base lo acepta

#### Scenario: Cambiar el título
- **WHEN** coordinación intenta actualizar `actividad.titulo`
- **THEN** la base responde con permiso denegado para la columna

### Requirement: Hechos escritos solo por funciones definidoras
Ningún rol del tablero (incluido `admin`) SHALL tener privilegios `INSERT`, `UPDATE` ni `DELETE` sobre `alumno`, `inscripcion`, `resultado`, `resultado_historial`, `estado_alumno`, `snapshot`, `docente_comision`, `indicador_comision` ni sobre la inserción en `actividad`; esas escrituras SHALL realizarse exclusivamente mediante funciones `security definer`.

#### Scenario: Administrador inserta un resultado
- **WHEN** un administrador ejecuta `INSERT` sobre `resultado`
- **THEN** la base responde con permiso denegado

#### Scenario: Función definidora
- **WHEN** una función `security definer` propiedad del dueño de las tablas inserta en `resultado`
- **THEN** la inserción tiene efecto aunque quien la invoca no tenga privilegios de escritura

### Requirement: Gestión de alertas y bitácora
`alerta` y `bitacora` SHALL leerse por alcance sobre su ámbito. `alerta` MUST NOT aceptar `INSERT`, `UPDATE` ni `DELETE` directos de `authenticated`: se gestiona solo con las funciones del change 7. La inserción en `bitacora` SHALL requerir `gestion_escribir` y alcance sobre el ámbito, registrar como autor a quien inserta y ser de solo agregado.

#### Scenario: Update directo de alerta rechazado
- **WHEN** un coordinador con `gestion_escribir` ejecuta `UPDATE alerta SET estado = 'resuelta'` sobre una alerta de su alcance
- **THEN** la base lo rechaza y la alerta queda igual

#### Scenario: Tutor lee alertas de su comisión
- **WHEN** un tutor consulta `alerta`
- **THEN** ve las alertas de ámbito comisión de sus comisiones y ninguna de ámbito dictado o carrera

#### Scenario: Autor falsificado
- **WHEN** un usuario inserta una nota de bitácora con `autor_id` de otro usuario
- **THEN** la base la rechaza

#### Scenario: Bitácora inmutable
- **WHEN** un coordinador intenta actualizar o borrar una nota de bitácora
- **THEN** la base no modifica ninguna fila

### Requirement: Entradas automáticas de bitácora
La inserción en `bitacora` SHALL aceptar la columna `automatica` bajo las mismas condiciones que el resto de la fila (capacidad `gestion_escribir`, alcance sobre el ámbito y autor igual al usuario).

#### Scenario: Entrada automática propia
- **WHEN** un coordinador inserta una entrada con `automatica` verdadera y su propio `autor_id`
- **THEN** la base la acepta

#### Scenario: Entrada automática sin alcance
- **WHEN** un tutor inserta una entrada con `automatica` verdadera sobre un ámbito fuera de su alcance
- **THEN** la base la rechaza

### Requirement: Vistas guardadas
`vista_guardada` SHALL poder leerla su dueño y, si `compartida` es verdadera, cualquier usuario con perfil activo; solo el dueño SHALL poder insertarla, modificarla o borrarla.

#### Scenario: Vista compartida
- **WHEN** un coordinador marca una vista como compartida
- **THEN** un tutor la ve en su listado

#### Scenario: Modificación ajena
- **WHEN** un tutor intenta actualizar una vista compartida de otro usuario
- **THEN** la base no modifica ninguna fila

### Requirement: Vistas con los permisos de quien consulta
Toda vista del esquema `public` SHALL declararse con `security_invoker = true`, de modo que aplique las políticas del usuario que consulta.

#### Scenario: Vista de un change posterior
- **WHEN** se crea una vista sin `security_invoker`
- **THEN** la prueba de auditoría de vistas falla
