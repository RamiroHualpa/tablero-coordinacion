"""Aleatoriedad determinista: subsemillas por entidad y solo `random.Random.random()`.

`random.Random.random()` es estable entre versiones de Python; `choice`, `shuffle` y `sample` no
(su implementación cambió), por eso todo lo demás se arma encima de `random()`.
"""

from __future__ import annotations

import hashlib
import random
from collections.abc import Sequence
from typing import TypeVar

T = TypeVar("T")


def subsemilla(semilla: int, clave: str) -> int:
    """Entero de 64 bits derivado de `sha256(f"{semilla}/{clave}")`."""
    resumen = hashlib.sha256(f"{semilla}/{clave}".encode()).digest()
    return int.from_bytes(resumen[:8], "big")


class Azar:
    """Generador de una entidad: la misma (semilla, clave) da siempre la misma secuencia."""

    def __init__(self, semilla: int, clave: str) -> None:
        self._r = random.Random(subsemilla(semilla, clave))

    def azar(self) -> float:
        """Número en [0, 1)."""
        return self._r.random()

    def uniforme(self, minimo: float, maximo: float) -> float:
        return minimo + (maximo - minimo) * self._r.random()

    def entero(self, minimo: int, maximo: int) -> int:
        """Entero en [minimo, maximo], ambos incluidos."""
        return minimo + int(self._r.random() * (maximo - minimo + 1))

    def probabilidad(self, p: float) -> bool:
        return self._r.random() < p

    def elegir(self, opciones: Sequence[T]) -> T:
        return opciones[self.entero(0, len(opciones) - 1)]
