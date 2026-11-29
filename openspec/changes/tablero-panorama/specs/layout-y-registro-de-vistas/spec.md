# Layout y registro de vistas

## ADDED Requirements

### Requirement: Registro automático de vistas
La aplicación SHALL descubrir las vistas con `import.meta.glob('/src/vistas/*/index.ts')`; cada módulo SHALL exportar por defecto una `DefinicionDeVista` con `id`, `ruta`, `titulo`, `icono`, `orden`, `roles` opcional, `componente` (carga diferida) e `insignia` opcional. Agregar una vista SHALL NOT requerir editar archivos de `nucleo/`.

#### Scenario: Vista nueva
- **WHEN** se agrega la carpeta `app/src/vistas/explorador/` con su `index.ts`
- **THEN** la ruta existe y la entrada aparece en la barra lateral ordenada por `orden`, sin tocar el router ni el menú

#### Scenario: Rol sin acceso a la vista
- **WHEN** la definición declara `roles: ['admin','coordinacion_carrera']` y entra un tutor
- **THEN** la entrada no se muestra y la ruta directa muestra «No tenés acceso a esta vista»

#### Scenario: Definición inválida
- **WHEN** dos vistas declaran la misma `ruta` o `id`
- **THEN** la prueba de registro falla con un mensaje que nombra ambas carpetas

### Requirement: Estructura del layout
El layout SHALL mostrar barra lateral colapsable, encabezado con filtros globales, chip de frescura, selector de tema y menú de usuario, y un área de contenido; en pantallas menores a 768 px la barra lateral SHALL pasar a un cajón y los filtros a un panel desplegable.

#### Scenario: Navegación conserva filtros
- **WHEN** el usuario pasa de Panorama a Materia
- **THEN** los filtros globales de la URL se conservan en la nueva ruta

#### Scenario: Ranura de insignia
- **WHEN** una `DefinicionDeVista` declara `insignia`
- **THEN** el componente se muestra junto a la entrada de menú y también en el encabezado cuando la barra está colapsada

#### Scenario: Pantalla angosta
- **WHEN** el ancho es de 390 px
- **THEN** no hay scroll horizontal en el layout, el menú se abre con un botón de hamburguesa y las tarjetas de KPI se apilan en una columna

### Requirement: Enrutado con HashRouter y enlaces compartibles
La aplicación SHALL usar `HashRouter`, SHALL hacer que cualquier ruta con sus filtros sea un enlace compartible y SHALL mostrar una pantalla 404 con enlace al Panorama para rutas desconocidas.

#### Scenario: Enlace compartido
- **WHEN** un usuario abre `#/materia/<id>?periodo=2026-2C&tipo=tp` con sesión iniciada
- **THEN** ve la misma vista con los mismos filtros aplicados, sujeto a su alcance

#### Scenario: Sesión caducada al abrir un enlace
- **WHEN** abre un enlace sin sesión
- **THEN** pasa por el login y, al ingresar, vuelve a esa misma ruta con sus filtros
