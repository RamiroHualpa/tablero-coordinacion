"""Validación de un snapshot: versión, esquema y coherencia, en ese orden."""

from __future__ import annotations

import json
import math
import re
from collections.abc import Iterator, Mapping
from functools import cache
from typing import Any, NoReturn

from jsonschema import Draft202012Validator, validators
from jsonschema.exceptions import ValidationError

from . import coherencia
from .canonico import canonico_acotado
from .errores import ErrorValidacion, ResultadoValidacion, puntero
from .esquema import VERSIONES_SOPORTADAS, cargar_esquemas, sin_referencias

_VERSION = re.compile(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)")


@cache
def _traducir_patron(patron: str) -> re.Pattern[str]:
    """`$` de ECMAScript solo coincide al final; el de Python, también antes de un salto final."""
    if patron.endswith("$") and not patron.endswith("\\$"):
        patron = patron[:-1] + "\\Z"
    return re.compile(patron)


def _pattern(
    validador: Any, patron: str, instancia: object, esquema: object
) -> Iterator[ValidationError]:
    if validador.is_type(instancia, "string") and not _traducir_patron(patron).search(
        str(instancia)
    ):
        yield ValidationError(f"{instancia!r} no cumple el patrón {patron!r}")


def _es_numero(_: object, instancia: object) -> bool:
    return (
        isinstance(instancia, int | float)
        and not isinstance(instancia, bool)
        and math.isfinite(instancia)
    )


# `number` rechaza NaN e infinitos (como ajv); `pattern` usa la semántica de `$` de ECMAScript.
_Validador = validators.extend(
    Draft202012Validator,
    {"pattern": _pattern},
    type_checker=Draft202012Validator.TYPE_CHECKER.redefine("number", _es_numero),
)


@cache
def _validador(mayor: int) -> Any:
    esquema = cargar_esquemas()[mayor].esquema
    _Validador.check_schema(esquema)
    return _Validador(sin_referencias(esquema))


def _versiones_texto() -> str:
    return ", ".join(
        f"{mayor}.{menor}.x o anterior" for mayor, menor in VERSIONES_SOPORTADAS.items()
    )


def _fase_version(documento: Mapping[str, Any]) -> tuple[int | None, list[ErrorValidacion]]:
    version = documento.get("version")
    coincidencia = _VERSION.fullmatch(version) if isinstance(version, str) else None
    if coincidencia is None:
        mensaje = (
            f"La versión {version!r} no tiene la forma MAYOR.MENOR.PARCHE. "
            f"Versiones soportadas: {_versiones_texto()}."
        )
        return None, [ErrorValidacion("VERSION_NO_SOPORTADA", "/version", mensaje)]
    mayor, menor = int(coincidencia.group(1)), int(coincidencia.group(2))
    if mayor not in VERSIONES_SOPORTADAS or menor > VERSIONES_SOPORTADAS[mayor]:
        mensaje = (
            f"La versión {version} no está soportada. Versiones soportadas: {_versiones_texto()}."
        )
        return None, [ErrorValidacion("VERSION_NO_SOPORTADA", "/version", mensaje)]
    return mayor, []


def _error_tamano() -> ErrorValidacion:
    return ErrorValidacion(
        "SNAPSHOT_DEMASIADO_GRANDE",
        "",
        "El JSON canónico supera 5 MiB; no se analiza el resto del documento.",
    )


def _fase_esquema(mayor: int, documento: object) -> list[ErrorValidacion]:
    errores = [
        ErrorValidacion(
            "ESQUEMA", puntero(*error.absolute_path), error.message, str(error.validator)
        )
        for error in _validador(mayor).iter_errors(documento)
    ]
    errores.sort(key=lambda e: (e.ruta, e.keyword or "", e.mensaje))
    return errores


def validar(documento: object) -> ResultadoValidacion:
    """Valida un documento ya parseado (diccionarios, listas, textos, números, bool y None)."""
    if isinstance(documento, Mapping):
        mayor, errores = _fase_version(documento)
        if mayor is None:
            return ResultadoValidacion(errores)
    else:
        mayor = max(cargar_esquemas())
    canonico: str | None = None
    if isinstance(documento, Mapping):
        canonico, excede = canonico_acotado(documento)
        if excede:
            return ResultadoValidacion([_error_tamano()])
    errores = _fase_esquema(mayor, documento)
    if errores:
        return ResultadoValidacion(errores)
    assert isinstance(documento, Mapping)
    return ResultadoValidacion(coherencia.verificar(documento, canonico))


def _rechazar_constante(constante: str) -> NoReturn:
    raise ValueError(f"constante no válida en JSON: {constante}")


def validar_texto(texto: str) -> ResultadoValidacion:
    """Parsea y valida un texto JSON; si no es JSON devuelve un único error `JSON_INVALIDO`."""
    try:
        documento = json.loads(texto, parse_constant=_rechazar_constante)
    except (ValueError, RecursionError) as error:
        return ResultadoValidacion(
            [ErrorValidacion("JSON_INVALIDO", "", f"El texto no es JSON válido: {error}")]
        )
    return validar(documento)
