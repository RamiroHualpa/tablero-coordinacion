# Spec Delta

## Purpose

Define cómo un snapshot se convierte en hechos duraderos: quién cursa, cómo estuvo cada entrega, qué cambió entre cargas y cómo evoluciona cada alumno en el tiempo, sin perder historia ni inventar condiciones.

## ADDED Requirements

### Requirement: Alumnos
La función SHALL crear el alumno si no existe un registro para el campus y `moodle_user_id`, y SHALL actualizar `apellido` y `nombres` si cambiaron.

#### Scenario: Alumno ya conocido en otra materia
- **WHEN** un `moodle_user_id` que cursa PROG2 aparece en un snapshot de PROG3 del mismo campus
- **THEN** no se crea un segundo alumno y se agrega una inscripción nueva

#### Scenario: Cambio de nombre
- **WHEN** Moodle informa un apellido corregido
- **THEN** el alumno queda con el apellido nuevo

### Requirement: Inscripciones activas
Para cada alumno del snapshot con `activo_en_moodle` verdadero, la función SHALL dejar la inscripción en estado `activa`, fijar `ultima_vez_visto` en la `fecha_corte`, fijar `primera_vez_visto` si es nueva y limpiar `baja_en` y `motivo_baja` si estaba de baja.

#### Scenario: Alumno nuevo
- **WHEN** un alumno aparece por primera vez en una comisión
- **THEN** se crea la inscripción `activa` con `primera_vez_visto` igual a la `fecha_corte`

#### Scenario: Reincorporación
- **WHEN** un alumno dado de baja por ausencia vuelve a figurar activo
- **THEN** su inscripción pasa a `activa`, sin `baja_en` ni `motivo_baja`, y se conserva el historial anterior

### Requirement: Bajas
La función SHALL dar de baja con motivo `suspendido_en_moodle` a los alumnos del snapshot con `activo_en_moodle` falso y con motivo `ausente_del_snapshot` a los alumnos con inscripción activa en la comisión que no figuran en el snapshot, fijando `baja_en` en la `fecha_corte` solo la primera vez, sin borrar ninguna fila.

#### Scenario: Alumno ausente
- **WHEN** un alumno con inscripción activa no figura en el nuevo snapshot de su comisión
- **THEN** su inscripción queda en `baja` con motivo `ausente_del_snapshot`, y sus resultados y su serie anteriores siguen en la base

#### Scenario: Baja ya registrada
- **WHEN** un alumno ya dado de baja sigue ausente en el siguiente corte
- **THEN** `baja_en` conserva la fecha original

#### Scenario: Alumno suspendido
- **WHEN** el snapshot trae un alumno con `activo_en_moodle` falso
- **THEN** su inscripción queda en `baja` con motivo `suspendido_en_moodle` y se registra su fila de `estado_alumno`

### Requirement: Resultado vigente
La función SHALL crear el `resultado` de cada par inscripción-actividad informado que no exista, fijando `vigente_desde` en la `fecha_corte` y `snapshot_id`, y SHALL actualizar solo los resultados cuyos valores (`entrega`, `entregada_en`, `correccion`, `nota`, `nota_texto`, `calificada_en`) difieran de los guardados.

#### Scenario: Corte sin cambios
- **WHEN** se ingesta un corte posterior donde ningún resultado cambió
- **THEN** no se actualiza ninguna fila de `resultado` y el resumen informa los resultados como `sin_cambios`

#### Scenario: Una nota nueva
- **WHEN** un resultado pasa de `pendiente` sin nota a `corregida` con nota 85
- **THEN** el resultado vigente tiene la nota 85, `vigente_desde` igual a la nueva `fecha_corte` y el resumen cuenta un resultado cambiado

#### Scenario: Resultado no informado
- **WHEN** el snapshot no trae un resultado para un par ya existente
- **THEN** el resultado guardado no se modifica y se informa un aviso `MATRIZ_INCOMPLETA`

### Requirement: Historial de cambios
Cuando un resultado cambia, la función SHALL insertar en `resultado_historial` una fila con los valores anteriores, su `vigente_desde`, `vigente_hasta` igual a la nueva `fecha_corte` y el snapshot que lo reemplazó; y SHALL NOT insertar historial al crear un resultado ni cuando no cambia.

#### Scenario: Línea de tiempo
- **WHEN** una entrega pasa de `sin_entrega` a `entregada` y luego a `corregida` en dos cortes consecutivos
- **THEN** hay dos filas de historial (los estados `sin_entrega` y `entregada` anteriores) y el resultado vigente es `corregida`

#### Scenario: Primera carga
- **WHEN** se ingesta el primer snapshot de una comisión
- **THEN** `resultado_historial` queda vacío

### Requirement: Serie por snapshot
La función SHALL insertar una fila de `estado_alumno` por cada alumno del snapshot con `acceso_materia`, `ultimo_acceso_materia`, `acceso_campus`, `ultimo_acceso_campus`, `activo_en_moodle`, `entregadas` (resultados `entregada` de actividades incluidas), `vencidas_sin_entregar` (incluidas con `vence` anterior a la `fecha_corte` y `entrega` `sin_entrega` o `borrador`) y `dias_sin_abrir` (días enteros entre el último acceso a la materia y la `fecha_corte`; nulo si el acceso no es `registrado`).

#### Scenario: Alumno que nunca abrió la materia
- **WHEN** `acceso_materia` es `nunca`
- **THEN** la fila guarda `acceso_materia = nunca`, `ultimo_acceso_materia` nulo y `dias_sin_abrir` nulo

#### Scenario: Acceso sin dato
- **WHEN** `acceso_materia` es `sin_dato`
- **THEN** la fila guarda `sin_dato` (no `nunca`), con `ultimo_acceso_materia` y `dias_sin_abrir` nulos

#### Scenario: Acceso registrado
- **WHEN** `acceso_campus` es `registrado` con una fecha
- **THEN** la fila guarda `registrado` y esa fecha en `ultimo_acceso_campus`

#### Scenario: Actividades sin clasificar
- **WHEN** ninguna actividad del dictado está incluida
- **THEN** `entregadas` y `vencidas_sin_entregar` valen cero para todos y los resultados igualmente se guardan

#### Scenario: Serie de cuatro cortes
- **WHEN** se ingestan cuatro cortes semanales de la misma comisión
- **THEN** hay cuatro filas de `estado_alumno` por alumno, una por snapshot

### Requirement: Todo o nada
La escritura de todas las comisiones de un documento SHALL ocurrir en una sola transacción: si cualquier paso falla, no queda ninguna fila de catálogo, hechos ni serie de esa carga.

#### Scenario: Falla a mitad de la escritura
- **WHEN** ocurre un error durante la escritura de la segunda comisión de un documento
- **THEN** la primera comisión tampoco queda escrita y la respuesta es `ERROR_INTERNO`

### Requirement: Sin condiciones derivadas
La función SHALL NOT escribir condiciones académicas (habilitado, regular, promocionado) ni estados de riesgo o deserción; esos cálculos pertenecen al motor de reglas y al change 7.

#### Scenario: Inspección de columnas
- **WHEN** se examinan las tablas que escribe la función
- **THEN** ninguna columna escrita representa una condición derivada
