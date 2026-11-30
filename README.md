# Tablero de coordinación

Vista continua, rápida y filtrable del estado de todas las materias y comisiones de una carrera (primero la Tecnicatura Universitaria en Programación, TUP), para decidir con datos: fechas de exámenes comunes, cantidad de trabajos prácticos exigidos, cambios de condiciones de regularidad o promoción e intervenciones ante deserción.

Dos piezas:

1. **Skill de relevamiento** (`skill/`, paquete Python `relevamiento`): lee Moodle por su API REST, arma un snapshot con el contrato `seguimiento.snapshot`, lo valida y lo sube.
2. **Tablero** (`app/`, React + TypeScript + Vite + Mantine): aplicación web publicada en GitHub Pages, con login de Supabase.

El documento rector es [`docs/arquitectura.md`](docs/arquitectura.md). Los cambios se desarrollan con OpenSpec en [`openspec/`](openspec/).

> Estado: changes 1 (`base-del-proyecto`) y 2 (`contrato-de-datos`, en curso). Hay armazones, herramientas de calidad, CI, la guardia de datos personales y el contrato `seguimiento.snapshot` con sus validadores en Python y TypeScript (ver [`contrato/README.md`](contrato/README.md)); todavía no hay lógica de negocio.

## Carpetas

```
tablero-coordinacion/
├─ contrato/            JSON Schema del snapshot, ejemplos, vectores, validadores TS y Python (@tablero/contrato, contrato_tablero)
├─ skill/               paquete Python `relevamiento` + SKILL.md + pruebas
├─ supabase/            migraciones SQL, funciones, seed sintético, pruebas con PGlite     (@tablero/supabase)
├─ app/                 tablero React                                                      (@tablero/app)
├─ herramientas/        guardia de datos personales, verificación de Python, generador sintético, verificadores de build, workflows y acceso anónimo, armado de migraciones
├─ docs/                arquitectura, guías de tutor y coordinación, operación
├─ openspec/            changes y specs
└─ .github/workflows/   ci.yml, pages.yml, keepalive.yml, backup.yml
```

## Documentación y guías

Para personas que no programan (las cinco guías declaran la versión del sistema para la que fueron escritas y una prueba automática verifica que sus comandos y nombres de vistas existan):

| Guía | Para quién | Qué resuelve |
|---|---|---|
| [`docs/guia-supabase.md`](docs/guia-supabase.md) | Quien administra el sistema | Crear el proyecto de Supabase, la base, el primer administrador y publicar el sitio |
| [`docs/guia-tutor.md`](docs/guia-tutor.md) | Tutores y profesores | Instalar la skill, relevar la comisión y subirla al tablero |
| [`docs/guia-coordinacion.md`](docs/guia-coordinacion.md) | Coordinación | Usar el tablero para decidir fechas, exigencias, cambios de condición y alertas |
| [`docs/operacion.md`](docs/operacion.md) | Quien administra el sistema | Mantenimiento, respaldo y restauración, límites del plan gratuito, volver atrás una publicación |
| [`docs/seguridad.md`](docs/seguridad.md) | Quien administra y la institución | Checklist de controles, configuración del repositorio, incidentes y pendientes institucionales |

El **demo de presentación** (datos ficticios calibrados con cifras agregadas reales, publicado aunque todavía no haya Supabase) está descripto en [`docs/demo-presentacion.md`](docs/demo-presentacion.md).

La documentación técnica (arquitectura, base de datos, ingesta, indicadores, alertas, planificación, explorador y administración) está en [`docs/`](docs/).

## Datos personales y secretos

El repositorio es público: **nunca** contiene datos reales de alumnos ni docentes, ni secretos. Fixtures y seed son sintéticos, con semilla fija, y los emails de ejemplo usan solo `@example.edu`. Las salidas de la skill van a `salidas/` (ignorada por Git) y las credenciales a un `.env` local (también ignorado). La guardia de datos personales falla si algo de eso se versiona (ver más abajo).

## Requisitos

- Node 22 o superior y npm 10 o superior.
- Python 3.11 o superior. En la PC del autor, **el código Python solo se ejecuta desde `C:\Python Scripts`** (el repositorio vive en `C:\Python Scripts\tablero-coordinacion`).
- No hace falta instalar PostgreSQL, Docker ni Deno: las pruebas de SQL usan PGlite (paquete npm).

## Verificación de TypeScript

Desde la raíz del repositorio:

