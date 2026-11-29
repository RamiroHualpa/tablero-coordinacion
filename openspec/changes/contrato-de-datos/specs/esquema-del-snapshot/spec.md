# Spec Delta

## Purpose

Fija la estructura exacta del documento `seguimiento.snapshot` v1 como JSON Schema, para que la skill, la base de datos y el tablero compartan un único formato que además impide por construcción el paso de datos personales no previstos.

## ADDED Requirements

### Requirement: Esquema publicado como fuente de verdad
El contrato SHALL publicarse como un JSON Schema draft 2020-12 en `contrato/schema/seguimiento.snapshot.v1.schema.json`, con `$id` estable, y ese archivo SHALL ser la única definición de la forma del documento; ningún validador ni tipo puede divergir de él.

#### Scenario: Metaesquema
- **WHEN** se valida el archivo del esquema contra el metaesquema de draft 2020-12
- **THEN** el esquema es válido y declara `$schema`, `$id`, `title` y la versión del esquema en `x-version-esquema`

#### Scenario: Un solo origen
- **WHEN** se compara el esquema cargado por el validador Python con el cargado por el validador TypeScript
- **THEN** ambos son byte a byte el mismo archivo

### Requirement: Encabezado del snapshot
El snapshot SHALL tener las propiedades obligatorias `contrato` (constante `seguimiento.snapshot`), `version`, `generado`, `fecha_corte`, `campus`, `dictado`, `actividades` y `comisiones`, y SHALL admitir la propiedad opcional `extensiones`.

#### Scenario: Documento mínimo válido
- **WHEN** se valida un snapshot con las ocho propiedades obligatorias, una actividad y una comisión sin alumnos
- **THEN** el resultado es válido

#### Scenario: Contrato equivocado
- **WHEN** `contrato` vale `otro.contrato`
- **THEN** el resultado es inválido con un error de esquema en `/contrato`

### Requirement: Bloque generado
`generado` SHALL contener `en` (fecha y hora con zona), `herramienta` (texto de 1 a 100 caracteres), `modo` (`tutor`, `materia` o `coordinacion`) y `hash` (64 hexadecimales en minúscula).

#### Scenario: Modo desconocido
- **WHEN** `generado.modo` vale `administrador`
- **THEN** el resultado es inválido con un error de esquema en `/generado/modo`

#### Scenario: Hash mal formado
- **WHEN** `generado.hash` tiene 63 caracteres
- **THEN** el resultado es inválido con un error de esquema en `/generado/hash`

### Requirement: Fechas con zona horaria
Todo valor de fecha y hora SHALL tener la forma ISO 8601 `AAAA-MM-DDThh:mm:ss[.ffffff]` seguida de `Z` o de un desplazamiento `±hh:mm`, y el esquema SHALL imponerlo con un patrón y no con el formato `date-time`.

#### Scenario: Fecha sin zona
- **WHEN** `fecha_corte` vale `2026-11-29T10:00:00`
- **THEN** el resultado es inválido con un error de esquema en `/fecha_corte`

#### Scenario: Desplazamiento válido
- **WHEN** `fecha_corte` vale `2026-11-29T10:00:00-03:00`
- **THEN** la propiedad es válida

### Requirement: Campus y dictado
`campus` SHALL tener `alias` (`^[a-z0-9][a-z0-9_-]{1,31}$`) y `url` (`http` o `https`); `dictado` SHALL tener `moodle_course_id` (entero ≥ 1), `nombre_curso`, `materia_codigo` (`^[A-Z][A-Z0-9_]{1,15}$`) y `periodo` (`^[0-9]{4}-[0-9A-Z]{1,4}$`), y admitir `carrera_codigo` opcional con el mismo patrón que `materia_codigo`.

#### Scenario: Alias inválido
- **WHEN** `campus.alias` vale `TUPaD Central`
- **THEN** el resultado es inválido con un error de esquema en `/campus/alias`

#### Scenario: Carrera opcional
- **WHEN** el dictado no incluye `carrera_codigo`
- **THEN** el documento es válido

### Requirement: Actividades
Cada elemento de `actividades` SHALL tener `cmid` (entero ≥ 1), `modulo` (`assign`, `quiz`, `forum`, `lesson`, `workshop` u `otro`), `titulo` (1 a 300 caracteres), `seccion` (texto o nulo), `vence` (fecha y hora o nulo), `nota_max` (número positivo o nulo), `escala` (nulo o un objeto con `nombre` y `valores` de 2 a 100 textos ordenados de peor a mejor) y `visible` (booleano); y la lista SHALL tener como máximo 500 elementos.

#### Scenario: Actividad sin vencimiento
- **WHEN** una actividad tiene `vence` nulo
- **THEN** es válida

