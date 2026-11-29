## ADDED Requirements

### Requirement: Tipos de alerta y niveles
El sistema SHALL generar alertas de los tipos `desercion`, `sin_datos_frescos`, `correccion_demorada`, `entrega_baja` y `saturacion`, con nivel `aviso` o `critica` según los umbrales efectivos del dictado. La `clave` de cada alerta SHALL ser `tipo:ambito:id` (y `:actividad_id` en `entrega_baja`), única entre las alertas vivas.

#### Scenario: Clave de deserción de una comisión
- **WHEN** se abre una alerta de deserción para la comisión `c`
- **THEN** su `clave` es `desercion:comision:<c>`

### Requirement: Alerta de deserción
La alerta `desercion` SHALL abrirse por comisión, por dictado y por carrera cuando `desertores >= desercion_aviso * base_inicial` (nivel `aviso`, 10 % por defecto) y subir a `critica` cuando `desertores >= desercion_critica * base_inicial` (15 % por defecto). La comparación MUST hacerse con aritmética exacta (numérica) y es inclusiva. `valor` es la tasa y `umbral` el umbral cruzado. Sin base (0) no hay alerta.

#### Scenario: Exactamente en el umbral de aviso
- **WHEN** la base es 20 y los desertores son 2
- **THEN** se abre una alerta `aviso` con valor 0,10 y umbral 0,10

#### Scenario: Exactamente en el umbral crítico
- **WHEN** la base es 20 y los desertores son 3
- **THEN** la alerta es `critica` con valor 0,15

#### Scenario: Debajo del umbral
- **WHEN** la base es 20 y hay 1 desertor
- **THEN** no hay alerta de deserción

### Requirement: Alerta de datos sin frescura
La alerta `sin_datos_frescos` SHALL abrirse por comisión activa cuando `frescura_horas` supera `frescura_aviso_dias` días (`aviso`) o `frescura_critica_dias` (`critica`). Una comisión activa que nunca cargó SHALL abrir la alerta con valor nulo y detalle `{"nunca": true}` una vez transcurridos `frescura_aviso_dias` días desde `periodo.inicio`.

#### Scenario: Ocho días sin cargar
- **WHEN** la última carga de una comisión es de hace 8 días
- **THEN** se abre una alerta `aviso`

#### Scenario: Quince días sin cargar
- **WHEN** pasan 15 días
- **THEN** la alerta pasa a `critica`

#### Scenario: Comisión que nunca cargó
- **WHEN** el periodo empezó hace 10 días y la comisión no tiene snapshots
- **THEN** se abre una alerta `aviso` con detalle `{"nunca": true}`

### Requirement: Alerta de corrección demorada
La alerta `correccion_demorada` SHALL abrirse por comisión cuando `espera_max_dias` supera `correccion_aviso_dias` (`aviso`) o `correccion_critica_dias` (`critica`), con `valor` igual a `espera_max_dias`.

#### Scenario: Once días de espera
- **WHEN** `espera_max_dias` es 11
- **THEN** se abre una alerta `aviso`

### Requirement: Alerta de entrega baja
La alerta `entrega_baja` SHALL abrirse por comisión y actividad cuando la actividad es una tarea (`assign`) `incluida`, `visible`, con `vence` posterior a `T` y a no más de `entrega_baja_dias_previos` días, y la proporción de matriculados con `entrega = entregada` es menor que `entrega_baja_pct` (`aviso`) o que `entrega_baja_critica_pct` (`critica`). Pasado el vencimiento la condición deja de cumplirse.

#### Scenario: Faltan dos días y entregó el 40 %
- **WHEN** una tarea vence en dos días y 8 de 20 matriculados la entregaron
- **THEN** se abre una alerta `aviso` con valor 0,40

#### Scenario: Actividad que vence en diez días
- **WHEN** una tarea vence dentro de diez días con el 0 % entregado
- **THEN** no se abre alerta

### Requirement: Alerta de saturación
La alerta `saturacion` SHALL abrirse (nivel `aviso`) por comisión cuando hay al menos `saturacion_min_alumnos` matriculados y `en_riesgo / matriculados >= saturacion_pct`. Señala una probable actividad sin fecha de entrega o un dato roto, no un problema de los alumnos.

