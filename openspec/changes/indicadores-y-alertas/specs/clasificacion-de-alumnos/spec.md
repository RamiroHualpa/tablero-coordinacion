## ADDED Requirements

### Requirement: Universo y momento del cálculo
La clasificación SHALL calcularse sobre las inscripciones `activa` de la comisión, tomando como momento de referencia `T` la `fecha_corte` del snapshot aplicado más reciente de esa comisión (no la hora del servidor). Una comisión sin snapshot aplicado MUST NOT tener clasificación. Todos los plazos se miden en días enteros contra `T`.

#### Scenario: Cargas fuera de orden
- **WHEN** se aplica hoy un snapshot con `fecha_corte` anterior al último ya aplicado
- **THEN** la clasificación sigue calculada sobre el snapshot de `fecha_corte` más reciente

### Requirement: Días sin abrir la materia
Con `acceso_materia = registrado`, los días sin abrir la materia SHALL ser la parte entera de `T - ultimo_acceso_materia` en días. Con `nunca`, SHALL ser `T - periodo.inicio` (0 si `T` es anterior al inicio) y el alumno queda marcado `nunca_abrio`. Con `sin_dato`, SHALL ser nulo. Los días sin entrar al campus siguen la misma regla con `acceso_campus` y son nulos con `nunca` o `sin_dato`.

#### Scenario: Abrió hace diez días
- **WHEN** `T` es el 20 de noviembre y `ultimo_acceso_materia` es el 10 de noviembre
- **THEN** los días sin abrir son 10

#### Scenario: Nunca abrió
- **WHEN** `acceso_materia` es `nunca` y el periodo empezó 30 días antes de `T`
- **THEN** los días sin abrir son 30 y el alumno es `nunca_abrio`

#### Scenario: Sin dato de acceso
- **WHEN** `acceso_materia` es `sin_dato`
- **THEN** los días sin abrir son nulos y el alumno no es `nunca_abrio`

### Requirement: Actividades vencidas y racha
Una actividad vencida SHALL ser `incluida`, `visible`, de un tipo de `tipos_cadencia`, con `vence` no nulo y menor o igual a `T`. Sin fecha de entrega MUST NOT contar como vencida (no se distingue «no entregó» de «todavía no vencía»). No entregada es no tener resultado o `entrega` distinta de `entregada` (el borrador no cuenta). La racha son las vencidas sin entregar contadas desde la más reciente hacia atrás hasta la primera entregada.

#### Scenario: Aula sin fechas
- **WHEN** ninguna actividad de cadencia tiene `vence`
- **THEN** la racha de todos los alumnos es 0

#### Scenario: Racha cortada por una entrega
- **WHEN** las vencidas, de la más antigua a la más reciente, están entregada, no entregada, entregada, no entregada, no entregada
- **THEN** la racha es 2

#### Scenario: Borrador
- **WHEN** la última vencida está en `borrador`
- **THEN** cuenta como no entregada

### Requirement: Alumno activo
Un alumno SHALL ser activo si no es inactivo y se cumple alguna de estas condiciones: abrió la materia (`acceso_materia = registrado`) y sus días sin abrir son menores o iguales a `dias_activo`; o tiene alguna actividad incluida con `entrega = entregada` y `entregada_en` dentro de los últimos `dias_activo` días respecto de `T`.

#### Scenario: Entregó sin abrir recientemente
- **WHEN** el alumno abrió la materia hace 30 días pero entregó una actividad hace 5 días y no es inactivo
- **THEN** es activo

#### Scenario: Abrió hace 14 días justos
- **WHEN** los días sin abrir son exactamente 14 y `dias_activo` es 14
- **THEN** es activo

### Requirement: Alumno en riesgo
Un alumno no inactivo SHALL estar en riesgo si se cumple alguna de estas condiciones: su racha es mayor o igual a `riesgo_racha`; sus días sin entrar al campus son menores o iguales a `campus_reciente_dias` y sus días sin abrir la materia superan `riesgo_dias_aula`; o sus días sin abrir superan `riesgo_dias_pendiente` y tiene al menos una vencida sin entregar. Cada alumno en riesgo MUST guardar los códigos de sus motivos.

#### Scenario: Elige no entrar a la materia
- **WHEN** entró al campus hace 2 días y abrió la materia por última vez hace 9 días
- **THEN** está en riesgo con el motivo `campus_sin_materia`

#### Scenario: Racha de dos
- **WHEN** las dos últimas actividades vencidas no fueron entregadas
- **THEN** está en riesgo con el motivo `racha`

#### Scenario: Al día
- **WHEN** abrió la materia hace 3 días y entregó todo lo vencido
- **THEN** no está en riesgo

