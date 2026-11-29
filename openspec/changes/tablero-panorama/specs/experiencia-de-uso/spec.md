# Experiencia de uso

## ADDED Requirements

### Requirement: Tema claro y oscuro
El tablero SHALL ofrecer tema claro, oscuro y «según el sistema», SHALL recordar la elección por navegador y SHALL aplicar el tema a los gráficos de ECharts mediante un tema registrado.

#### Scenario: Cambio de tema
- **WHEN** el usuario elige oscuro
- **THEN** la interfaz y todos los gráficos cambian sin recargar y la elección persiste en la próxima visita

#### Scenario: Paleta apta para daltonismo
- **WHEN** se muestra una escala de calor
- **THEN** usa una escala secuencial perceptualmente uniforme y el significado nunca depende solo del color (valor numérico o ícono)

### Requirement: Accesibilidad básica
El tablero SHALL poder operarse con teclado, SHALL tener un enlace «Saltar al contenido», foco visible, contraste mínimo AA, etiquetas en todos los controles y una alternativa en tabla («Ver como tabla») para cada gráfico.

#### Scenario: Navegación con teclado
- **WHEN** el usuario recorre la pantalla con Tab
- **THEN** todos los controles y los elementos seleccionables de gráficos y tablas reciben foco en orden lógico y se activan con Enter o Espacio

#### Scenario: Gráfico como tabla
- **WHEN** el usuario activa «Ver como tabla» en un gráfico
- **THEN** se muestra una tabla con los mismos datos, navegable con lector de pantalla, y la selección cruzada sigue funcionando desde la tabla

#### Scenario: Cambios dinámicos
- **WHEN** termina una carga o cambia un filtro
- **THEN** una región `aria-live` anuncia «Mostrando N comisiones» o el estado de carga

### Requirement: Estados de carga, vacío y error
Cada vista SHALL distinguir cuatro estados con componentes compartidos: cargando (esqueleto), vacío (con causa y acción), error recuperable (con «Reintentar») y error de permiso (sin datos y sin pistas sobre datos fuera del alcance).

#### Scenario: Sin alcance asignado
- **WHEN** el usuario tiene perfil activo pero ningún alcance
- **THEN** ve «No tenés comisiones asignadas todavía» y no se muestran gráficos vacíos

#### Scenario: Error de red
- **WHEN** falla una consulta por red
- **THEN** se muestra el error en el panel afectado, el resto de la vista sigue funcionando y «Reintentar» repite solo esa consulta

#### Scenario: Error inesperado de renderizado
- **WHEN** un componente lanza una excepción
- **THEN** un límite de errores aísla el panel, muestra un mensaje genérico y no registra datos de alumnos

### Requirement: Diseño responsive
Las vistas SHALL ser utilizables entre 360 px y pantallas de escritorio; las tablas anchas SHALL desplazarse dentro de su contenedor y los gráficos SHALL reajustarse al tamaño del panel.

#### Scenario: Teléfono
- **WHEN** se abre el Panorama a 390 px de ancho
- **THEN** los KPI se apilan, el mapa de calor admite desplazamiento horizontal dentro de su panel y los filtros se abren en un panel

### Requirement: Rendimiento percibido
La carga inicial del tablero SHALL dividir el código por vista (carga diferida) y la aplicación SHALL mostrar el primer contenido útil del Panorama en menos de 2 segundos con la caché tibia en la prueba con el seed sintético.

#### Scenario: Carga diferida
- **WHEN** se abre el Panorama
- **THEN** el código de Administración, Explorador y Simulador no se descarga hasta visitarlos
