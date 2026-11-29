# Filtros y selección cruzada

## ADDED Requirements

### Requirement: Filtros globales en la URL
El tablero SHALL ofrecer los filtros globales carrera, campus/sede, periodo, materia, comisión, docente, tipo de actividad y rango de fechas, SHALL serializarlos como parámetros de consulta dentro del hash (`#/ruta?carrera=TUP&periodo=2026-2C`) y SHALL exponerlos a las vistas con el hook `useFiltros()`.

#### Scenario: Reproducir un enlace
- **WHEN** se abre una URL con filtros
- **THEN** el encabezado muestra esos valores seleccionados y las vistas muestran los datos filtrados

#### Scenario: Opciones en cascada
- **WHEN** se elige la carrera TUP
- **THEN** las opciones de materia, comisión y docente se limitan a las que pertenecen a esa carrera dentro del alcance del usuario

#### Scenario: Valor que no existe
- **WHEN** la URL trae un valor fuera del catálogo o del alcance
- **THEN** se ignora, se avisa con un mensaje breve y los demás filtros siguen aplicados

#### Scenario: Multi-selección
- **WHEN** se eligen dos comisiones
- **THEN** el parámetro lleva ambas separadas por coma y los datos incluyen la unión

### Requirement: Selección cruzada entre elementos de una vista
Los gráficos, mapas de calor y tablas de una vista SHALL permitir hacer clic en un elemento (barra, celda, porción, fila) para filtrar a los demás con ese valor. La selección SHALL guardarse en la URL (`x.<dimension>=valor`), SHALL poder sumar valores con Ctrl o Mayús + clic, SHALL mostrarse como chips removibles y SHALL tener un botón «Limpiar selección».

#### Scenario: Clic en una barra
- **WHEN** el usuario hace clic en la barra de la comisión C3 de un gráfico
- **THEN** los demás gráficos y tablas de la vista se recalculan solo con la comisión C3, la barra se resalta y los demás elementos del mismo gráfico se atenúan sin desaparecer

#### Scenario: Segundo clic en el mismo elemento
- **WHEN** vuelve a hacer clic en la barra seleccionada
- **THEN** la selección se quita

#### Scenario: Cruce entre dimensiones distintas
- **WHEN** selecciona la materia PROG1 en una barra y el estado «en riesgo» en una porción
- **THEN** ambas condiciones se combinan con Y y cada elemento aplica a los demás pero no se filtra a sí mismo

#### Scenario: Selección no persiste entre vistas
- **WHEN** navega a otra vista desde el menú o desde un enlace interno sin parámetros `x.*`
- **THEN** los filtros globales se conservan y las selecciones `x.*` se descartan

#### Scenario: Selección recibida por enlace
- **WHEN** se entra a una vista con una URL que ya trae parámetros `x.*` (por ejemplo desde una alerta)
- **THEN** la vista aplica esas selecciones al cargar

### Requirement: Resumen de filtros activos
La interfaz SHALL mostrar los filtros activos y las selecciones como chips con botón para quitar cada uno, y el conteo de filas o comisiones que cumplen.

#### Scenario: Ningún resultado
- **WHEN** la combinación de filtros no deja ninguna fila
- **THEN** se muestra un estado vacío que nombra los filtros responsables y ofrece «Limpiar filtros»

### Requirement: Respuesta rápida al filtrar
Sobre datos ya cargados, un cambio de filtro o selección SHALL actualizar los gráficos en menos de 200 ms con el seed sintético y SHALL NOT disparar peticiones de red.

#### Scenario: Filtrar sin red
- **WHEN** el usuario cambia la selección con el detalle del dictado en caché
- **THEN** la interfaz se actualiza sin ninguna petición HTTP
