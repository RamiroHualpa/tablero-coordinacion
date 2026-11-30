"""Validación de snapshots: el validador del contrato más un control propio de datos personales.

Es el único módulo de la skill que importa `contrato_tablero` para validar. Los errores se
informan por código y ruta JSON; nunca se copian valores del documento, porque un valor puede ser
justamente el dato personal que se detectó.
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import NoReturn

from contrato_tablero import validar

_CORREO = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_DNI = re.compile(r"(?<![\w.])(?:\d{7,8}|\d{1,2}\.\d{3}\.\d{3})(?![\w.])")

CODIGO_JSON_INVALIDO = "JSON_INVALIDO"
CODIGO_CORREO = "DATO_PERSONAL_CORREO"
CODIGO_DNI = "DATO_PERSONAL_DNI"


@dataclass(frozen=True)
class ErrorDeSnapshot:
    codigo: str
    ruta: str

    def como_dict(self) -> dict[str, str]:
        return {"codigo": self.codigo, "ruta": self.ruta}

    def __str__(self) -> str:
        return f"{self.codigo} en {self.ruta or '/'}"


def _rechazar(constante: str) -> NoReturn:
    raise ValueError(f"constante no válida en JSON: {constante}")


def _puntero(partes: list[object]) -> str:
    return "".join("/" + str(p).replace("~", "~0").replace("/", "~1") for p in partes)


def _buscar_datos_personales(
    valor: object, ruta: list[object], errores: list[ErrorDeSnapshot]
) -> None:
    if isinstance(valor, str):
        if _CORREO.search(valor):
            errores.append(ErrorDeSnapshot(CODIGO_CORREO, _puntero(ruta)))
        if _DNI.search(valor):
            errores.append(ErrorDeSnapshot(CODIGO_DNI, _puntero(ruta)))
    elif isinstance(valor, Mapping):
        for clave, hijo in valor.items():
            _buscar_datos_personales(hijo, [*ruta, clave], errores)
    elif isinstance(valor, list):
        for posicion, hijo in enumerate(valor):
            _buscar_datos_personales(hijo, [*ruta, posicion], errores)


def validar_documento(documento: object) -> list[ErrorDeSnapshot]:
    """Esquema, coherencia y hash del contrato, más correos y números tipo DNI."""
    errores = [ErrorDeSnapshot(e.codigo, e.ruta) for e in validar(documento).errores]
    _buscar_datos_personales(documento, [], errores)
    return errores


def validar_archivo(ruta: Path) -> list[ErrorDeSnapshot]:
    try:
        documento = json.loads(ruta.read_text(encoding="utf-8"), parse_constant=_rechazar)
    except (OSError, ValueError):
        return [ErrorDeSnapshot(CODIGO_JSON_INVALIDO, "")]
    return validar_documento(documento)
