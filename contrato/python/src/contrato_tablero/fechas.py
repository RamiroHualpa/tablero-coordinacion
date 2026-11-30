"""Fechas del contrato: existencia real en el calendario y comparación con tolerancia.

No usa `datetime` a propósito: la misma aritmética entera se escribe igual en TypeScript y así los
dos validadores deciden lo mismo hasta en los bordes (año 1 a 9999, sin segundos intercalares).
"""

from __future__ import annotations

import re
from typing import NamedTuple

_FECHA = re.compile(
    r"([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})"
    r"(?:\.([0-9]{1,6}))?(?:Z|([+-])([0-9]{2}):([0-9]{2}))"
)
_DIAS_POR_MES = (31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
TOLERANCIA_SEGUNDOS = 300


class Instante(NamedTuple):
    """Segundos desde 1970-01-01T00:00:00Z y microsegundos de la fracción."""

    segundos: int
    micros: int


def _bisiesto(anio: int) -> bool:
    return anio % 4 == 0 and (anio % 100 != 0 or anio % 400 == 0)


def _dias_desde_epoca(anio: int, mes: int, dia: int) -> int:
    """Días desde 1970-01-01 de una fecha del calendario gregoriano (algoritmo de Hinnant)."""
    if mes <= 2:
        anio -= 1
    era = anio // 400
    anio_de_era = anio - era * 400
    dia_del_anio = (153 * (mes + (-3 if mes > 2 else 9)) + 2) // 5 + dia - 1
    dia_de_era = anio_de_era * 365 + anio_de_era // 4 - anio_de_era // 100 + dia_del_anio
    return era * 146097 + dia_de_era - 719468


def parsear_fecha(texto: str) -> Instante | None:
    """Instante UTC de una fecha del contrato, o `None` si no existe en el calendario."""
    coincidencia = _FECHA.fullmatch(texto)
    if coincidencia is None:
        return None
    anio, mes, dia, hora, minuto, segundo = (int(coincidencia.group(i)) for i in range(1, 7))
    fraccion = coincidencia.group(7) or ""
    signo, horas_desfase, minutos_desfase = coincidencia.group(8, 9, 10)
    dias_del_mes = (
        _DIAS_POR_MES[mes - 1] + (1 if mes == 2 and _bisiesto(anio) else 0) if 1 <= mes <= 12 else 0
    )
    if not (
        anio >= 1 and 1 <= dia <= dias_del_mes and hora <= 23 and minuto <= 59 and segundo <= 59
    ):
        return None
    desfase = 0
    if signo is not None:
        if int(horas_desfase) > 23 or int(minutos_desfase) > 59:
            return None
        desfase = (int(horas_desfase) * 3600 + int(minutos_desfase) * 60) * (
            1 if signo == "+" else -1
        )
    segundos = (
        _dias_desde_epoca(anio, mes, dia) * 86400 + hora * 3600 + minuto * 60 + segundo - desfase
    )
    return Instante(segundos, int(fraccion.ljust(6, "0")) if fraccion else 0)


def excede(instante: Instante, referencia: Instante) -> bool:
    """Verdadero si `instante` supera a `referencia` en más de 300 segundos."""
    diferencia = (instante.segundos - referencia.segundos) * 1_000_000 + (
        instante.micros - referencia.micros
    )
    return diferencia > TOLERANCIA_SEGUNDOS * 1_000_000