#### Scenario: Casi todos en riesgo
- **WHEN** 19 de 20 matriculados están en riesgo
- **THEN** se abre la alerta de saturación

#### Scenario: Comisión chica
- **WHEN** 4 de 4 matriculados están en riesgo
- **THEN** no se abre (menos de `saturacion_min_alumnos`)

### Requirement: Apertura sin duplicados
Cada evaluación SHALL abrir una alerta nueva con estado `abierta` solo cuando no exista una viva con la misma `clave` (estado `abierta`, `en_revision` o `descartada` con condición vigente). Si existe, SHALL actualizar `nivel`, `valor`, `umbral`, `detalle` y `evaluada_en` sin tocar el estado, el responsable ni las notas. La unicidad parcial de `clave` en `alerta` debe seguir cumpliéndose.

#### Scenario: Reevaluación con la condición vigente
- **WHEN** llega otra carga y la deserción sigue sobre el umbral
- **THEN** no se crea otra alerta y `valor` y `evaluada_en` se actualizan

### Requirement: Cierre automático
Cuando una condición deja de cumplirse, la alerta `abierta` sin responsable ni notas SHALL pasar a `resuelta` con `cerrada_en` igual al reloj de la evaluación y `cerrada_automaticamente` verdadero. Una alerta `en_revision`, o `abierta` con responsable o notas, MUST permanecer como está y solo marcar `condicion_vigente` en falso para que la interfaz muestre «la condición ya no se cumple».

#### Scenario: Se normaliza una alerta sin gestionar
- **WHEN** la deserción baja del umbral y la alerta está `abierta` sin responsable
- **THEN** pasa a `resuelta` y queda cerrada automáticamente

#### Scenario: Se normaliza una alerta en revisión
- **WHEN** la deserción baja del umbral y la alerta está `en_revision` con responsable
- **THEN** conserva su estado, responsable y notas y `condicion_vigente` pasa a falso

### Requirement: El estado de gestión no se pisa
Las funciones de cálculo MUST NOT modificar `responsable_id` ni `notas`, ni cambiar `estado` salvo `abierta` a `resuelta` (cierre automático) y `descartada` a `abierta` (escalamiento). Una alerta `descartada` con condición vigente no se reabre mientras la condición se mantenga con el mismo nivel.

#### Scenario: Alerta descartada
- **WHEN** coordinación descarta una alerta y la condición sigue cumpliéndose en la carga siguiente
- **THEN** permanece `descartada` y no se abre otra

### Requirement: Escalamiento y recurrencia
Si el nivel de una alerta `descartada` sube de `aviso` a `critica`, SHALL pasar a `abierta`. Si la condición se normaliza y vuelve a cumplirse, SHALL abrirse una alerta nueva cuando la anterior está `resuelta` o es `descartada` con `condicion_vigente` falso. Bajar de `critica` a `aviso` solo actualiza el nivel.

#### Scenario: Descartada que se agrava
- **WHEN** una alerta de aviso descartada pasa a ser crítica
- **THEN** vuelve a `abierta` con nivel `critica`

#### Scenario: Reaparece tras resolverse
- **WHEN** una alerta `resuelta` y la condición vuelve a cumplirse
- **THEN** se abre una alerta nueva con otro `id` y la misma `clave`

### Requirement: Cierre por baja del ámbito
Cuando una comisión o dictado pasa a estado cerrado, las alertas vivas de ese ámbito SHALL evaluarse como condición no cumplida con las mismas reglas de cierre automático.

#### Scenario: Comisión cerrada
- **WHEN** una comisión pasa a `cerrada` y tiene una alerta `abierta` sin responsable
- **THEN** la próxima evaluación la deja `resuelta`

### Requirement: Alertas sin datos personales
Las alertas MUST NOT contener nombres, identificadores de Moodle ni textos de personas. `detalle` SHALL tener solo recuentos, claves de actividad y banderas.

#### Scenario: Detalle de una alerta de deserción
- **WHEN** se abre una alerta de deserción
- **THEN** su `detalle` contiene únicamente `base`, `desertores`, `bajas`, `inactivos` y `base_tardia`

