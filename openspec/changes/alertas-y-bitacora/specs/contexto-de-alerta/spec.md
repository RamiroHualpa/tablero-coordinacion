# Contexto de alerta

## ADDED Requirements

### Requirement: Explicación en lenguaje claro
El detalle de cada alerta SHALL mostrar qué se midió, el valor frente al umbral, el ámbito, desde cuándo está abierta y el último corte de datos, usando un diccionario de textos por `tipo` de alerta; para un tipo desconocido SHALL mostrar el tipo tal cual y los valores sin interpretación.

#### Scenario: Deserción crítica
- **WHEN** se abre una alerta de deserción de 16,4 % con umbral 15 %
- **THEN** el detalle dice «La tasa de deserción de la comisión M25 C4-03 es 16,4 %, por encima del umbral crítico de 15 %» e indica el corte de datos

#### Scenario: Tipo nuevo
- **WHEN** el change 7 agrega un tipo que el diccionario no conoce
- **THEN** la alerta se muestra con su tipo, valor y umbral sin romper la bandeja

### Requirement: Evolución del indicador
El detalle SHALL mostrar un minigráfico con la evolución del indicador que originó la alerta en las últimas 10 semanas (serie de `indicador_comision`), con el umbral como línea de referencia y el punto de apertura marcado.

#### Scenario: Serie corta
- **WHEN** la comisión tiene menos de 3 puntos
- **THEN** se muestra «Todavía no hay suficiente historia» en lugar del gráfico

#### Scenario: Alerta de ámbito dictado
- **WHEN** la alerta es de ámbito dictado
- **THEN** el minigráfico muestra una serie por comisión del dictado sin ordenarlas por valor

### Requirement: Enlace al contexto que la explica
Cada alerta SHALL ofrecer el botón «Ver en contexto» que navega a la vista que la explica con los filtros y la selección cruzada ya aplicados en la URL, según su tipo: deserción a Comisión con los alumnos inactivos y en riesgo seleccionados; sin datos frescos a Cargas filtrada por la comisión; corrección demorada a Materia con la comisión seleccionada; entrega baja y saturación a Comisión o Materia, con la actividad seleccionada cuando la `clave` de la alerta la identifica.

#### Scenario: Deserción
- **WHEN** se pulsa «Ver en contexto» en una alerta de deserción de una comisión
- **THEN** se abre la vista Comisión de esa comisión con la selección `x.estado=inactivo,en_riesgo` aplicada

#### Scenario: Sin datos frescos
- **WHEN** se pulsa «Ver en contexto» en una alerta de datos desactualizados
- **THEN** se abre Cargas con el historial filtrado a esa comisión

#### Scenario: Tipo sin enlace definido
- **WHEN** el tipo no tiene destino específico
- **THEN** el botón abre la vista del ámbito (Comisión, Materia o Panorama) sin selección

#### Scenario: Destino fuera del alcance
- **WHEN** el destino ya no existe o queda fuera del alcance del usuario
- **THEN** se muestra el estado de error de permiso o de no encontrado sin revelar datos

### Requirement: Enlace compartible a una alerta
Cada alerta SHALL tener una URL propia (`#/alertas/<id>`) que abre la bandeja con su detalle desplegado.

#### Scenario: Compartir por link
- **WHEN** se abre la URL de una alerta
- **THEN** se muestra el detalle de esa alerta si está en el alcance del usuario
