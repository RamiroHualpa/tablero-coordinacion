# relevamiento

Skill de relevamiento de seguimiento del tablero de coordinación. Lee Moodle por la API REST (token mobile, solo funciones de lectura), arma un snapshot `seguimiento.snapshot` v1 por comisión, lo valida con `contrato_tablero`, lo guarda en `~/.relevamiento/salidas/AAAA-MM-DD/` y lo sube a Supabase con la RPC `ingestar_snapshot`.

```bash
pip install -e ../contrato/python -e ".[dev]"
python -m relevamiento configurar --verificar
python -m relevamiento descubrir
python -m relevamiento relevar --curso 123      # modo materia (sin --subir: solo guarda y valida)
python -m relevamiento estado
python -m relevamiento subir
```

Los comandos, los modos (tutor, materia, coordinación) y las prohibiciones están en [`SKILL.md`](SKILL.md), pensado para Claude Code (se instala copiando o enlazando esta carpeta en `~/.claude/skills/relevamiento-seguimiento/`; los comandos se ejecutan desde esta carpeta del repositorio, no desde la de skills).

Se ejecuta desde `C:\Python Scripts` (restricción de la PC del autor); en otras PC sirve cualquier Python 3.11 o superior.

## Estructura

- `src/relevamiento/moodle/`: cliente REST y lectura (grupos, padrón, estructura, entregas, calificador, escalas, títulos). Los módulos portados de `tup-campus-navigator` (MIT) llevan su leyenda; ver `THIRD_PARTY_NOTICES.md`.
- `mapeo.py`: función pura de lo leído al contrato. `lectura.py`: orquesta las llamadas de un dictado.
- `catalogo.py` y `supabase.py`: catálogo (qué relevar) y RPC desde Supabase con el JWT del usuario.
- `salidas.py`, `validacion.py`, `config.py`, `comandos/`.

## Pruebas

```bash
python -m pytest        # 100 % sintéticas, con httpx.MockTransport: ninguna llamada a la red
python -m ruff check . && python -m mypy
```

Las fixtures de `tests/fixtures/` son inventadas (nombres tipo «Alumno Uno», correos `@example.edu`, ids ficticios). Nunca se agregan respuestas reales de un campus.