### Requirement: Gestión atómica de una alerta
La base SHALL ofrecer `gestionar_alerta(p_alerta uuid, p_cambios jsonb, p_nota text default null)` para usuarios autenticados con la capacidad `gestion_escribir` y alcance sobre el ámbito de la alerta, que aplica en una sola transacción los cambios de `estado`, `responsable_id` y `notas` presentes en `p_cambios`, valida la transición y registra la bitácora; SHALL responder con un objeto `{ok, alerta}` o `{ok: false, codigo}` sin lanzar excepciones de dominio.

#### Scenario: Asignar y pasar a revisión
- **WHEN** coordinación envía `{"estado": "en_revision", "responsable_id": "<perfil>"}` sobre una alerta `abierta` de su alcance
- **THEN** la alerta queda `en_revision` con ese responsable y hay una entrada de `bitacora` con `automatica` verdadera y `alerta_id` de la alerta

#### Scenario: Alerta de otro alcance
- **WHEN** un usuario sin alcance sobre el ámbito de la alerta llama a la función
- **THEN** responde `ok` falso con código `ALERTA_NO_ENCONTRADA` y no cambia nada

#### Scenario: Sin capacidad
- **WHEN** un tutor o un usuario `lectura` llama a la función
- **THEN** responde `ok` falso con código `SIN_PERMISO`

### Requirement: Gestión de alertas en lote
La base SHALL ofrecer `gestionar_alertas(p_alertas uuid[], p_cambios jsonb, p_nota text default null)`, que aplica el mismo cambio que `gestionar_alerta` a hasta 200 alertas en una sola transacción: todas o ninguna.

#### Scenario: Lote con una alerta fuera de alcance
- **WHEN** un coordinador llama a `gestionar_alertas` con tres alertas y una está fuera de su alcance
- **THEN** responde `ok` falso con código `ALERTA_NO_ENCONTRADA` y esa alerta, y ninguna de las tres cambia

#### Scenario: Lote demasiado grande
- **WHEN** se llama con más de 200 alertas
- **THEN** responde `ok` falso con código `LOTE_DEMASIADO_GRANDE` sin cambios

### Requirement: Transiciones manuales de estado
`gestionar_alerta` SHALL aceptar solo las transiciones `abierta` a `en_revision`, `resuelta` o `descartada`; `en_revision` a `abierta`, `resuelta` o `descartada`; y `descartada` a `abierta`; una alerta `resuelta` MUST NOT cambiar de estado. Resolver o descartar SHALL fijar `cerrada_en`, resolver manualmente deja `cerrada_automaticamente` falso, y reabrir lo limpia.

#### Scenario: Reabrir una resuelta
- **WHEN** se pide pasar a `abierta` una alerta `resuelta`
- **THEN** responde `ok` falso con código `TRANSICION_INVALIDA` y la alerta no cambia

#### Scenario: Reabrir con otra viva de la misma clave
- **WHEN** se reabre una `descartada` y ya existe una alerta `abierta` con la misma `clave`
- **THEN** responde `ok` falso con código `ALERTA_VIGENTE_DUPLICADA`

#### Scenario: Descartar
- **WHEN** coordinación descarta una alerta `abierta`
- **THEN** queda `descartada`, con `cerrada_en` fijado y `cerrada_automaticamente` falso

### Requirement: Validación y bitácora de la gestión
`gestionar_alerta` SHALL rechazar con `CAMBIO_VACIO` un `p_cambios` sin claves reconocidas, con `RESPONSABLE_INVALIDO` un responsable que no sea un perfil activo visible para quien llama, y SHALL insertar en `bitacora`, en la misma transacción, una entrada automática sin datos personales por cada llamada con cambios y, si `p_nota` no está vacía, una entrada adicional con `automatica` falsa.

#### Scenario: Responsable inexistente
- **WHEN** `responsable_id` no corresponde a un perfil activo visible
- **THEN** responde `ok` falso con código `RESPONSABLE_INVALIDO` y no se escribe nada, tampoco bitácora

#### Scenario: Nota humana
- **WHEN** la llamada trae `p_nota` con texto
- **THEN** la bitácora recibe además una entrada con `automatica` falsa y ese texto, con `autor_id` del usuario

#### Scenario: Falla a mitad
- **WHEN** la inserción en `bitacora` falla
- **THEN** el cambio de la alerta se revierte y la alerta queda como estaba
