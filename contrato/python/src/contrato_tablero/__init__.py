"""Validador y hash canónico del contrato de datos `seguimiento.snapshot` (Python)."""

from .canonico import calcular_hash, canonizar
from .errores import ErrorValidacion, ResultadoValidacion
from .esquema import VERSIONES_SOPORTADAS
from .validador import validar, validar_texto

__all__ = [
    "VERSIONES_SOPORTADAS",
    "ErrorValidacion",
    "ResultadoValidacion",
    "calcular_hash",
    "canonizar",
    "validar",
    "validar_texto",
]
