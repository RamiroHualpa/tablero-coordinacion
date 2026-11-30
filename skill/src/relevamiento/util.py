"""Utilidades puras: texto limpio, fechas con zona y redondeo de notas."""

from __future__ import annotations

import html
import re
import unicodedata
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

ZONA = ZoneInfo("America/Argentina/Buenos_Aires")

_ETIQUETAS_HTML = re.compile(r"<[^>]*>")
_CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f]")
_SUSTITUTOS = re.compile("[\ud800-\udfff]")


def limpiar_texto(valor: object) -> str:
    """Texto sin etiquetas HTML ni caracteres de control, en NFC y con espacios colapsados."""
    texto = html.unescape(_ETIQUETAS_HTML.sub("", str(valor if valor is not None else "")))
    texto = _SUSTITUTOS.sub("", _CONTROL.sub(" ", texto))
    return unicodedata.normalize("NFC", " ".join(texto.split()))


def recortar(texto: str, maximo: int) -> str:
    return texto if len(texto) <= maximo else texto[: maximo - 1].rstrip() + "…"


def a_entero(valor: object) -> int | None:
    """Entero de un valor de Moodle (número o texto), o `None` si no se puede leer."""
    if isinstance(valor, bool):
        return None
    if isinstance(valor, int):
        return valor
    if isinstance(valor, float):
        return int(valor) if valor.is_integer() else None
    if isinstance(valor, str):
        try:
            return int(valor.strip())
        except ValueError:
            try:
                numero = float(valor.strip())
            except ValueError:
                return None
            return int(numero) if numero.is_integer() else None
    return None


def a_decimal(valor: object) -> float | None:
    """Número de un valor de Moodle (puede venir como texto), o `None` si no es numérico."""
    if isinstance(valor, bool) or valor is None:
        return None
    if isinstance(valor, int | float):
        return float(valor)
    if isinstance(valor, str):
        try:
            return float(valor.strip().replace(",", "."))
        except ValueError:
            return None
    return None


def redondear_nota(valor: float) -> int | float:
    """A 4 decimales como máximo; un entero exacto se informa como entero."""
    redondeado = round(valor, 4)
    return int(redondeado) if float(redondeado).is_integer() else redondeado


def a_iso(epoch: object) -> str | None:
    """Epoch de Moodle a ISO 8601 con el desplazamiento de Buenos Aires; <= 0 es `None`."""
    segundos = a_entero(epoch)
    if segundos is None or segundos <= 0:
        return None
    return datetime.fromtimestamp(segundos, UTC).astimezone(ZONA).isoformat(timespec="seconds")


def ahora() -> datetime:
    """Instante actual en hora de Buenos Aires, sin fracciones de segundo."""
    return datetime.now(ZONA).replace(microsecond=0)


def iso(momento: datetime) -> str:
    return momento.astimezone(ZONA).isoformat(timespec="seconds")
