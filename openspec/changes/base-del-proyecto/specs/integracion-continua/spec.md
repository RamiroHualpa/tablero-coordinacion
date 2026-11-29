# Spec Delta

## Purpose

Establece los workflows de GitHub Actions que verifican cada cambio y preparan la publicación del tablero, de modo que ningún merge rompa Python, TypeScript ni la política de datos personales.

## ADDED Requirements

### Requirement: Workflow de integración continua
El repositorio SHALL tener `.github/workflows/ci.yml`, ejecutado en cada push a `main` y en cada pull request, con tres trabajos independientes: `python`, `typescript` y `guardia-datos`, con permisos mínimos (`contents: read`).

#### Scenario: Pull request con error de estilo en Python
- **WHEN** un pull request introduce un archivo Python que incumple ruff
- **THEN** el trabajo `python` falla y el pull request queda marcado en rojo

#### Scenario: Trabajos independientes
- **WHEN** falla el trabajo `typescript`
- **THEN** los trabajos `python` y `guardia-datos` igualmente se ejecutan y reportan su estado

#### Scenario: Cancelación de ejecuciones obsoletas
- **WHEN** se empuja un segundo commit a la misma rama mientras la CI del primero sigue corriendo
- **THEN** la ejecución anterior se cancela

### Requirement: Verificación de Python
El trabajo `python` SHALL instalar `skill/` y `herramientas/` con sus dependencias de desarrollo en Python 3.11 y en 3.14 (matriz), y ejecutar `ruff check`, `ruff format --check`, `mypy` y `pytest` sobre cada proyecto.

#### Scenario: Matriz de versiones
- **WHEN** corre la CI
- **THEN** hay una ejecución por versión de Python de la matriz y el trabajo solo es verde si ambas pasan

### Requirement: Verificación de TypeScript
El trabajo `typescript` SHALL usar Node 22, ejecutar `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`, y cachear las dependencias de npm.

#### Scenario: Compilación del tablero
- **WHEN** corre la CI en una rama con el armazón
- **THEN** `npm run build` genera `app/dist/index.html` sin advertencias de tipos

### Requirement: Guardia de datos personales en la CI
El trabajo `guardia-datos` SHALL ejecutar la guardia de `herramientas/guardia_datos` sobre todos los archivos versionados y fallar si encuentra una infracción.

#### Scenario: Infracción detectada
- **WHEN** un commit agrega un archivo con un email que no es de un dominio `example.*`
- **THEN** el trabajo falla e informa archivo, línea y regla sin imprimir el valor completo

### Requirement: Publicación preparada y condicionada
El repositorio SHALL tener `.github/workflows/pages.yml` que compile y publique `app/dist` en GitHub Pages, y SHALL ejecutarse solo si la variable del repositorio `PAGES_HABILITADO` vale `true`.

#### Scenario: Pages deshabilitado
- **WHEN** se empuja a `main` y `PAGES_HABILITADO` no está definida
- **THEN** el trabajo de publicación se omite y la CI general no se ve afectada

#### Scenario: Pages habilitado
- **WHEN** `PAGES_HABILITADO` vale `true` y se empuja a `main`
- **THEN** el workflow compila `app`, sube `app/dist` como artefacto de Pages y lo despliega

### Requirement: Comandos reproducibles en local
Toda verificación de la CI SHALL poder ejecutarse en la PC del autor con los comandos documentados en el README, sin instalar servicios.

#### Scenario: Verificación local de Python
- **WHEN** el autor ejecuta desde `C:\Python Scripts\tablero-coordinacion` el comando documentado de verificación de Python
- **THEN** corren ruff, mypy y pytest con el mismo resultado que la CI
