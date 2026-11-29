# Proyección de entregas

## ADDED Requirements

### Requirement: Modelo de proyección transparente
La proyección SHALL estimar, para cada alumno matriculado, la probabilidad de que cada TP pendiente hasta la fecha candidata termine aprobado, usando tasas observadas en la ventana de ritmo, y SHALL combinar las probabilidades por alumno (distribución de la cantidad de TP aprobados) para obtener el valor esperado de habilitados por comisión. Las probabilidades individuales SHALL usarse solo dentro del cálculo y SHALL NOT mostrarse por alumno.

#### Scenario: Valor esperado
- **WHEN** una comisión tiene 20 alumnos y la exigencia es 5 TP
- **THEN** el habilitado proyectado es la suma, sobre los alumnos, de la probabilidad de alcanzar 5 aprobados, redondeada para mostrar y con el valor sin redondear disponible en el detalle

#### Scenario: Sin probabilidades por persona
- **WHEN** se revisa la interfaz y la exportación de datos de Planificación
- **THEN** no hay ninguna columna ni tooltip con la probabilidad o el puntaje de un alumno

### Requirement: Tasas por segmento con respaldo
Las tasas SHALL estimarse por comisión y estado de actividad del alumno (activo, en riesgo, inactivo) a partir de las actividades vencidas dentro de la ventana, e incluir tres valores: `a_tiempo` (entrega antes del vencimiento), `tardia` (entrega después del vencimiento en la misma ventana) y `aprobacion` (aprobadas sobre corregidas). Cuando un segmento tenga menos de 10 observaciones SHALL usarse la tasa de la comisión y, de no alcanzar, la del dictado.

#### Scenario: Segmento chico
- **WHEN** una comisión tiene 3 alumnos inactivos en la ventana
- **THEN** la tasa de ese segmento se toma de la comisión completa y el detalle del escenario lo indica

#### Scenario: Actividad futura y vencida
- **WHEN** un TP vence antes de la fecha candidata pero después de hoy
- **THEN** se usa `a_tiempo`; si ya venció y no fue entregado, se usa `tardia`

### Requirement: Ventana de ritmo configurable
El escenario SHALL ofrecer la ventana de ritmo «últimas 4 semanas» (por defecto), «últimas 2 semanas», «todo el periodo» y «manual» con porcentajes editables, y SHALL mostrar las tasas efectivamente usadas en un panel de supuestos.

#### Scenario: Cambio de ventana
- **WHEN** se cambia de 4 a 2 semanas
- **THEN** las tasas y las proyecciones se recalculan y el panel muestra las nuevas tasas por comisión

#### Scenario: Ventana sin vencimientos
- **WHEN** no venció ninguna actividad dentro de la ventana
- **THEN** se informa y se usa la ventana «todo el periodo»; si tampoco hay, la proyección no se calcula y se muestra solo el estado de hoy

### Requirement: Rango de incertidumbre
La proyección SHALL informar un rango (mínimo y máximo) obtenido de recalcular con la peor y la mejor tasa semanal de la ventana, y SHALL presentarlo junto al valor central.

#### Scenario: Ritmo irregular
- **WHEN** la tasa semanal varía entre 55 % y 80 %
- **THEN** el rango proyectado se calcula con esas dos tasas y la tabla muestra «58 % (49–66 %)»

### Requirement: Fecha pasada o anterior al corte
Si la fecha candidata es anterior al último corte de datos, la vista SHALL mostrar solo el estado actual sin proyección y SHALL avisar que los resultados corresponden al corte y no a esa fecha.

#### Scenario: Fecha ya vencida
- **WHEN** se elige una fecha anterior al corte
- **THEN** la columna «proyectado» se reemplaza por una leyenda y el cálculo de «hoy» usa los datos del último corte

### Requirement: Cálculo reproducible y rápido
Dados los mismos datos y parámetros, el cálculo SHALL ser determinista y SHALL completar un escenario de un dictado con 20 comisiones y 500 alumnos en menos de 300 ms.

#### Scenario: Prueba de rendimiento
- **WHEN** corre la prueba con el seed sintético ampliado a 500 alumnos
- **THEN** el tiempo del cálculo, medido sin renderizar, es menor a 300 ms
