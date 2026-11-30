# Spec Delta

## Purpose

Define la puerta de entrada de los datos: quién puede llamar a la función de ingesta, qué valida antes de tocar la base, qué responde y con qué códigos de error estables, de modo que la skill y el tablero puedan interpretar cualquier resultado sin leer mensajes.

## ADDED Requirements

### Requirement: Función de ingesta única
La base SHALL exponer `public.ingestar_snapshot(p_snapshot jsonb, p_opciones jsonb DEFAULT '{}')` como `security definer`, ejecutable solo por usuarios autenticados, y SHALL ser el único camino por el que se escriben los hechos de un snapshot.

#### Scenario: Llamada anónima
- **WHEN** el rol `anon` invoca la función
- **THEN** la base rechaza la ejecución por falta de permiso

#### Scenario: Escritura directa
- **WHEN** un usuario autenticado intenta insertar en `resultado` sin pasar por la función
- **THEN** la base responde con permiso denegado

### Requirement: Respuesta uniforme
La función SHALL devolver siempre un objeto JSON con `ok` (booleano) y `version_rpc` (entero); si `ok` es verdadero SHALL incluir `duplicado`, `snapshots` (un elemento por comisión con `snapshot_id`, `comision_id`, `moodle_group_id`, `duplicado` y `resumen`) y `avisos`; si es falso SHALL incluir `codigo`, `mensaje` y `detalles`, sin elevar una excepción de PostgreSQL para errores de dominio.

#### Scenario: Carga aceptada
- **WHEN** se ingesta un snapshot válido de una comisión
- **THEN** la respuesta tiene `ok` verdadero, `duplicado` falso y un elemento en `snapshots` con su `snapshot_id`

#### Scenario: Error de dominio
- **WHEN** el snapshot declara un dictado no registrado
- **THEN** la respuesta tiene `ok` falso y `codigo` `DICTADO_NO_REGISTRADO`, y la base conserva su estado anterior

### Requirement: Identidad y permiso
La función SHALL rechazar con `NO_AUTENTICADO` si no hay identidad, con `SIN_PERFIL` si el usuario no tiene perfil activo y con `SIN_PERMISO` si su rol no tiene la capacidad `ingestar`.

#### Scenario: Rol de solo lectura
- **WHEN** un usuario con rol `lectura` ingesta un snapshot válido
- **THEN** la respuesta es `ok` falso con `SIN_PERMISO` y no se escribe ninguna fila

#### Scenario: Usuario sin perfil
- **WHEN** un usuario autenticado sin perfil ingesta un snapshot
- **THEN** la respuesta es `ok` falso con `SIN_PERFIL`

### Requirement: Alcance sobre la comisión
La función SHALL rechazar con `SIN_ALCANCE` todo el documento si el usuario no tiene alcance sobre alguna de las comisiones que contiene, y la carga SHALL ser todo o nada para el documento.

#### Scenario: Tutor sube otra comisión
- **WHEN** un tutor con alcance sobre la comisión A sube un snapshot de la comisión B del mismo dictado
- **THEN** la respuesta es `ok` falso con `SIN_ALCANCE` y no cambia ninguna tabla

#### Scenario: Documento con dos comisiones y alcance parcial
- **WHEN** un tutor con alcance sobre A sube un snapshot que contiene A y B
- **THEN** se rechaza todo con `SIN_ALCANCE` y A tampoco se actualiza

#### Scenario: Coordinación sube cualquier comisión de su carrera
- **WHEN** un usuario con alcance sobre la carrera sube un snapshot de cualquiera de sus comisiones
- **THEN** la carga se acepta

### Requirement: Contrato y versión
La función SHALL rechazar con `CONTRATO_DESCONOCIDO` si `contrato` no es `seguimiento.snapshot` y con `VERSION_NO_SOPORTADA` si la versión mayor no está soportada o la menor supera la máxima conocida; el rechazo SHALL listar las versiones soportadas en `detalles`.

#### Scenario: Versión mayor futura
- **WHEN** el documento declara `version` `2.0.0` y la función solo soporta la mayor 1
- **THEN** la respuesta es `ok` falso con `VERSION_NO_SOPORTADA` y `detalles` indica `["1.0"]` como soportada

#### Scenario: Versión menor anterior
- **WHEN** el documento declara `1.0.0` y la función conoce hasta `1.2`
- **THEN** la carga se procesa

