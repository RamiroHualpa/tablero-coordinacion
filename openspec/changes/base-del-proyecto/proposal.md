# Change 1: base-del-proyecto

## Why

Los 12 changes siguientes escriben código en cuatro lenguajes y herramientas distintos (TypeScript del tablero, Python de la skill, SQL de Supabase, YAML de CI) dentro de un repositorio público donde jamás pueden entrar datos reales ni secretos. Sin una base común, cada change inventa su estructura, sus comandos de prueba y sus controles, y el primer dato personal o token que se cuele queda en el historial de Git para siempre. Este change fija esa base una sola vez y deja el repositorio verde (CI en verde con armazones vacíos) antes de que haya lógica de negocio.

## What Changes

- **Monorepo** con la estructura de `docs/arquitectura.md` sección 10. Espacios de trabajo de npm para `app/`, `contrato/` y `supabase/` (este último solo para las pruebas con PGlite del change 3); proyectos Python independientes para `skill/` y `herramientas/`.
- **Herramientas de calidad**: ESLint + `tsc` + Vitest para TypeScript; ruff + mypy (estricto) + pytest para Python; `.editorconfig` común.
- **Armazón del tablero**: Vite + React + TypeScript + Mantine, `HashRouter`, página «en construcción», prueba de humo.
- **Armazón de la skill**: paquete Python `relevamiento` (diseño `src/`), comando `relevamiento --version`, prueba de humo.
- **Guardia de datos personales** (`herramientas/guardia_datos`): script sin dependencias que falla si un archivo versionado tiene emails reales, tokens, `.env`, JSON de `salidas/` o `*.local.json`.
- **CI** en GitHub Actions (`ci.yml`): lint y pruebas de Python y TypeScript, compilación del tablero y guardia de datos personales.
- **Publicación preparada**: `pages.yml` que publica `app/dist`, deshabilitado por una variable del repositorio hasta el change 13.
- **Documentos raíz**: `README.md`, `LICENSE` (MIT), `THIRD_PARTY_NOTICES.md` (aviso de `tup-campus-navigator`), `.gitignore`.

## Capabilities

### New Capabilities

- `estructura-del-repositorio`: carpetas, espacios de trabajo, archivos raíz, licencia, avisos de terceros y exclusiones de Git.
- `integracion-continua`: workflows de CI y de publicación, y los comandos de verificación que repiten los desarrolladores.
- `guardia-de-datos-personales`: control automático que impide versionar datos personales, secretos y salidas locales.
- `armazon-del-tablero`: aplicación React mínima, con enrutado por hash y compilación reproducible.
- `armazon-de-la-skill`: paquete Python mínimo de la skill con configuración de lint, tipos y pruebas.

### Modified Capabilities

Ninguna: es el primer change.

## Impact

- **Crea**: toda la estructura de carpetas, `package.json` raíz, `app/`, `contrato/package.json`, `supabase/package.json`, `skill/pyproject.toml`, `herramientas/pyproject.toml`, `.github/workflows/{ci,pages}.yml`, archivos raíz.
- **Depende de**: nada.
- **Lo usan**: todos los changes. En particular el 2 (suma `contrato/python/` y el generador a `herramientas/`), el 3 (usa el espacio de trabajo `supabase/`), el 5 (rellena `skill/`), el 8 al 12 (rellenan `app/src/vistas/`) y el 13 (habilita Pages y agrega `keepalive.yml`).
- **Sin servicios locales**: ninguna tarea instala PostgreSQL, Docker ni Deno. Node ≥ 22 y Python ≥ 3.11 son lo único requerido.

## Fuera de alcance

- Cualquier lógica de negocio: contrato, SQL, ingesta, vistas del tablero, comandos de la skill (changes 2 a 12).
- Conexión real con Supabase (la app no lee todavía variables de entorno de Supabase).
- Habilitar la publicación en Pages, `keepalive.yml` y el respaldo semanal (change 13).
- Dependabot, análisis de código de GitHub y firma de commits: se evalúan después de la v1.
- Empaquetado o publicación de la skill en PyPI.
