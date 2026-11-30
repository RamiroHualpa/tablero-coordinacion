"""Qué es un grupo de un curso de Moodle: comisión, regional u otro.

Adaptado de tup-campus-navigator (MIT, © 2026 Juan Ignacio Sarmiento). Ver THIRD_PARTY_NOTICES.md

Un curso tiene muchos más grupos que comisiones: las comisiones de tutoría, las regionales
`R-*`, los grupos de horario («Miercoles 19:00 Hs.») y los auxiliares («Entrego_1er_examen»).
Contarlos juntos infla los padrones. Hay dos vocabularios de comisión en el campus:

    «A26 C1-06»   -> com6   (cohorte + materia + comisión; vale el último número)
    «Comisión 7»  -> com7

Agregar un aula con otro vocabulario es agregar un patrón acá y nada más. Las expresiones están
ancladas en los dos extremos: «A26 C1-06 (baja)» y «Comisión 1 - Coloquio» no son comisiones.
"""

from __future__ import annotations

import re

COMISION = "comision"
REGIONAL = "regional"
OTRO = "otro"

_RE_COHORTE = re.compile(r"^\s*[A-Z]\d{2}\s+C\d+\s*-\s*(\d+)\s*$", re.IGNORECASE)
_RE_SIMPLE = re.compile(r"^\s*comisi[oó]n\s*(?:n\s*[°ºo]?\s*)?(\d{1,3})\s*$", re.IGNORECASE)
_RE_REGIONAL = re.compile(r"^\s*R\s*-\s*(.+?)\s*$", re.IGNORECASE)


def etiqueta(nombre: str) -> str | None:
    """`'A26 C1-06'` o `'Comisión 6'` -> `'com6'`; `None` si no es una comisión."""
    coincidencia = _RE_COHORTE.match(nombre or "") or _RE_SIMPLE.match(nombre or "")
    return f"com{int(coincidencia.group(1))}" if coincidencia else None


def es_comision(nombre: str) -> bool:
    return etiqueta(nombre) is not None


def regional_de(nombre: str) -> str | None:
    """`'R-Rosario'` -> `'Rosario'`; `None` si no es una regional."""
    coincidencia = _RE_REGIONAL.match(nombre or "")
    return coincidencia.group(1) if coincidencia else None


def clasificar(nombre: str) -> str:
    """`comision`, `regional` u `otro`. Lo que no se reconoce se informa, nunca se oculta."""
    if es_comision(nombre):
        return COMISION
    if regional_de(nombre) is not None:
        return REGIONAL
    return OTRO


def numero(etiqueta_comision: str) -> int:
    """`'com6'` -> `6`, para ordenar. `0` si no se puede leer (ordena primero y se nota)."""
    try:
        return int(str(etiqueta_comision)[3:])
    except (TypeError, ValueError):
        return 0