### Requirement: Tamaño máximo
La función SHALL rechazar con `SNAPSHOT_DEMASIADO_GRANDE` un documento cuya representación textual supere 5 MiB, antes de analizar su contenido.

#### Scenario: Documento enorme
- **WHEN** se envía un documento de 6 MiB
- **THEN** la respuesta es `ok` falso con `SNAPSHOT_DEMASIADO_GRANDE` y no se consulta ninguna tabla del catálogo

### Requirement: Forma mínima
La función SHALL rechazar con `FORMA_INVALIDA` un documento al que le falte una propiedad que la función usa, que tenga un tipo equivocado o un valor fuera de enumeración, con claves duplicadas (`cmid`, `moodle_group_id`, o `moodle_user_id` en una comisión, o un `cmid` repetido en los resultados de un alumno) o con resultados que referencien actividades inexistentes, y SHALL informar en `detalles` hasta 20 rutas con su tipo de problema sin repetir valores personales.

#### Scenario: Resultado de una actividad inexistente
- **WHEN** un resultado referencia un `cmid` que no figura en `actividades`
- **THEN** la respuesta es `ok` falso con `FORMA_INVALIDA` y `detalles` contiene la ruta del resultado

#### Scenario: Detalles sin datos personales
- **WHEN** falla la forma de un alumno
- **THEN** `detalles` contiene rutas y descripciones, y no el apellido ni los nombres

#### Scenario: Ejemplos inválidos del contrato
- **WHEN** se ingestan todos los ejemplos inválidos del change 2
- **THEN** ninguno produce `ERROR_INTERNO` ni una excepción de PostgreSQL: cada uno devuelve `ok` falso con un código estable o se acepta de forma consistente

### Requirement: Fecha de corte razonable
La función SHALL rechazar con `FECHA_CORTE_FUTURA` un snapshot cuya `fecha_corte` supere en más de 10 minutos la hora de la base.

#### Scenario: Reloj adelantado
- **WHEN** la `fecha_corte` es de mañana
- **THEN** la respuesta es `ok` falso con `FECHA_CORTE_FUTURA`

### Requirement: Datos personales fuera de las respuestas y los registros
Los mensajes de error, `detalles`, `resumen`, `errores` de `snapshot` y avisos SHALL NOT contener apellidos, nombres ni identificadores de usuarios de Moodle.

#### Scenario: Revisión de errores guardados
- **WHEN** se inspeccionan los `errores` de un snapshot rechazado
- **THEN** solo contienen códigos, rutas genéricas y cantidades

### Requirement: Códigos de error estables
Los códigos de error SHALL ser `NO_AUTENTICADO`, `SIN_PERFIL`, `SIN_PERMISO`, `SNAPSHOT_DEMASIADO_GRANDE`, `CONTRATO_DESCONOCIDO`, `VERSION_NO_SOPORTADA`, `FORMA_INVALIDA`, `FECHA_CORTE_FUTURA`, `CAMPUS_NO_REGISTRADO`, `DICTADO_NO_REGISTRADO`, `DICTADO_INCONSISTENTE`, `DICTADO_CERRADO`, `SIN_ALCANCE`, `COMISION_NO_REGISTRADA`, `SNAPSHOT_OBSOLETO`, `PADRON_REDUCIDO` y `ERROR_INTERNO`, y un código publicado SHALL NOT cambiar de significado.

#### Scenario: Falla inesperada
- **WHEN** ocurre una excepción no prevista durante la escritura
- **THEN** la respuesta es `ok` falso con `ERROR_INTERNO`, el código SQLSTATE en `detalles`, y no queda ninguna fila escrita por esa carga

### Requirement: Rendimiento
La función SHALL ingestar un snapshot de una comisión de 25 alumnos y 30 actividades en menos de 300 ms en PostgreSQL (menos de 2 s en PGlite) y uno de 500 alumnos y 100 actividades en menos de 5 s (este último, por su tamaño, ejecutado por la función interna de procesamiento: con la matriz completa supera los 5 MiB que admite la función pública), usando operaciones por conjuntos y no un recorrido fila por fila.

#### Scenario: Comisión típica
- **WHEN** se ingesta la comisión sintética típica
- **THEN** la prueba de tiempo pasa en el arnés

#### Scenario: Comisión grande
- **WHEN** se ingesta una comisión replicada de 500 alumnos y 100 actividades
- **THEN** la carga termina dentro del tiempo objetivo del arnés (10 s en PGlite)
