"""Genera los cortes sintéticos del seed del modo demo (1 campus, 3 materias, 4 comisiones).

Uso, desde la raíz del repositorio:

    .venv\\Scripts\\python app\\scripts\\generar_cortes_demo.py --salida <carpeta>

Usa el paquete `generador_sintetico` (change 2) sin modificarlo: arma una `Configuracion` propia
con semilla fija y 10 cortes semanales. `app/scripts/generar-seed.test.ts` ingesta esos cortes en
PGlite para obtener clasificación, indicadores y alertas reales.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "herramientas"))

from generador_sintetico.configuracion import (  # noqa: E402
    CHICO,
    Configuracion,
    Dictado,
    validar_configuracion,
)
from generador_sintetico.salida import escribir  # noqa: E402
from generador_sintetico.snapshots import construir  # noqa: E402

SEMILLA = 20261129
CORTES = 10

DEMO = Configuracion(
    nombre="demo",
    campus=CHICO.campus[:1],
    materias=CHICO.materias[:3],
    dictados=tuple(Dictado(0, m, 4) for m in range(3)),
    alumnos_min=18,
    alumnos_max=22,
    actividades=12,
    vencidas=9,
    fraccion_compartida=0.34,
    serie_comision=None,
)


def principal(argv: list[str] | None = None) -> int:
    analizador = argparse.ArgumentParser(description=__doc__)
    analizador.add_argument("--salida", type=Path, required=True)
    argumentos = analizador.parse_args(argv)
    validar_configuracion(DEMO)
    archivos = construir(DEMO, SEMILLA, CORTES)
    escribir(archivos, argumentos.salida)
    print(f"{len(archivos)} archivos en {argumentos.salida}")
    return 0


if __name__ == "__main__":
    raise SystemExit(principal())
