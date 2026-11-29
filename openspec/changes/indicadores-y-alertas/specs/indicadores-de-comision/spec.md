## ADDED Requirements

### Requirement: Invocación al terminar la ingesta
`recalcular_indicadores(p_comision uuid, p_ahora timestamptz default now())` SHALL ser invocada por `ingestar_snapshot` como último paso de cada carga aplicada y recalcular la clasificación, la fila de `indicador_comision`, los agregados del dictado y de la carrera, y las alertas. Solo `service_role` y los dueños de las funciones definidoras MUST poder ejecutarla; `anon` y `authenticated` MUST NOT. `p_ahora` existe para que las pruebas fijen el reloj.

#### Scenario: Usuario autenticado intenta llamarla
- **WHEN** un usuario con rol `authenticated` ejecuta `recalcular_indicadores`
- **THEN** la base rechaza la llamada por permisos

#### Scenario: Carga aplicada
- **WHEN** `ingestar_snapshot` aplica un snapshot nuevo
- **THEN** existe una fila de `indicador_comision` con la fecha de ese corte al terminar la misma transacción

### Requirement: Una fila por comisión y fecha
`indicador_comision` SHALL tener una fila por `(comision_id, fecha)`, con `fecha` igual al día de `T` en hora de Buenos Aires (UTC−3), y MUST actualizarse con `ON CONFLICT` cuando llega un snapshot más reciente del mismo día. La fila SHALL incluir, además de las columnas del modelo, `fecha_corte`, `base_inicial`, `desertores`, `base_tardia`, `entregas_esperadas` y `entregas_hechas`.

#### Scenario: Dos cargas el mismo día
- **WHEN** llegan dos snapshots de la misma comisión con `fecha_corte` el mismo día
- **THEN** hay una sola fila para esa fecha, con los valores del más reciente

### Requirement: Matriculados, activos, en riesgo, inactivos y bajas
`matriculados` SHALL ser la cantidad de inscripciones `activa`; `activos`, `en_riesgo` e `inactivos` los recuentos de la clasificación; `bajas` la cantidad de inscripciones en estado `baja` de la comisión.

#### Scenario: Comisión de 20 con una baja
- **WHEN** hay 19 inscripciones activas y 1 baja
- **THEN** `matriculados` es 19 y `bajas` es 1

### Requirement: Alumnos sin dato de acceso
`indicador_comision` SHALL tener la columna `sin_dato_acceso` con la cantidad de matriculados con `acceso_materia = sin_dato`, que cuentan como matriculados y MUST NOT sumarse a `activos` ni a `inactivos`.

#### Scenario: Padrón sin accesos para tres alumnos
- **WHEN** 3 de 20 matriculados tienen `acceso_materia` `sin_dato`
- **THEN** `sin_dato_acceso` es 3 y esos alumnos no figuran en `activos` ni en `inactivos`

### Requirement: Tasa de deserción
`base_inicial` SHALL contar las inscripciones con `primera_vez_visto` menor o igual a `B`, el mayor entre `periodo.inicio` más `ventana_matricula_inicial_dias` y la `fecha_corte` del primer snapshot aplicado; `base_tardia` es verdadero si ese primer snapshot es posterior a esa ventana. `desertores` son las de la base en estado `baja` o activas e inactivas y `tasa_desercion` es `desertores / base_inicial` (nulo si la base es 0).

#### Scenario: Dos de veinte
- **WHEN** la base es 20, hay 1 baja y 1 inactivo de la base
- **THEN** `desertores` es 2 y `tasa_desercion` es 0,10

#### Scenario: Sistema adoptado a mitad del periodo
- **WHEN** el primer snapshot de la comisión se aplica 70 días después del inicio
- **THEN** la base son los inscriptos vistos en ese primer snapshot y `base_tardia` es verdadero

#### Scenario: Alumno que ingresa tarde
- **WHEN** una inscripción tiene `primera_vez_visto` posterior a `B` y está inactiva
- **THEN** no cuenta en `desertores` ni en la base

### Requirement: Entregas al día
`entregas_esperadas` SHALL ser `matriculados` por la cantidad de actividades vencidas (definición de la clasificación) y `entregas_hechas` las entregas con `entrega = entregada` entre ellas. `entregas_al_dia` es `entregas_hechas / entregas_esperadas` entre 0 y 1, o nulo si no hay vencidas.

