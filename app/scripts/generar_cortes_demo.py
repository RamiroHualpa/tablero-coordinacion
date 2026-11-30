"""Genera los cortes sintéticos del seed del modo demo.

Dos conjuntos:

- `prueba` (por omisión): 1 campus, 3 materias, 4 comisiones de 18 a 22 alumnos. Es el seed fijo de las
  pruebas de la aplicación (`seed.json`).
- `presentacion`: el que se publica en el demo (`seed-presentacion.json`). Las 4 materias, con cantidad y
  tamaño de comisiones, abandono y demora de corrección calibrados con cifras AGREGADAS de comisiones reales
  de la TUP del segundo cuatrimestre de 2026 (conteos y porcentajes, sin ningún dato personal; ver
  `docs/demo-presentacion.md`). Alumnos, docentes e ids siguen siendo inventados.

Uso, desde la raíz del repositorio:

    .venv\\Scripts\\python app\\scripts\\generar_cortes_demo.py --salida <carpeta> [--conjunto presentacion]

Usa el paquete `generador_sintetico` (change 2): arma una `Configuracion` propia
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


def _perfiles(al_dia: float, atrasado: float, en_riesgo: float, abandono: float, baja: float):
    return (
        ("al_dia", al_dia),
        ("atrasado", atrasado),
        ("en_riesgo", en_riesgo),
        ("abandono", abandono),
        ("baja", baja),
    )


# Calibración (cifras agregadas reales, 2.º cuatrimestre 2026):
# - Programación I: comisiones de 47 y 53; entre el 13 y el 25 % nunca entregó un TP y la entrega cae
#   del 70-80 % a menos del 20 % en la segunda mitad. Es la materia con deserción alta.
# - Programación II: comisiones de 34 y 35; casi todos entregan hasta la mitad, 0-3 % nunca entregó.
# - Programación III: una comisión de 33; 97 % de entrega, 3 % de abandono.
# - Programación IV: 15 comisiones de 23 a 25; 85-97 % de entrega, menos del 3 % sin entregar nada.
# - Demora de corrección: mediana de 0,2 a 0,9 días por comisión, p90 de 3,5 días y máximo de 10,5 (alguna
#   comisión con la cola atrasada).
PRESENTACION = Configuracion(
    nombre="presentacion",
    campus=CHICO.campus[:1],
    materias=CHICO.materias,
    dictados=(
        Dictado(0, 0, 4, alumnos=(45, 53), perfiles=_perfiles(0.42, 0.18, 0.17, 0.20, 0.03)),
        Dictado(0, 1, 4, alumnos=(32, 36), perfiles=_perfiles(0.62, 0.22, 0.10, 0.05, 0.01)),
        Dictado(0, 2, 3, alumnos=(30, 34), perfiles=_perfiles(0.74, 0.16, 0.06, 0.03, 0.01)),
        Dictado(0, 3, 6, alumnos=(22, 25), perfiles=_perfiles(0.70, 0.18, 0.08, 0.03, 0.01)),
    ),
    alumnos_min=22,
    alumnos_max=53,
    actividades=12,
    vencidas=9,
    fraccion_compartida=0.1,
    serie_comision=None,
    demoras=(1, 1, 1, 2, 9),
)

CONJUNTOS = {"prueba": DEMO, "presentacion": PRESENTACION}


def principal(argv: list[str] | None = None) -> int:
    analizador = argparse.ArgumentParser(description=__doc__)
    analizador.add_argument("--salida", type=Path, required=True)
    analizador.add_argument("--conjunto", choices=sorted(CONJUNTOS), default="prueba")
    argumentos = analizador.parse_args(argv)
    cfg = CONJUNTOS[argumentos.conjunto]
    validar_configuracion(cfg)
    archivos = construir(cfg, SEMILLA, CORTES)
    escribir(archivos, argumentos.salida)
    print(f"{len(archivos)} archivos en {argumentos.salida}")
    return 0


if __name__ == "__main__":
    raise SystemExit(principal())