#### Scenario: Módulo fuera de la enumeración
- **WHEN** `modulo` vale `scorm`
- **THEN** el resultado es inválido con un error de esquema en `/actividades/0/modulo`

### Requirement: Comisiones y docentes
Cada comisión SHALL tener `moodle_group_id` (entero ≥ 1), `nombre` (1 a 100 caracteres), `docentes` (hasta 50, cada uno con `moodle_user_id`, `nombre` y `rol` entre `tutor`, `profesor`, `coordinador` y `otro`) y `alumnos` (hasta 1500); un snapshot SHALL tener de 1 a 100 comisiones.

#### Scenario: Comisión vacía
- **WHEN** una comisión tiene `alumnos` con cero elementos
- **THEN** es válida, porque representa una comisión sin matrícula

#### Scenario: Sin comisiones
- **WHEN** `comisiones` tiene cero elementos
- **THEN** el resultado es inválido con un error de esquema en `/comisiones`

### Requirement: Alumnos y resultados
Cada alumno SHALL tener `moodle_user_id`, `apellido` y `nombres` (1 a 120 caracteres), `activo_en_moodle`, `ultimo_acceso_materia` y `ultimo_acceso_campus` (fecha y hora o nulo) y `resultados`; cada resultado SHALL tener `cmid`, `entrega` (`entregada`, `borrador`, `sin_entrega`, `no_aplica`), `entregada_en`, `correccion` (`corregida`, `pendiente`, `no_aplica`), `nota`, `nota_texto`, `calificada_en`, y las propiedades anulables SHALL ser obligatorias con valor nulo explícito.

#### Scenario: Alumno completo
- **WHEN** un alumno trae todas sus propiedades y un resultado por actividad
- **THEN** es válido

#### Scenario: Acceso omitido
- **WHEN** un alumno omite `acceso_materia`
- **THEN** el resultado es inválido con un error de esquema en `/comisiones/0/alumnos/0`

#### Scenario: Propiedad omitida
- **WHEN** un resultado omite `nota_texto` en lugar de enviarla como nula
- **THEN** el resultado es inválido con un error de esquema en `/comisiones/0/alumnos/0/resultados/0`

### Requirement: Estado de acceso de un alumno
Cada alumno SHALL tener `acceso_materia` y `acceso_campus`, obligatorios, con valor `registrado` (el campus informó un último acceso), `nunca` (informó que nunca accedió) o `sin_dato` (no se pudo saber); `ultimo_acceso_materia` y `ultimo_acceso_campus` SHALL seguir presentes y llevar la fecha solo si el estado es `registrado`.

#### Scenario: Acceso registrado
- **WHEN** `acceso_materia` es `registrado` y `ultimo_acceso_materia` tiene una fecha
- **THEN** el alumno es válido

#### Scenario: Nunca abrió
- **WHEN** `acceso_materia` es `nunca` y `ultimo_acceso_materia` es nulo
- **THEN** el alumno es válido

#### Scenario: Estado fuera de la enumeración
- **WHEN** `acceso_campus` vale `desconocido`
- **THEN** el resultado es inválido con un error de esquema en `/comisiones/0/alumnos/0/acceso_campus`

### Requirement: Privacidad por construcción
Todos los objetos del esquema, salvo `extensiones`, SHALL declarar `additionalProperties: false`, de modo que propiedades como `email`, `dni` o `telefono` sean rechazadas.

#### Scenario: Email en un alumno
- **WHEN** un alumno incluye la propiedad `email`
- **THEN** el resultado es inválido con un error de esquema por propiedad adicional en `/comisiones/0/alumnos/0`

#### Scenario: Propiedad desconocida en el encabezado
- **WHEN** el documento incluye la propiedad `notas_internas`
- **THEN** el resultado es inválido

### Requirement: Bloque de extensiones
`extensiones` SHALL ser opcional en la raíz y en cada alumno, SHALL ser un objeto cuyas claves cumplan `^[a-z][a-z0-9_]{1,31}$` y cuyos valores sean objetos, y su contenido SHALL ser libre dentro de cada clave.

#### Scenario: Fuente futura
- **WHEN** un alumno trae `extensiones` con la clave `tutor_n4` y un objeto cualquiera
- **THEN** el documento es válido

#### Scenario: Valor que no es objeto
- **WHEN** una clave de `extensiones` tiene valor numérico
- **THEN** el resultado es inválido con un error de esquema en `/extensiones/<clave>`

### Requirement: Solo hechos
El esquema SHALL NOT incluir propiedades que representen condiciones derivadas (regular, promocionado, habilitado, en riesgo, inactivo).

#### Scenario: Condición derivada
- **WHEN** un alumno incluye `en_riesgo` o `regular`
- **THEN** el resultado es inválido por propiedad adicional
