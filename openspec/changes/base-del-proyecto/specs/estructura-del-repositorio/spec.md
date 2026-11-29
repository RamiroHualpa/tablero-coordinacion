# Spec Delta

## Purpose

Define la forma del repositorio: carpetas, espacios de trabajo, archivos raíz y exclusiones, para que todos los changes coloquen su trabajo en el mismo lugar y el repositorio público nunca incluya datos locales.

## ADDED Requirements

### Requirement: Estructura de carpetas
El repositorio SHALL contener las carpetas `contrato/`, `skill/`, `supabase/`, `app/`, `herramientas/`, `docs/`, `openspec/` y `.github/workflows/`, con la disposición de la sección 10 de `docs/arquitectura.md`.

#### Scenario: Carpetas presentes tras la base
- **WHEN** se clona el repositorio con el change 1 aplicado
- **THEN** existen las ocho carpetas y las subcarpetas vacías necesarias (`contrato/schema/`, `contrato/ejemplos/`, `contrato/reglas/vectores/`, `supabase/migrations/`, `app/src/vistas/`) conservadas con un archivo `.gitkeep` o un README breve

#### Scenario: Vistas aisladas
- **WHEN** un change posterior agrega una vista del tablero
- **THEN** la coloca en su propia subcarpeta de `app/src/vistas/<nombre>/` sin editar archivos de otras vistas

### Requirement: Espacios de trabajo de npm
El `package.json` raíz SHALL declarar los espacios de trabajo `app`, `contrato` y `supabase`, ser `private` y exponer los scripts `lint`, `typecheck`, `test` y `build` que ejecutan el script homónimo de cada espacio de trabajo que lo defina.

#### Scenario: Instalación única
- **WHEN** se ejecuta `npm ci` en la raíz
- **THEN** se instalan las dependencias de los tres espacios de trabajo con un solo `package-lock.json` y no se crea ningún `node_modules` dentro de `app/`, `contrato/` ni `supabase/` para paquetes ya elevados

#### Scenario: Scripts agregados
- **WHEN** se ejecuta `npm test` en la raíz
- **THEN** corren las pruebas de todos los espacios de trabajo que definen `test` y el comando termina con código distinto de cero si alguna falla

### Requirement: Proyectos Python independientes
`skill/` y `herramientas/` SHALL ser proyectos Python con su propio `pyproject.toml`, requiriendo Python 3.11 o superior, con ruff, mypy y pytest declarados como dependencias de desarrollo y configurados en el mismo `pyproject.toml`.

#### Scenario: Instalación editable
- **WHEN** se ejecuta `pip install -e "skill[dev]"` desde `C:\Python Scripts\tablero-coordinacion`
- **THEN** queda instalado el paquete `relevamiento` y están disponibles `ruff`, `mypy` y `pytest`

#### Scenario: Versión mínima
- **WHEN** se intenta instalar `skill/` con Python 3.10
- **THEN** pip rechaza la instalación por `requires-python`

### Requirement: Archivos raíz obligatorios
La raíz SHALL incluir `README.md`, `LICENSE` con la licencia MIT, `THIRD_PARTY_NOTICES.md`, `.gitignore` y `.editorconfig`.

#### Scenario: Aviso de código portado
- **WHEN** se abre `THIRD_PARTY_NOTICES.md`
- **THEN** contiene la sección «Código portado» con el nombre `tup-campus-navigator`, la licencia MIT y el titular Juan Ignacio Sarmiento, aunque todavía no se haya portado código

#### Scenario: README operativo
- **WHEN** una persona nueva lee el README
- **THEN** encuentra el propósito, el diagrama de carpetas, los comandos de verificación de TypeScript y de Python, la restricción de ejecutar Python desde `C:\Python Scripts` y el enlace a `docs/arquitectura.md`

### Requirement: Exclusiones de Git
El `.gitignore` SHALL excluir `salidas/`, `.env`, `.env.*` (salvo `.env.example`), `*.local.json`, `node_modules/`, `dist/`, `.venv/`, las cachés de Python, ruff y mypy, `coverage/` y `.claude/settings.local.json`.

#### Scenario: Salida local ignorada
- **WHEN** la skill escribe `salidas/2026-12-01/comision-7822.json`
- **THEN** `git status` no lo lista como archivo sin seguimiento

#### Scenario: Ejemplo de entorno versionable
- **WHEN** se crea `.env.example` con claves vacías
- **THEN** Git lo permite versionar mientras `.env` sigue ignorado

### Requirement: Convenciones de edición
El `.editorconfig` SHALL fijar UTF-8, fin de línea LF, sangría de 2 espacios (4 en Python y SQL) y newline final, para todos los archivos de texto.

#### Scenario: Fin de línea en Windows
- **WHEN** se crea un archivo nuevo en Windows con un editor que respeta EditorConfig
- **THEN** el archivo se guarda con LF