```bash
npm ci                 # la primera vez, o después de cambiar dependencias
npm run lint
npm run typecheck
npm test
npm run build          # genera app/dist
```

Cada comando recorre los espacios de trabajo `app`, `contrato` y `supabase` que lo definan. Para un solo espacio: `npm test -w app`.

## Verificación de Python

Desde la raíz del repositorio, con un entorno virtual propio:

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -e "contrato/python[dev]" -e "skill[dev]" -e "herramientas[dev]"   # en Linux o macOS: .venv/bin/python
.venv/Scripts/python herramientas/verificar.py
```

`herramientas/verificar.py` ejecuta `ruff check`, `ruff format --check`, `mypy` (estricto) y `pytest` en cada proyecto Python que exista. Es exactamente lo que corre la CI.

La skill se ejecuta con `python -m relevamiento <comando>` desde `skill/`: `configurar`, `descubrir`, `relevar`, `validar`, `subir` y `estado` (ver `skill/SKILL.md` y `skill/README.md`). Sus pruebas son sintéticas y no tocan la red.

## Guardia de datos personales

```bash
python herramientas/guardia_datos
```

Analiza los archivos que Git versiona o versionaría y falla (código 1) ante emails de dominios que no sean `example.*`, JWT y claves con prefijos conocidos, tokens de Moodle, asignaciones de `PASSWORD`/`SECRET`/`TOKEN`/`SERVICE_ROLE` con valor, y archivos prohibidos (`.env`, `salidas/`, `*.local.json`). No imprime el valor completo: solo sus primeros 6 caracteres. Una excepción justificada se registra en `herramientas/guardia_datos/permitidos.json` (ruta, regla y motivo). Código 2: configuración inválida.

### Hook `pre-commit` (opcional)

No se instala solo. Para activarlo, crear `.git/hooks/pre-commit` con:

```sh
#!/bin/sh
exec python herramientas/guardia_datos
```

Si algo sensible llegara a publicarse, se rota la credencial: no alcanza con reescribir el historial.

## Variables de entorno del tablero

`app/.env.example` documenta las dos variables, ambas públicas por diseño:

| Variable | Contenido |
|---|---|
| `VITE_SUPABASE_URL` | URL del proyecto de Supabase |
| `VITE_SUPABASE_ANON_KEY` | clave `anon` (pública); la `service_role` nunca entra al repositorio |

Se copian a `app/.env.local` (ignorado). El armazón todavía no las lee: las usa el change 8.

## Integración continua y publicación

- `.github/workflows/ci.yml` (`CI`): tres trabajos independientes (`python` con matriz 3.11 y 3.14, `typescript` con Node 22 y `guardia-datos`), con los mismos comandos de arriba. El trabajo `typescript` también verifica los workflows (`node herramientas/verificar_workflows.mjs`) y corre las pruebas de las herramientas Node (`npm run verificar:herramientas`).
- `.github/workflows/pages.yml` (`Pages`): cuando `CI` termina en verde en `main` (o a mano, con un `ref` opcional para volver a una versión anterior) compila el tablero real con la base `/tablero-coordinacion/` y el demo en `/tablero-coordinacion/demo/`, pasa la guardia del artefacto (`herramientas/verificar_build.mjs`), lo despliega y comprueba que el sitio responde. Despliega solo si la variable del repositorio `PAGES_HABILITADO` vale `true`; sin ella, a mano compila y verifica sin desplegar. El build real necesita las variables de repositorio `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (públicas por diseño).
- `.github/workflows/keepalive.yml` (`Keepalive`): cada lunes llama a `rpc/ping` para que el proyecto gratuito de Supabase no se pause. Se saltea mientras `VITE_SUPABASE_URL` no esté definida.
- `.github/workflows/backup.yml` (`Respaldo`): cada domingo vuelca el esquema `public` con `pg_dump`, lo cifra con `age` y lo sube como artefacto (28 días). Corre solo con `RESPALDO_HABILITADO` = `true`; necesita la variable `BACKUP_AGE_RECIPIENT` (clave pública de age) y el secreto `SUPABASE_DB_URL` (pooler de sesión), y falla con un mensaje claro si falta alguno: nunca sube un volcado sin cifrar.
- Todas las acciones de terceros y de `actions/*` están fijadas por hash de commit (con el tag en un comentario); `verificar_workflows.mjs` lo exige.

## Licencia

MIT (ver [`LICENSE`](LICENSE)). El código portado de otros proyectos y las dependencias directas están en [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
