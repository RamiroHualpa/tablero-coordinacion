## ADDED Requirements

### Requirement: Valores por defecto
La base SHALL ofrecer `umbrales_por_defecto()` (inmutable) que devuelve exactamente este documento:

```json
{"dias_activo":14,"riesgo_racha":2,"riesgo_dias_aula":7,"campus_reciente_dias":7,
 "riesgo_dias_pendiente":14,"inactivo_dias":21,"inactivo_ultimas":2,"inactivo_nunca_abrio_dias":21,
 "ventana_matricula_inicial_dias":21,"tipos_cadencia":["tp","cierre_unidad"],
 "desercion_aviso":0.10,"desercion_critica":0.15,"frescura_aviso_dias":7,"frescura_critica_dias":14,
 "correccion_aviso_dias":10,"correccion_critica_dias":20,"entrega_baja_pct":0.50,
 "entrega_baja_critica_pct":0.25,"entrega_baja_dias_previos":3,"saturacion_pct":0.90,"saturacion_min_alumnos":8}
```

#### Scenario: Dictado sin umbrales propios
- **WHEN** un dictado tiene `umbrales` igual a `{}`
- **THEN** `umbrales_efectivos(dictado)` devuelve exactamente los valores por defecto

### Requirement: Combinación por dictado
`umbrales_efectivos(p_dictado uuid)` SHALL devolver los valores por defecto sobrescritos clave por clave con `dictado.umbrales`. Una clave ausente en el dictado MUST conservar su valor por defecto y el cálculo MUST usar siempre `umbrales_efectivos`, nunca leer `dictado.umbrales` directamente.

#### Scenario: Sobrescribir un solo umbral
- **WHEN** `dictado.umbrales` es `{"desercion_aviso": 0.12}`
- **THEN** `desercion_aviso` es 0,12 y todas las demás claves valen lo mismo que por defecto

### Requirement: Validación de los umbrales
`validar_umbrales(jsonb)` SHALL devolver la lista de problemas y `dictado.umbrales` SHALL quedar protegido por una restricción CHECK que exige lista vacía. Son problemas: clave desconocida, valor que no es número (o lista de textos para `tipos_cadencia`), número negativo, `desercion_aviso` mayor que `desercion_critica` (y lo mismo en frescura y corrección) y `entrega_baja_critica_pct` mayor que `entrega_baja_pct`.

#### Scenario: Clave desconocida
- **WHEN** se guarda `{"desercion_avisso": 0.1}`
- **THEN** la base rechaza el `UPDATE` por la restricción

#### Scenario: Aviso mayor que crítica
- **WHEN** se guarda `{"desercion_aviso": 0.3}` con `desercion_critica` por defecto 0,15
- **THEN** la base rechaza el `UPDATE`

### Requirement: Recalcular tras cambiar umbrales
La base SHALL exponer a usuarios autenticados la función `recalcular_dictado(p_dictado uuid)`, que MUST rechazar la llamada salvo que el usuario tenga la capacidad `catalogo_escribir` y alcance sobre el dictado, y que recalcula indicadores y alertas de todas sus comisiones con el último snapshot de cada una.

#### Scenario: Tutor intenta recalcular
- **WHEN** un usuario con rol `tutor` llama a `recalcular_dictado`
- **THEN** la función falla por falta de capacidad y no modifica nada

#### Scenario: Coordinación cambia un umbral
- **WHEN** coordinación de carrera guarda `desercion_aviso: 0.2` y `desercion_critica: 0.3` y llama a `recalcular_dictado`
- **THEN** una comisión con 12 % de deserción pierde su alerta de aviso al recalcular
