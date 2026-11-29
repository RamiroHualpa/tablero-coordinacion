# Tabla dinámica

## ADDED Requirements

### Requirement: Fuentes de datos del explorador
El Explorador SHALL ofrecer tres fuentes: `resultados` (una fila por inscripción y actividad; dimensiones de catálogo, actividad, vencimiento, estado del alumno, entrega, corrección y aprobada; medidas nota y días de entrega), `alumnos` (una fila por inscripción, con estado y medidas de entregas y accesos) e `indicadores` (una fila por comisión y fecha con los indicadores de la sección 6). Ninguna fuente SHALL contener nombre, apellido, `moodle_user_id` ni identificador de alumno.

#### Scenario: Elegir fuente
- **WHEN** el usuario cambia la fuente de `resultados` a `indicadores`
- **THEN** la lista de campos se reemplaza por la de esa fuente y la configuración conserva los campos que existan en ambas

#### Scenario: Sin identificadores de alumno
- **WHEN** se revisa la lista de campos de cualquier fuente
- **THEN** no hay ningún campo que identifique a un alumno ni al docente como dimensión

#### Scenario: Carga de datos bajo demanda
- **WHEN** la fuente `resultados` necesita dictados que todavía no están en memoria
- **THEN** se cargan con `useDetalleDictado` mostrando el progreso, y la tabla se calcula con lo ya cargado y se actualiza al llegar el resto

### Requirement: Configuración de filas, columnas y medidas
La tabla SHALL permitir hasta 3 dimensiones en filas, hasta 2 en columnas y hasta 3 medidas, elegidas arrastrando campos entre zonas o con menús equivalentes operables con teclado, y SHALL recalcular de forma inmediata al cambiar cualquier zona.

#### Scenario: Armar una tabla
- **WHEN** se ponen `comisión` en filas, `tipo de actividad` en columnas y la medida «% entregadas»
- **THEN** la tabla muestra una celda por par con el porcentaje y los totales de fila y de columna

#### Scenario: Superar el límite
- **WHEN** se intenta agregar una cuarta dimensión a las filas
- **THEN** no se agrega y se explica el límite

#### Scenario: Operación sin arrastre
- **WHEN** el usuario usa solo el teclado
- **THEN** puede agregar, mover y quitar campos con los menús «Mover a filas / columnas / filtros» de cada campo

### Requirement: Medidas
El Explorador SHALL ofrecer las medidas `conteo`, `conteo de alumnos distintos`, `suma`, `promedio`, `mediana`, `mínimo`, `máximo` y `porcentaje`, este último con base elegible (del total de la fila, de la columna o general), y SHALL excluir los valores nulos de promedio, mediana, mínimo y máximo informando cuántos descartó.

#### Scenario: Porcentaje del total de fila
- **WHEN** se elige «% del total de fila» para el conteo por entrega en cada comisión
- **THEN** cada fila suma 100 % entre sus columnas

#### Scenario: Mediana con nulos
- **WHEN** se calcula la mediana de la nota y hay 30 resultados sin nota
- **THEN** la mediana usa los que tienen nota y la tabla indica «30 sin nota excluidos»

#### Scenario: Medida inaplicable
- **WHEN** se elige una medida numérica para un campo no numérico
- **THEN** la opción no está disponible y se explica por qué

### Requirement: Filtros, totales y orden
La tabla SHALL permitir filtros por cualquier dimensión (selección de valores, y rango para fechas y números), SHALL combinarse con los filtros globales del encabezado, SHALL ofrecer totales y subtotales activables, orden por etiqueta o por valor de una columna, y expansión y colapso de niveles de filas.

#### Scenario: Filtro por tipo
- **WHEN** se filtra `tipo de actividad` = `tp`
- **THEN** la tabla y el gráfico solo incluyen TP y el chip de filtro permite quitarlo

#### Scenario: Subtotales
- **WHEN** hay dos dimensiones en filas y se activan subtotales
- **THEN** cada grupo del primer nivel muestra su subtotal y se puede colapsar

#### Scenario: Orden por valor
- **WHEN** se ordena por una columna de valores
- **THEN** el orden se aplica dentro de cada grupo y el control indica la dirección; el orden por defecto es alfabético por etiqueta

### Requirement: Interacción de filtro cruzado
Hacer clic en un encabezado de fila o columna o en una celda SHALL aplicar una selección cruzada que filtra el gráfico asociado y resalta la selección en la tabla, con la misma interacción de Mayús y Ctrl que el resto del tablero; un doble clic en una etiqueta de fila SHALL expandir la dimensión siguiente (perforar).

#### Scenario: Perforar
- **WHEN** se hace doble clic en la comisión C3
- **THEN** la fila se expande con la siguiente dimensión de filas disponible o, si no hay, ofrece agregar una

#### Scenario: Clic en una celda
- **WHEN** se hace clic en la celda (C3, `tp`)
- **THEN** el gráfico se limita a esa combinación

### Requirement: Formato condicional y presentación
La tabla SHALL ofrecer un modo de color tipo mapa de calor sobre los valores, con escala secuencial apta para daltonismo y el valor siempre visible, y SHALL permitir elegir decimales y mostrar porcentajes como 0–100.

#### Scenario: Mapa de calor
- **WHEN** se activa el color condicional
- **THEN** las celdas se colorean según su valor dentro de la medida y la leyenda muestra los extremos

### Requirement: Plantillas de inicio
El Explorador SHALL ofrecer plantillas de partida («Entregas por comisión y actividad», «Deserción por comisión y semana», «Aprobados por tipo y materia») que cargan una configuración editable.

#### Scenario: Empezar desde una plantilla
- **WHEN** se elige una plantilla
- **THEN** se cargan fuente, zonas y medidas y el resultado se muestra enseguida

### Requirement: Rendimiento y límites
El cálculo de una tabla sobre 100 000 filas SHALL completarse en menos de 500 ms en la prueba con el seed ampliado, y el Explorador SHALL advertir antes de cargar más de 150 000 filas, ofreciendo acotar los filtros.

#### Scenario: Demasiados datos
- **WHEN** los filtros abarcan más de 150 000 filas
- **THEN** se pide confirmación indicando la cantidad estimada y se ofrece restringir por periodo o materia
