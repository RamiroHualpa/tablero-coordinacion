# Spec Delta

## Purpose

Define el modelo relacional completo de la base (catálogo, hechos, serie temporal, indicadores, gestión y acceso) con sus claves, restricciones e índices, de modo que la ingesta, el cálculo de indicadores y el tablero lean y escriban sobre una estructura única y estable.

## ADDED Requirements

### Requirement: Convenciones de tablas
Toda tabla del esquema `public` SHALL usar nombres en español en `snake_case` en singular, clave primaria `id` de tipo `uuid` con valor por defecto `gen_random_uuid()` (salvo `perfil` y las tablas de pertenencia declaradas), columnas `creado_en` y `actualizado_en` de tipo `timestamptz`, y `actualizado_en` SHALL actualizarse en cada `UPDATE` mediante un disparador común.

#### Scenario: Sello de actualización
- **WHEN** se actualiza una fila de `actividad`
- **THEN** `actualizado_en` queda con la hora de la transacción y `creado_en` no cambia

#### Scenario: Identificadores
- **WHEN** se inserta una fila sin indicar `id`
- **THEN** la base asigna un UUID

### Requirement: Catálogo académico
La base SHALL tener las tablas `carrera`, `campus`, `periodo`, `materia`, `dictado`, `comision`, `docente_comision` y `actividad`, con las unicidades `carrera.codigo`, `campus.alias`, `periodo.codigo`, `(materia.carrera_id, materia.codigo)`, `(dictado.campus_id, dictado.moodle_course_id)`, `(comision.dictado_id, comision.moodle_group_id)`, `(docente_comision.comision_id, moodle_user_id)` y `(actividad.dictado_id, cmid)`.

#### Scenario: Curso de Moodle repetido en un campus
- **WHEN** se inserta un segundo dictado con el mismo campus y el mismo `moodle_course_id`
- **THEN** la base rechaza la fila por violación de unicidad

#### Scenario: Mismo curso en otro campus
- **WHEN** se inserta un dictado con el mismo `moodle_course_id` en otro campus
- **THEN** la base lo acepta, porque los identificadores de Moodle solo son únicos por campus

### Requirement: Clasificación de actividades
`actividad` SHALL tener columnas de origen Moodle (`cmid`, `modulo`, `titulo`, `seccion`, `vence`, `nota_max`, `escala`, `visible`) y columnas de clasificación (`clave`, `tipo`, `obligatoria`, `aprobacion_min`, `incluida`, `clasificada`), con `tipo` restringido a `tp`, `parcial`, `recuperatorio`, `tpi`, `cierre_unidad`, `cuestionario` y `otro`, valores por defecto `tipo = 'otro'`, `obligatoria = false`, `incluida = false`, `clasificada = false`, y `clave` única por dictado cuando no es nula.

#### Scenario: Actividad recién descubierta
- **WHEN** se inserta una actividad solo con las columnas de origen
- **THEN** queda con `tipo` `otro`, `incluida` falsa y `clasificada` falsa

#### Scenario: Clave repetida
- **WHEN** dos actividades del mismo dictado reciben la clave `tp_u1`
- **THEN** la base rechaza la segunda

### Requirement: Criterio de aprobación por etiquetas
`actividad` SHALL tener la columna `aprobacion_etiquetas` (`text[]`, nula por defecto) con las etiquetas de escala que cuentan como aprobado, usada por el motor de reglas (change 6) junto con `aprobacion_min`.

#### Scenario: Actividad con escala
- **WHEN** coordinación guarda `{Aprobado}` en `aprobacion_etiquetas` de un cierre de unidad
- **THEN** la base lo acepta y la columna conserva la lista

#### Scenario: Actividad nueva
- **WHEN** se inserta una actividad solo con las columnas de origen
- **THEN** `aprobacion_etiquetas` queda nula

### Requirement: Hechos de alumnos y resultados
La base SHALL tener `alumno` (único por `campus_id` y `moodle_user_id`), `inscripcion` (única por `alumno_id` y `comision_id`, con `estado` `activa` o `baja`, `motivo_baja`, `baja_en`, `primera_vez_visto` y `ultima_vez_visto`), `resultado` (único por `inscripcion_id` y `actividad_id`, con `comision_id` repetido para filtrar sin uniones y `vigente_desde`) y `resultado_historial` con el estado anterior, `vigente_desde`, `vigente_hasta` y el snapshot que lo reemplazó.

#### Scenario: Resultado único
- **WHEN** se insertan dos resultados para la misma inscripción y actividad
- **THEN** la base rechaza el segundo

#### Scenario: Valores de entrega
- **WHEN** se inserta un resultado con `entrega` `perdida`
- **THEN** la base lo rechaza por restricción de dominio; los valores válidos son `entregada`, `borrador`, `sin_entrega` y `no_aplica`

