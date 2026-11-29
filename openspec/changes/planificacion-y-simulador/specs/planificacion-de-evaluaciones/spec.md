# Planificación de evaluaciones

## ADDED Requirements

### Requirement: Escenario de planificación
La vista Planificación SHALL permitir definir un escenario con una materia (uno o más dictados de la misma materia en el periodo filtrado), una fecha candidata y una exigencia de TP, y SHALL mostrar para cada comisión el porcentaje de alumnos habilitados hoy y proyectado a esa fecha. La exigencia SHALL poder expresarse como «al menos N de los TP que vencen hasta la fecha» o como una lista de claves de actividad elegidas.

#### Scenario: Escenario por cantidad
- **WHEN** se elige PROG1 2026-2C, fecha 12/12 y «al menos 5 TP»
- **THEN** la tabla muestra una fila por comisión con matriculados, habilitados hoy (cantidad y %), habilitados proyectados (central y rango) y el total del dictado

#### Scenario: Escenario por lista de claves
- **WHEN** se eligen las claves `tp_u1`, `tp_u2` y `tp_u3`
- **THEN** habilitado es quien tiene aprobadas esas tres actividades y las demás no cuentan

#### Scenario: Materia en varios campus
- **WHEN** la materia tiene dictados en dos campus con distinta cantidad de TP
- **THEN** cada dictado se muestra por separado con su propio total de TP disponibles y se aclara que la exigencia N es la misma para ambos

#### Scenario: Dictado sin clasificar
- **WHEN** las actividades del dictado no tienen tipo `tp` ni clave
- **THEN** se muestra un aviso que enlaza a la clasificación de actividades y no se calcula nada

### Requirement: Criterio de cómputo y base de alumnos
El escenario SHALL permitir elegir el criterio con que se cuenta un TP: «aprobado» (corregido con nota igual o mayor a `aprobacion_min`) o «aprobado o entregado pendiente de corrección», y la base del porcentaje: «matriculados» (inscripciones activas) o «activos» (los clasificados como activos o en riesgo). El criterio por defecto SHALL ser «aprobado» y la base por defecto «matriculados».

#### Scenario: Corrección atrasada
- **WHEN** una comisión tiene 8 entregas sin corregir y se activa «aprobado o entregado pendiente de corrección»
- **THEN** el porcentaje hoy de esa comisión sube y la fila marca que depende de entregas sin corregir

#### Scenario: Base de activos
- **WHEN** se cambia la base a «activos»
- **THEN** los porcentajes se recalculan sin los inactivos y la pantalla informa el cambio de denominador y cuántos alumnos quedan fuera

### Requirement: Uso del evaluador de reglas
Los habilitados SHALL calcularse con `evaluarVarios` del change 6 sobre una condición virtual construida a partir de la exigencia del escenario, limitando la cuenta a las actividades que vencen hasta la fecha candidata mediante `incluida = false` en el catálogo que recibe el evaluador; la vista SHALL NOT reimplementar los operadores del lenguaje.

#### Scenario: Coincidencia con las reglas del dictado
- **WHEN** el escenario reproduce exactamente la condición de habilitación de las reglas del dictado
- **THEN** los habilitados hoy coinciden con los de la vista Comisión para cada comisión

### Requirement: Tabla «cuántos TP pedir»
La vista SHALL mostrar una tabla con una fila por cantidad exigida N (de 0 hasta los TP disponibles a la fecha) y una columna por comisión más el total, con el porcentaje de habilitados hoy y proyectado, coloreada como mapa de calor, y SHALL marcar la cantidad que hoy exigen las reglas del dictado si puede determinarse.

#### Scenario: Comparar exigencias
- **WHEN** se mira la tabla para la fecha 12/12
- **THEN** se ve, por ejemplo, que con N = 6 habilita el 41 % y con N = 5 el 58 %, por comisión y total

#### Scenario: Clic en una celda
- **WHEN** se hace clic en una celda de la tabla
- **THEN** el escenario actual pasa a esa exigencia N y la comisión se selecciona con la selección cruzada

#### Scenario: Monotonía
- **WHEN** aumenta N
- **THEN** el porcentaje de habilitados nunca aumenta, y una prueba automática lo verifica con el seed

### Requirement: Escenario compartible
El escenario SHALL reflejarse en la URL (materia, fechas, exigencia, criterio, base y modo de ritmo) de modo que el mismo enlace reproduzca el mismo cálculo con los datos disponibles.

#### Scenario: Abrir un enlace
- **WHEN** otra persona abre el enlace con su sesión
- **THEN** ve el mismo escenario calculado con los datos de su alcance y un aviso si faltan comisiones por estar fuera de él

### Requirement: Registrar la decisión
La vista SHALL permitir, a los roles de gestión, registrar en `bitacora` una decisión con el texto elegido y un resumen automático del escenario (materia, fecha, exigencia, porcentajes), en el ámbito dictado o carrera.

#### Scenario: Fijar el parcial
- **WHEN** la coordinación pulsa «Registrar decisión» con el escenario del 12/12 y N = 5
- **THEN** se crea una entrada de bitácora con el resumen y el texto, y se muestra la confirmación con enlace a la bitácora

### Requirement: Datos incompletos y frescura
La vista SHALL advertir cuando una comisión del escenario no tiene datos o su último corte supera el umbral de frescura, y SHALL excluirla del total con indicación explícita en lugar de contarla como cero.

#### Scenario: Comisión sin datos recientes
- **WHEN** una comisión tiene el último corte de hace 12 días
- **THEN** su fila se marca «datos desactualizados» con la fecha del corte y el total indica cuántas comisiones lo componen
