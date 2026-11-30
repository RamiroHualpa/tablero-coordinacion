"""Qué dice el título de una actividad: sugerencia de unidad y semana (solo para `descubrir`).

Adaptado de tup-campus-navigator (MIT, © 2026 Juan Ignacio Sarmiento). Ver THIRD_PARTY_NOTICES.md

El campus no expone la unidad como campo: el título es lo único que hay y cada cátedra lo
escribe a su manera. Precedencia: el código estructurado `U{n}S{m}` gana sobre las palabras
sueltas («ENTREGA U2S1: Ejercicio 8 de la Práctica 1» es la unidad 2, no la 1 del cuadernillo);
el prefijo `S{n}-` se lee anclado al principio y da la semana sin unidad. Las sugerencias son
orientativas y jamás entran a un snapshot: la clasificación la hace coordinación en el catálogo.
"""

from __future__ import annotations

import re
import unicodedata
from typing import NamedTuple

_RE_UNIDAD_SEMANA = re.compile(r"\bu\s*(\d{1,2})\s*s\s*(\d{1,2})\b", re.IGNORECASE)
_RE_UNIDAD_PALABRA = re.compile(r"unidad\s*(\d+)", re.IGNORECASE)
_RE_SEMANA_PALABRA = re.compile(r"semana\s*(\d{1,2})", re.IGNORECASE)
_RE_SEMANA_PREFIJO = re.compile(r"^s\s*(\d{1,2})\s*[-–—.:]", re.IGNORECASE)
_RE_FUERA_DE_CADENCIA = re.compile(r"integrador|parcial|recuperatorio|extraordinari", re.IGNORECASE)


def _normalizar(texto: str) -> str:
    """Minúsculas y sin acentos."""
    descompuesto = unicodedata.normalize("NFKD", str(texto or ""))
    return "".join(c for c in descompuesto if not unicodedata.combining(c)).lower().strip()


class Sugerencia(NamedTuple):
    """Lo que se pudo leer del título. `None` es «no se pudo leer», no cero."""

    unidad: int | None
    semana: int | None
    fuera_de_cadencia: bool

    @property
    def etiqueta(self) -> str | None:
        if self.unidad is None:
            return None
        return f"U{self.unidad}" if self.semana is None else f"U{self.unidad}S{self.semana}"


def leer(titulo: str) -> Sugerencia:
    """Lee el título de una actividad (función pura)."""
    texto = _normalizar(titulo)
    fuera = bool(_RE_FUERA_DE_CADENCIA.search(texto))
    combinado = _RE_UNIDAD_SEMANA.search(texto)
    if combinado:
        return Sugerencia(int(combinado.group(1)), int(combinado.group(2)), fuera)
    semana_texto = _RE_SEMANA_PREFIJO.match(texto) or _RE_SEMANA_PALABRA.search(texto)
    semana = int(semana_texto.group(1)) if semana_texto else None
    unidad = _RE_UNIDAD_PALABRA.search(texto)
    if unidad:
        return Sugerencia(int(unidad.group(1)), semana, fuera)
    return Sugerencia(None, semana, fuera)


def semana_prefijo(titulo: str) -> int | None:
    """La semana solo si el título la declara con el prefijo anclado (`S5-...`)."""
    coincidencia = _RE_SEMANA_PREFIJO.match(_normalizar(titulo))
    return int(coincidencia.group(1)) if coincidencia else None