### Requirement: Alumno inactivo
Un alumno SHALL ser inactivo si sus días sin abrir superan `inactivo_dias` y no entregó ninguna de las últimas `inactivo_ultimas` actividades vencidas (si no hay vencidas, no tiene ninguna entrega en los últimos `inactivo_dias` días); o si es `nunca_abrio` y `T` supera `periodo.inicio` en más de `inactivo_nunca_abrio_dias` días. Con menos vencidas que `inactivo_ultimas` se consideran las que existan.

#### Scenario: Más de 21 días sin abrir y sin entregar lo último
- **WHEN** hace 25 días que no abre la materia y no entregó las dos últimas vencidas
- **THEN** es inactivo

#### Scenario: Más de 21 días sin abrir pero entregó la última
- **WHEN** hace 25 días que no abre la materia y entregó la última vencida
- **THEN** no es inactivo

#### Scenario: Nunca abrió pasadas tres semanas
- **WHEN** nunca abrió la materia y `T` está 25 días después del inicio del periodo
- **THEN** es inactivo

### Requirement: Alumno sin dato de acceso
Un alumno con `acceso_materia = sin_dato` MUST NOT ser clasificado activo ni inactivo ni `nunca_abrio`, sin importar sus entregas, y SHALL quedar con el motivo `sin_dato_acceso`; solo puede estar en riesgo por racha de vencidas sin entregar. Queda aparte: cuenta como matriculado y en el recuento de `sin_dato`.

#### Scenario: Entregó pero no se sabe si abrió
- **WHEN** `acceso_materia` es `sin_dato` y el alumno entregó hace 3 días
- **THEN** no figura activo ni inactivo y lleva el motivo `sin_dato_acceso`

#### Scenario: Sin dato con racha
- **WHEN** `acceso_materia` es `sin_dato` y las dos últimas vencidas no se entregaron
- **THEN** figura en riesgo con los motivos `racha` y `sin_dato_acceso`

### Requirement: Inactivo excluye a los otros estados
Un alumno inactivo MUST NOT ser contado como activo ni en riesgo. Activo y en riesgo pueden coexistir (un alumno al día puede estar en riesgo por no entrar a la materia). Un alumno que no cumple ninguna de las tres condiciones queda sin clasificar y solo cuenta como matriculado.

#### Scenario: Inactivo que entregó algo reciente
- **WHEN** un alumno cumple la condición de inactivo y además tiene una entrega de hace 3 días
- **THEN** figura inactivo y no figura como activo

### Requirement: Persistencia de la clasificación
La clasificación del último snapshot SHALL guardarse en las filas de `estado_alumno` de ese snapshot: `clasificacion`, `motivos` (códigos `racha`, `campus_sin_materia`, `mucho_sin_abrir_con_pendiente`, `sin_abrir_inactivo`, `nunca_abrio`, `sin_dato_acceso`) y las banderas `es_activo`, `es_en_riesgo`, `es_inactivo`, `nunca_abrio` y `racha_sin_entregar`. MUST NOT ser un número comparable entre personas ni ordenar alumnos.

#### Scenario: Serie por alumno
- **WHEN** se aplican cuatro snapshots semanales de la misma comisión
- **THEN** `estado_alumno` conserva la clasificación de cada semana para cada inscripción

### Requirement: Clasificación única guardada
Este change SHALL ser el único que calcula la clasificación y SHALL guardarla en `estado_alumno.clasificacion` con un valor por alumno: `baja` si la inscripción está en baja, si no `inactivo`, si no `en_riesgo`, si no `activo`, y nulo si no cumple ninguna condición o está sin dato. Los consumidores (tablero) MUST leerla y NOT recalcularla.

#### Scenario: Activo y en riesgo a la vez
- **WHEN** un alumno cumple la condición de activo y la de riesgo
- **THEN** `clasificacion` es `en_riesgo`, y `es_activo` y `es_en_riesgo` quedan ambas verdaderas

#### Scenario: Inscripción en baja
- **WHEN** la inscripción de un alumno está en `baja` en el último snapshot
- **THEN** su fila de `estado_alumno` tiene `clasificacion = baja`

#### Scenario: Sin clasificar
- **WHEN** un alumno no cumple ninguna de las tres condiciones y tiene dato de acceso
- **THEN** `clasificacion` es nulo

### Requirement: Sin cambios en los hechos
El cálculo MUST NOT modificar `resultado`, `inscripcion`, `snapshot` ni `resultado_historial`; solo escribe las columnas de clasificación de `estado_alumno`, `indicador_comision` y `alerta`.

#### Scenario: Recalcular dos veces
- **WHEN** se recalcula una comisión dos veces seguidas
- **THEN** `resultado` e `inscripcion` quedan idénticos
