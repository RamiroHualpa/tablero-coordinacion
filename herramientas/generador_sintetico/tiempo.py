"""Tiempo en segundos enteros desde la época, con la zona fija -03:00 de los datos sintéticos."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta, timezone

DIA = 86_400
ZONA = timezone(timedelta(hours=-3))
_EPOCA = datetime(1970, 1, 1, tzinfo=UTC)


def a_segundos(texto: str) -> int:
    """Convierte una fecha ISO 8601 con zona en segundos desde 1970-01-01T00:00:00Z."""
    return int((datetime.fromisoformat(texto) - _EPOCA).total_seconds())


def _local(segundos: int) -> datetime:
    return (_EPOCA + timedelta(seconds=segundos)).astimezone(ZONA)


def a_iso(segundos: int) -> str:
    """Fecha ISO 8601 con zona -03:00 y sin fracción de segundo."""
    return _local(segundos).isoformat()


def a_fecha(segundos: int) -> str:
    """Fecha local `AAAA-MM-DD`."""
    return _local(segundos).date().isoformat()


def ultimo_jueves_antes(segundos: int) -> int:
    """Segundos del último jueves 23:59 (hora local) anterior estrictamente al instante dado."""
    dia = _local(segundos).date()
    while True:
        candidato = datetime(dia.year, dia.month, dia.day, 23, 59, tzinfo=ZONA)
        instante = int((candidato - _EPOCA).total_seconds())
        if dia.weekday() == 3 and instante < segundos:
            return instante
        dia -= timedelta(days=1)
