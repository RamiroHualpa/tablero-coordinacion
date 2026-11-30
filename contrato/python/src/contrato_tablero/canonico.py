"""JSON canónico (RFC 8785, JCS) y hash de idempotencia de un snapshot.

La implementación es propia y deliberadamente chica: el contrato restringe lo que podría hacer
diverger a Python de TypeScript (números de a lo sumo 4 decimales y |n| <= 10^9, textos en NFC y
sin sustitutos sueltos), y los vectores de `contrato/vectores/hash.json` cubren cada trampa.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from collections.abc import Mapping

_SIN_ESCAPE = re.compile(r'[^"\\\x00-\x1f]*')
_A_ESCAPAR = re.compile(r'["\\\x00-\x1f]')
_ESCAPES_CORTOS = {
    '"': '\\"',
    "\\": "\\\\",
    "\b": "\\b",
    "\t": "\\t",
    "\n": "\\n",
    "\f": "\\f",
    "\r": "\\r",
}
_MAX_ENTERO_EXACTO = 2**53


def _escapar(coincidencia: re.Match[str]) -> str:
    caracter = coincidencia.group(0)
    return _ESCAPES_CORTOS.get(caracter) or f"\\u{ord(caracter):04x}"


def _cadena(texto: str) -> str:
    if _SIN_ESCAPE.fullmatch(texto):
        return f'"{texto}"'
    return '"' + _A_ESCAPAR.sub(_escapar, texto) + '"'


def _numero_ecmascript(valor: float) -> str:
    """Formato de `Number.prototype.toString` de ECMAScript para un decimal finito."""
    if valor == 0:
        return "0"
    signo = "-" if valor < 0 else ""
    mantisa, _, exponente = repr(abs(valor)).partition("e")
    entero, _, fraccion = mantisa.partition(".")
    digitos = entero + fraccion
    punto = len(entero) + (int(exponente) if exponente else 0)
    sin_ceros = digitos.lstrip("0")
    punto -= len(digitos) - len(sin_ceros)
    digitos = sin_ceros.rstrip("0")
    k, n = len(digitos), punto
    if k <= n <= 21:
        cuerpo = digitos + "0" * (n - k)
    elif 0 < n <= 21:
        cuerpo = digitos[:n] + "." + digitos[n:]
    elif -6 < n <= 0:
        cuerpo = "0." + "0" * (-n) + digitos
    else:
        exponente_final = n - 1
        mas_o_menos = "+" if exponente_final >= 0 else "-"
        cabeza = digitos if k == 1 else digitos[0] + "." + digitos[1:]
        cuerpo = f"{cabeza}e{mas_o_menos}{abs(exponente_final)}"
    return signo + cuerpo


def _numero(valor: int | float) -> str:
    if isinstance(valor, int):
        if abs(valor) <= _MAX_ENTERO_EXACTO:
            return str(valor)
        try:
            valor = float(valor)
        except OverflowError as error:
            raise ValueError("número fuera del rango de un decimal de doble precisión") from error
    if not math.isfinite(valor):
        raise ValueError("JSON canónico no admite NaN ni infinitos")
    return _numero_ecmascript(valor)


def _clave_utf16(clave: str) -> bytes:
    return clave.encode("utf-16-be", errors="surrogatepass")


def _claves_ordenadas(objeto: Mapping[str, object]) -> list[str]:
    claves = list(objeto)
    if all(c.isascii() for c in claves):
        return sorted(claves)
    return sorted(claves, key=_clave_utf16)


def _escribir(valor: object, partes: list[str]) -> None:
    if isinstance(valor, str):
        partes.append(_cadena(valor))
    elif isinstance(valor, Mapping):
        partes.append("{")
        primero = True
        for clave in _claves_ordenadas(valor):
            if not primero:
                partes.append(",")
            primero = False
            partes.append(_cadena(clave))
            partes.append(":")
            _escribir(valor[clave], partes)
        partes.append("}")
    elif isinstance(valor, list | tuple):
        partes.append("[")
        for posicion, elemento in enumerate(valor):
            if posicion:
                partes.append(",")
            _escribir(elemento, partes)
        partes.append("]")
    elif valor is None:
        partes.append("null")
    elif isinstance(valor, bool):
        partes.append("true" if valor else "false")
    elif isinstance(valor, int | float):
        partes.append(_numero(valor))
    else:
        raise TypeError(f"valor no serializable a JSON canónico: {type(valor).__name__}")


def canonizar(valor: object) -> str:
    """JSON canónico RFC 8785 de un valor JSON (objetos, listas, textos, números, bool, None)."""
    partes: list[str] = []
    _escribir(valor, partes)
    return "".join(partes)


def a_utf8(texto: str) -> bytes:
    """UTF-8 del texto; un sustituto suelto se codifica como U+FFFD, igual que `TextEncoder`."""
    try:
        return texto.encode("utf-8")
    except UnicodeEncodeError:
        return (
            texto.encode("utf-16", errors="surrogatepass")
            .decode("utf-16", errors="replace")
            .encode("utf-8")
        )


def canonico_sin_generado(documento: Mapping[str, object]) -> str:
    """JSON canónico del documento sin la propiedad raíz `generado` (entrada del hash)."""
    return canonizar({clave: valor for clave, valor in documento.items() if clave != "generado"})


def calcular_hash(documento: Mapping[str, object]) -> str:
    """SHA-256 (hexadecimal minúscula) del JSON canónico del documento sin `generado`."""
    return hashlib.sha256(a_utf8(canonico_sin_generado(documento))).hexdigest()


LIMITE_SNAPSHOT_BYTES = 5 * 1024 * 1024
# Cota inferior de canónico / json.dumps compacto: la canonización solo acorta `x.0` y `-0.0`.
_PROPORCION_MINIMA = 0.4


def canonico_acotado(documento: Mapping[str, object]) -> tuple[str | None, bool]:
    """JSON canónico del documento sin `generado` y si supera el tope de 5 MiB.

    Devuelve `(None, False)` si el documento no tiene forma canónica (NaN, claves que no son texto).
    Si es evidentemente enorme devuelve `(None, True)` sin canonizarlo: `json.dumps` (en C) mide
    el documento y, como la forma canónica nunca mide menos del 40 % de esa medida, un documento
    que la supera por mucho se rechaza sin pagar la canonización completa.
    """
    sin_generado = {clave: valor for clave, valor in documento.items() if clave != "generado"}
    try:
        aproximado = len(json.dumps(sin_generado, separators=(",", ":"), ensure_ascii=False))
        if aproximado * _PROPORCION_MINIMA > LIMITE_SNAPSHOT_BYTES:
            return None, True
        canonico = canonizar(sin_generado)
    except (TypeError, ValueError, AttributeError, RecursionError):
        return None, False
    return canonico, len(a_utf8(canonico)) > LIMITE_SNAPSHOT_BYTES
