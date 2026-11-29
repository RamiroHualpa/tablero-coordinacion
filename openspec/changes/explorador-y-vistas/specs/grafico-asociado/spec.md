# Gráfico asociado

## ADDED Requirements

### Requirement: Gráfico derivado de la tabla
El Explorador SHALL mostrar un gráfico construido desde la misma configuración de la tabla, sin repetir la configuración, con los tipos barras agrupadas, barras apiladas, líneas y mapa de calor, eligiendo un tipo sugerido según la estructura (dimensión temporal en filas o columnas → líneas; dos dimensiones categóricas → barras agrupadas) que el usuario puede cambiar.

#### Scenario: Sugerencia de tipo
- **WHEN** la dimensión de filas es `semana de vencimiento` y hay una medida
- **THEN** el gráfico se propone como líneas

#### Scenario: Cambiar de tipo
- **WHEN** el usuario elige «Barras apiladas»
- **THEN** el gráfico cambia sin recalcular la tabla y la elección se guarda con la vista

#### Scenario: Más de una medida
- **WHEN** hay dos medidas con escalas distintas
- **THEN** el gráfico usa dos ejes con etiquetas distinguibles o permite elegir cuál medida graficar

### Requirement: Filtro cruzado entre gráfico y tabla
Un clic en una barra, punto o celda del gráfico SHALL aplicar la selección cruzada y resaltar los elementos correspondientes en la tabla, y viceversa.

#### Scenario: Clic en una barra
- **WHEN** se hace clic en la barra de la comisión C3 en el gráfico
- **THEN** la fila de C3 se resalta en la tabla y los demás elementos se atenúan

### Requirement: Accesibilidad y límites del gráfico
El gráfico SHALL mantener la alternativa «Ver como tabla» (la propia tabla dinámica), SHALL no depender solo del color y SHALL limitar las series visibles a 12 con el resto agrupado en «Otros» o paginado con aviso.

#### Scenario: Muchas series
- **WHEN** la dimensión de columnas tiene 30 valores
- **THEN** el gráfico muestra las 12 primeras por orden de etiqueta, ofrece elegir cuáles ver y avisa que hay series ocultas

### Requirement: Exportar el gráfico como imagen
El gráfico SHALL poder descargarse como imagen PNG con el título, los filtros activos y la fecha del corte en el pie.

#### Scenario: Descarga de PNG
- **WHEN** se pulsa «Descargar imagen»
- **THEN** se baja un PNG del gráfico con el pie de filtros y la fecha del último corte de los datos incluidos