#### Scenario: Sin actividades con fecha
- **WHEN** no hay actividades vencidas
- **THEN** `entregas_al_dia` es nulo y no se abre ninguna alerta que dependa de él

#### Scenario: Tres cuartos al día
- **WHEN** hay 20 matriculados, 2 vencidas y 30 entregas
- **THEN** `entregas_al_dia` es 0,75

### Requirement: Corrección pendiente y espera máxima
`correccion_pendiente` SHALL contar los resultados de actividades `incluida` con `entrega = entregada` y `correccion = pendiente`. `espera_max_dias` SHALL ser el máximo de `T - entregada_en` entre ellos, en días con un decimal, ignorando los que no tienen `entregada_en`, y nulo si no hay pendientes.

#### Scenario: Entrega esperando once días
- **WHEN** la entrega pendiente más antigua se entregó 11 días antes de `T`
- **THEN** `espera_max_dias` es 11,0

### Requirement: Frescura
`frescura_horas` SHALL ser `p_ahora - T` en horas, recalculada en cada ejecución. Como el reloj avanza sin cargas, la base MUST ofrecer `evaluar_frescura(p_ahora)` que actualiza `frescura_horas` de la última fila de cada comisión activa y las alertas de frescura, y que la ingesta ejecuta para todas las comisiones activas en cada carga.

#### Scenario: Comisión que no carga hace ocho días
- **WHEN** se ejecuta `evaluar_frescura` con `p_ahora` ocho días después de `T`
- **THEN** `frescura_horas` es 192

### Requirement: Agregados por dictado y carrera
`indicador_dictado` e `indicador_carrera` (una fila por ámbito y fecha) SHALL tomar de cada comisión activa su última fila de `indicador_comision` con `fecha` menor o igual a la del cálculo y sumar sus recuentos. Las tasas MUST calcularse sobre las sumas, nunca promediando tasas. Registran `comisiones_con_datos`, `comisiones_totales`, el máximo de `espera_max_dias` y la mayor `frescura_horas`. La carrera agrega solo dictados activos.

#### Scenario: Tasa ponderada
- **WHEN** una comisión tiene base 10 y 1 desertor y otra base 30 y 6 desertores
- **THEN** la tasa del dictado es 7 / 40 = 0,175 y no el promedio 0,15

#### Scenario: Comisión sin datos
- **WHEN** una de las 4 comisiones del dictado nunca cargó
- **THEN** `comisiones_con_datos` es 3 y `comisiones_totales` es 4

### Requirement: Idempotencia y concurrencia
Recalcular con los mismos datos y el mismo `p_ahora` SHALL producir las mismas filas y valores. Cada cálculo MUST tomar un bloqueo `FOR UPDATE` sobre la fila de la comisión para que dos cargas simultáneas de la misma comisión se ejecuten una detrás de otra.

#### Scenario: Doble ejecución
- **WHEN** se ejecuta dos veces `recalcular_indicadores` con el mismo `p_ahora`
- **THEN** las filas de `indicador_comision`, `indicador_dictado` y `alerta` son idénticas

### Requirement: Acceso de lectura por alcance
Las tablas de indicadores SHALL tener RLS y solo lectura para usuarios. `indicador_comision` se lee con alcance de comisión (`comisiones_alcanzadas`); `indicador_dictado` con alcance de dictado o carrera (`dictados_alcanzados`); `indicador_carrera` con alcance de carrera (`carreras_alcanzadas`). Un tutor MUST NOT leer agregados de dictado ni de carrera. Nadie puede escribir en ellas por la API.

#### Scenario: Tutor
- **WHEN** un tutor con alcance sobre una comisión consulta `indicador_dictado`
- **THEN** obtiene cero filas

#### Scenario: Coordinación de materia
- **WHEN** coordinación de materia consulta `indicador_carrera`
- **THEN** obtiene cero filas

### Requirement: Rendimiento
Recalcular una comisión de 40 alumnos y 40 actividades MUST completarse en menos de 1 segundo en PGlite, con consultas por conjuntos y sin bucles por alumno.

#### Scenario: Comisión de prueba
- **WHEN** la prueba de rendimiento recalcula una comisión sintética de 40 por 40
- **THEN** termina en menos de 1 segundo
