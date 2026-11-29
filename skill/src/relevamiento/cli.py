"""Línea de comandos de la skill: versión y subcomandos reservados."""

from __future__ import annotations

import sys
from collections.abc import Sequence

from relevamiento import __version__

# Subcomando reservado -> change de OpenSpec que lo implementa.
SUBCOMANDOS_RESERVADOS: dict[str, str] = {
    "configurar": "skill-de-relevamiento",
    "descubrir": "skill-de-relevamiento",
    "relevar": "skill-de-relevamiento",
    "validar": "skill-de-relevamiento",
    "subir": "skill-de-relevamiento",
    "estado": "skill-de-relevamiento",
}

CODIGO_OK = 0
CODIGO_USO = 2


def _uso() -> str:
    nombres = ", ".join(SUBCOMANDOS_RESERVADOS)
    return f"uso: relevamiento [--version] <subcomando>\nsubcomandos válidos: {nombres}"


def main(argv: Sequence[str]) -> int:
    """Ejecuta el comando con `argv` (sin el nombre del programa) y devuelve el código de salida."""
    if "--version" in argv:
        print(f"relevamiento {__version__}")
        return CODIGO_OK
    if not argv:
        print(_uso(), file=sys.stderr)
        return CODIGO_USO
    nombre = argv[0]
    change = SUBCOMANDOS_RESERVADOS.get(nombre)
    if change is None:
        print(f"subcomando inexistente: {nombre}\n{_uso()}", file=sys.stderr)
        return CODIGO_USO
    print(
        f"El subcomando «{nombre}» todavía no está implementado: "
        f"se implementa en el change {change}.",
        file=sys.stderr,
    )
    return CODIGO_USO


def principal() -> int:
    """Punto de entrada del comando de consola `relevamiento`."""
    return main(sys.argv[1:])
