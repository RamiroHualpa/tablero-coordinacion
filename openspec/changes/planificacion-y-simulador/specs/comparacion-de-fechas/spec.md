# Comparación de fechas

## ADDED Requirements

### Requirement: Comparar de dos a tres fechas candidatas
Planificación SHALL permitir agregar hasta 3 fechas candidatas al mismo escenario (misma materia, exigencia, criterio y base) y SHALL mostrar los resultados lado a lado por comisión, con la diferencia en puntos porcentuales de cada fecha respecto de la primera.

#### Scenario: Dos fechas
- **WHEN** se comparan el 05/12 y el 12/12 con N = 5
- **THEN** la tabla muestra, por comisión, el porcentaje de habilitados proyectado en cada fecha y la diferencia de la segunda contra la primera

#### Scenario: Cuarta fecha
- **WHEN** se intenta agregar una cuarta fecha
- **THEN** el control está deshabilitado con la explicación «Se pueden comparar hasta 3 fechas»

#### Scenario: Fecha duplicada
- **WHEN** se agrega una fecha ya presente
- **THEN** se ignora y se avisa

### Requirement: Gráfico comparativo
La comparación SHALL incluir un gráfico de barras agrupadas por comisión con una serie por fecha, con selección cruzada hacia la tabla, y «Ver como tabla» accesible.

#### Scenario: Clic en una barra
- **WHEN** se hace clic en la barra de una comisión
- **THEN** la tabla y el panel de supuestos se limitan a esa comisión

### Requirement: Qué cambia entre fechas
La comparación SHALL listar, por fecha, qué TP adicionales entran en la cuenta (los que vencen entre la fecha anterior y esa) para explicar la diferencia.

#### Scenario: Un TP más
- **WHEN** entre dos fechas vence `tp_u4`
- **THEN** la segunda columna indica «Suma tp_u4 (vence 08/12)» y el resultado de esa comisión se interpreta con ese TP incluido

### Requirement: Comparación no recomienda
La vista SHALL NOT elegir ni resaltar una fecha como «mejor»; los resultados SHALL presentarse con el mismo peso visual y la elección SHALL quedar a cargo de la coordinación, que puede registrarla en la bitácora.

#### Scenario: Registrar la fecha elegida
- **WHEN** la coordinación elige una de las fechas y pulsa «Registrar decisión»
- **THEN** la entrada de bitácora indica la fecha elegida y las otras comparadas con sus porcentajes
