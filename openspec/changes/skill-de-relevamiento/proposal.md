# Change 5: skill-de-relevamiento

## Why

El tablero solo vale si los datos llegan solos, completos y sin errores de interpretación. Hoy el relevamiento de un aula de Moodle lo hace a mano cada tutor (planillas, capturas) y la herramienta que ya resuelve el problema, `tup-campus-navigator`, es un servidor MCP pensado para un tutor y para conversar, no para producir un archivo versionado y subirlo a una base. Además, ese código guarda años de aprendizaje sobre cómo miente el campus (grupos que no son comisiones, `-1` que no es una nota, escalas invertidas, dos relojes de acceso). Ese conocimiento tiene que entrar al proyecto sin que se pierda ni se reinterprete.

Este change construye la pieza que conecta Moodle con el contrato: un paquete Python `relevamiento` y una skill de Claude Code (`relevamiento-seguimiento`) que guía a tutores, profesores y coordinación.

## What Changes

- **Paquete Python `relevamiento`** en `skill/` con los comandos `configurar`, `descubrir`, `relevar --comision | --curso | --todo`, `validar`, `subir` y `estado`.
- **Cliente Moodle propio y delgado** (token mobile, REST, reintento al vencer el token, concurrencia 6, solo funciones de lectura de una lista cerrada).
- **Descubrimiento**: clasificación de grupos (comisión, regional, otro), elección del tutor, padrón con los dos relojes de acceso.
- **Mapeo al contrato `seguimiento.snapshot` v1**: origen en Moodle de cada campo, con las reglas heredadas de `tup-campus-navigator` (`status == "submitted"`, `gradingstatus`, `-1` = sin calificar, escalas leídas por texto, `lastcourseaccess` vs `lastaccess`).
- **Catálogo desde Supabase**: qué dictados, comisiones y actividades relevar sale de la base, no de un archivo local.
- **Captura y subida**: validación contra el JSON Schema, copia local en `salidas/AAAA-MM-DD/` antes de subir, login de Supabase Auth y llamada a `rpc/ingestar_snapshot`, subida diferida si no hay conexión.
- **`SKILL.md`** en español: flujo guiado para los tres modos (tutor, materia, coordinación).
- **`THIRD_PARTY_NOTICES.md`** con el aviso MIT de `tup-campus-navigator` (Juan Ignacio Sarmiento).
- **Pruebas** con respuestas de Moodle grabadas y 100 % sintéticas (fixtures).

## Capabilities

### New Capabilities

- `cliente-moodle`: autenticación por token mobile, llamadas REST de solo lectura, reintentos y concurrencia.
- `descubrimiento-de-comisiones`: cursos del usuario, clasificación de grupos, elección del tutor, padrón y accesos, y el comando `descubrir`.
- `mapeo-al-contrato`: de las respuestas de Moodle al snapshot, campo por campo.
- `captura-y-subida`: configuración y credenciales, catálogo desde Supabase, validación, copia local, subida y estado.
- `comandos-y-modos`: interfaz de línea de comandos, modos tutor, materia y coordinación, objetivo de tiempo, `SKILL.md` y empaquetado.

### Modified Capabilities

(ninguna: es el primer change que toca la skill)

## Impact

- **Depende de**: change 1 (`base-del-proyecto`: carpeta `skill/`, CI, guardia de datos personales) y change 2 (`contrato-de-datos`: JSON Schema, validador Python, ejemplos y generador sintético). Para `subir` necesita el change 4 (`ingesta-de-snapshots`: la RPC) y, para leer el catálogo, el change 3 (tablas y RLS).
- **Lo usan**: el change 7 (los indicadores se calculan sobre lo que esta skill sube), el change 8 (pantalla «Cargas») y el change 13 (guías de tutor y coordinación).
- **Código**: `skill/relevamiento/**`, `skill/tests/**`, `skill/SKILL.md`, `skill/pyproject.toml`, `THIRD_PARTY_NOTICES.md`.
- **Dependencias Python**: `httpx`, `jsonschema` (vía el validador del change 2), `tzdata`. Pruebas: `pytest`, `pytest-asyncio`.
- **Datos**: la skill nunca escribe en Moodle. Lo que sube son hechos del contrato; no hay email ni DNI.

## Fuera de alcance

- Escribir en Moodle (notas, mensajes, foros). El cliente rechaza cualquier función que no esté en la lista de lectura.
- Proponer altas de catálogo hacia Supabase (`descubrir` solo informa; el alta la hace coordinación desde el tablero, change 9).
- Fuentes distintas de Moodle (tutor socrático N4, Active-IA, planillas de turnos).
- Programar corridas automáticas (el modo coordinación se puede programar con el programador de tareas del sistema, pero armarlo es parte de la guía del change 13).
- Cálculo de condiciones académicas, indicadores o alertas: la skill informa hechos.
- Descarga de entregas o lectura de su contenido.
