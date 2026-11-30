"""Línea de comandos: `python -m generador_sintetico --salida <ruta>`."""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from .configuracion import PRESETS
from .salida import SalidaNoSegura, diferencias, escribir
from .snapshots import construir

SEMILLA_POR_DEFECTO = 20261129


def principal(argv: list[str] | None = None) -> int:
    analizador = argparse.ArgumentParser(
        prog="generador_sintetico",
        description="Genera una carrera ficticia completa en formato seguimiento.snapshot.",
    )
    analizador.add_argument("--semilla", type=int, default=SEMILLA_POR_DEFECTO)
    analizador.add_argument("--perfil", choices=sorted(PRESETS), default="chico")
    analizador.add_argument(
        "--cortes",
        type=int,
        default=1,
        help="cortes semanales consecutivos (el último es el corte final)",
    )
    analizador.add_argument("--salida", type=Path, required=True, help="carpeta de salida")
    analizador.add_argument(
        "--verificar",
        action="store_true",
        help="no escribe: falla si la carpeta difiere de lo que se generaría",
    )
    argumentos = analizador.parse_args(argv)
    inicio = time.perf_counter()
    archivos = construir(PRESETS[argumentos.perfil], argumentos.semilla, argumentos.cortes)
    if argumentos.verificar:
        distintas = diferencias(archivos, argumentos.salida)
        if distintas:
            print("Difieren de lo generado:", *distintas, sep="\n  - ")
            return 1
        print(f"{argumentos.salida} está al día ({len(archivos)} archivos).")
        return 0
    try:
        escribir(archivos, argumentos.salida)
    except SalidaNoSegura as error:
        print(error, file=sys.stderr)
        return 2
    peso = sum(len(c.encode("utf-8")) for c in archivos.values())
    print(
        f"Se escribieron {len(archivos)} archivos ({peso / 1024:.0f} KiB) en {argumentos.salida} "
        f"en {time.perf_counter() - inicio:.1f} s."
    )
    return 0