### Requirement: Serie temporal y registro de cargas
La base SHALL tener `estado_alumno` (una fila por `snapshot_id` e `inscripcion_id`, con accesos, `entregadas`, `vencidas_sin_entregar`, `dias_sin_abrir` y `activo_en_moodle`) y `snapshot` (con `dictado_id`, `comision_id`, `fecha_corte`, `modo`, `subido_por`, `subido_en`, `version_contrato`, `herramienta`, `hash`, `resumen`, `errores` y `estado` `aplicado` o `rechazado`), con unicidad parcial de `(comision_id, hash)` solo para los snapshots `aplicado`.

#### Scenario: Reintento de un snapshot aplicado
- **WHEN** se inserta un segundo snapshot `aplicado` con el mismo `comision_id` y `hash`
- **THEN** la base lo rechaza

#### Scenario: Snapshot rechazado repetido
- **WHEN** se insertan dos snapshots `rechazado` con el mismo `comision_id` y `hash`
- **THEN** la base los acepta, porque solo se conserva la unicidad de los aplicados

### Requirement: Estado de acceso y clasificación en la serie
`estado_alumno` SHALL tener `acceso_materia` y `acceso_campus` (`registrado`, `nunca` o `sin_dato`, con `sin_dato` por defecto) junto a los últimos accesos, y las columnas nulas `clasificacion` (`activo`, `en_riesgo`, `inactivo` o `baja`) y `motivos` (`text[]`) que completa el cálculo de indicadores (change 7).

#### Scenario: Clasificación aún no calculada
- **WHEN** la ingesta inserta una fila de `estado_alumno`
- **THEN** `clasificacion` y `motivos` quedan nulos hasta que corra el cálculo

#### Scenario: Clasificación fuera de dominio
- **WHEN** se escribe `clasificacion` con el valor `perdido`
- **THEN** la base lo rechaza por restricción de dominio

### Requirement: Indicadores y gestión
La base SHALL tener la tabla `indicador_comision` (única por `comision_id` y `fecha`, con `matriculados`, `activos`, `en_riesgo`, `inactivos`, `bajas`, `tasa_desercion`, `entregas_al_dia`, `correccion_pendiente`, `espera_max_dias`, `frescura_horas`, `snapshot_id` y `calculado_en`), `alerta`, `bitacora` y `vista_guardada`.

#### Scenario: Alerta con estado válido
- **WHEN** se inserta una alerta con `estado` `pendiente`
- **THEN** la base la rechaza; los estados válidos son `abierta`, `en_revision`, `resuelta` y `descartada`

#### Scenario: Una sola alerta abierta por clave
- **WHEN** se inserta una segunda alerta con la misma `clave` y estado `abierta` o `en_revision`
- **THEN** la base la rechaza

### Requirement: Bitácora con entradas automáticas
`bitacora` SHALL tener la columna `automatica` (booleana, no nula, falsa por defecto) que distingue las entradas generadas por el tablero de las notas y decisiones humanas.

#### Scenario: Nota humana
- **WHEN** coordinación inserta una nota sin indicar `automatica`
- **THEN** la fila queda con `automatica` falsa

#### Scenario: Entrada del tablero
- **WHEN** el tablero inserta una entrada con `automatica` verdadera
- **THEN** la base la acepta y puede filtrarse por esa columna

### Requirement: Integridad referencial sin borrado en cascada de hechos
Las claves foráneas de los hechos hacia el catálogo SHALL ser `ON DELETE RESTRICT`, y las tablas del catálogo no SHALL borrarse por las vías del tablero: se desactivan con `estado`.

#### Scenario: Borrar una comisión con alumnos
- **WHEN** se intenta borrar una comisión que tiene inscripciones
- **THEN** la base lo rechaza por clave foránea

### Requirement: Índices para el volumen esperado
La base SHALL tener índices por `comision_id` en `inscripcion`, `resultado`, `resultado_historial`, `estado_alumno` e `indicador_comision`; por `(actividad_id)` en `resultado`; por `(inscripcion_id, fecha_corte DESC)` en `estado_alumno`; por `(comision_id, fecha_corte DESC)` en `snapshot`; y por `user_id` en `alcance`.

#### Scenario: Consulta del padrón de una comisión
- **WHEN** se consulta el plan de ejecución de los resultados de una comisión con 90 000 resultados totales en la tabla
- **THEN** el plan usa el índice por `comision_id` y no un recorrido secuencial

### Requirement: Migraciones reproducibles
Las migraciones SHALL ser archivos `AAAAMMDDHHMMSS_nombre.sql` que se aplican en orden sobre una base vacía sin intervención manual, sin extensiones fuera de las incluidas por defecto en PostgreSQL y en PGlite, y sin referencias a datos de ejemplo.

#### Scenario: Aplicación desde cero
- **WHEN** se aplican todas las migraciones en orden sobre una base vacía con el esquema `auth` presente
- **THEN** todas terminan sin error y las tablas del modelo existen

#### Scenario: Orden determinista
- **WHEN** se ordenan por nombre los archivos de `supabase/migrations/`
- **THEN** el orden coincide con el de dependencias del modelo (utilidades, catálogo, acceso, hechos, indicadores y gestión, funciones, políticas)
