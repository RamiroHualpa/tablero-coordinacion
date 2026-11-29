# Spec Delta

## Purpose

Deja una aplicación web mínima, compilable y publicable, sobre la que los changes 8 a 12 agregan vistas sin rehacer la configuración de herramientas ni el enrutado.

## ADDED Requirements

### Requirement: Pila tecnológica fija
La aplicación en `app/` SHALL usar Vite, React y TypeScript en modo estricto con Mantine como biblioteca de componentes, `react-router-dom` con `HashRouter` y Vitest con Testing Library para las pruebas.

#### Scenario: Compilación
- **WHEN** se ejecuta `npm run build -w app`
- **THEN** se genera `app/dist` con `index.html` y los recursos, sin errores de TypeScript

#### Scenario: Rutas relativas
- **WHEN** se sirve `app/dist` bajo un subdirectorio, como `/tablero-coordinacion/`
- **THEN** los recursos cargan correctamente porque las URL de la compilación son relativas

### Requirement: Enrutado por hash
La aplicación SHALL enrutar con `HashRouter`, de modo que cualquier ruta funcione en GitHub Pages sin configuración de servidor, y SHALL resolver la ruta raíz y las rutas desconocidas.

#### Scenario: Ruta raíz
- **WHEN** se abre `#/`
- **THEN** se muestra la página «en construcción» con el nombre del proyecto y la versión de la aplicación

#### Scenario: Ruta desconocida
- **WHEN** se abre `#/no-existe`
- **THEN** se muestra una página «no encontrada» con un enlace a la raíz

#### Scenario: Recarga en una ruta interna
- **WHEN** se recarga el navegador en `#/materia/abc`
- **THEN** la aplicación vuelve a cargar sin error 404 del servidor

### Requirement: Estructura extensible para las vistas
El código fuente SHALL separar el núcleo (`app/src/nucleo/`: tema, enrutador, proveedores), los componentes compartidos (`app/src/componentes/`), el acceso a datos (`app/src/datos/`) y las vistas (`app/src/vistas/<nombre>/`), y el enrutador SHALL leer las rutas de una lista de registro donde cada vista agrega su entrada.

#### Scenario: Agregar una vista
- **WHEN** un change agrega la vista `panorama`
- **THEN** crea `app/src/vistas/panorama/` y una entrada en el registro de rutas sin modificar otras vistas

### Requirement: Soporte de esquema claro y oscuro
El tema de Mantine SHALL respetar la preferencia del sistema (`prefers-color-scheme`) y permitir fijarla manualmente.

#### Scenario: Preferencia del sistema
- **WHEN** el sistema operativo está en modo oscuro y no hay elección guardada
- **THEN** la página se muestra con el esquema oscuro

### Requirement: Prueba de humo
Las pruebas de la app SHALL verificar que la página raíz se renderiza, que una ruta desconocida muestra «no encontrada» y que el registro de rutas no contiene rutas duplicadas.

#### Scenario: Pruebas en la CI
- **WHEN** corre `npm test` en la raíz
- **THEN** las tres pruebas de humo pasan sin acceso a red
