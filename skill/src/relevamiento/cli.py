"""Línea de comandos de la skill: `python -m relevamiento <comando>`.

Códigos de salida: 0 correcto; 1 error de uso o configuración; 2 error de Moodle o de red;
3 snapshot inválido; 4 subida con rechazos.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from typing import NoReturn

from relevamiento import __version__
from relevamiento.comandos import configurar, descubrir, estado, relevar, subir, validar
from relevamiento.comandos.entorno import Entorno
from relevamiento.errores import CODIGO_OK, CODIGO_USO


class ParserDeUso(argparse.ArgumentParser):
    """Un error de uso muestra la ayuda del comando y termina con código 1 (no con 2)."""

    def error(self, message: str) -> NoReturn:
        self.print_help(sys.stderr)
        print(f"\nerror: {message}", file=sys.stderr)
        raise SystemExit(CODIGO_USO)


def construir_parser() -> tuple[argparse.ArgumentParser, dict[str, argparse.ArgumentParser]]:
    parser = ParserDeUso(
        prog="python -m relevamiento",
        description="Relevamiento de seguimiento: lee Moodle y sube snapshots al tablero.",
    )
    parser.add_argument("--version", action="version", version=f"relevamiento {__version__}")
    sub = parser.add_subparsers(dest="comando", parser_class=ParserDeUso, metavar="<comando>")
    configurar.registrar(sub)
    descubrir.registrar_comando(sub)
    relevar.registrar_comando(sub)
    validar.registrar_comando(sub)
    subir.registrar_comando(sub)
    estado.registrar_comando(sub)
    return parser, dict(sub.choices)


def main(argv: Sequence[str], entorno: Entorno | None = None) -> int:
    """Ejecuta el comando con `argv` (sin el nombre del programa) y devuelve el código de salida."""
    parser, hijos = construir_parser()
    try:
        args, sobrantes = parser.parse_known_args(list(argv))
    except SystemExit as salida:
        return salida.code if isinstance(salida.code, int) else CODIGO_OK
    if not getattr(args, "comando", None):
        parser.print_help(sys.stderr)
        return CODIGO_USO
    if sobrantes:
        hijos[args.comando].print_help(sys.stderr)
        print(f"\nerror: opción o argumento desconocido: {' '.join(sobrantes)}", file=sys.stderr)
        return CODIGO_USO
    return int(args.ejecutar(args, entorno or Entorno()))


def principal() -> int:
    """Punto de entrada del comando de consola `relevamiento`."""
    return main(sys.argv[1:])
