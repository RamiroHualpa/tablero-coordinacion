"""Definición de las escalas, armada por texto observado y no por una tabla de índices.

Las funciones de lectura permitidas no devuelven la definición de una escala. Se arma con las
parejas (posición, texto) que el campus mostró para algún alumno de la corrida y se completa con
un caché local por campus y `scaleid`. Una posición nunca observada lleva `Valor N` y un aviso.

La posición se informa tal como la dio Moodle: las escalas del campus pueden estar invertidas
(en la 5, la posición 1 es «Aprobado») y quien interpreta el resultado lo hace por el texto.
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

Cache = dict[str, dict[str, dict[str, str]]]  # campus -> scaleid -> {posición: texto}

MINIMO_DE_VALORES = 2


@dataclass(frozen=True)
class EscalaArmada:
    nombre: str
    valores: list[str]
    faltantes: list[int]  # posiciones (desde 1) sin texto observado


def cargar_cache(ruta: Path) -> Cache:
    try:
        carga = json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    cache: Cache = {}
    if isinstance(carga, Mapping):
        for campus, escalas in carga.items():
            if isinstance(escalas, Mapping):
                cache[str(campus)] = {
                    str(sid): {str(p): str(t) for p, t in posiciones.items() if t}
                    for sid, posiciones in escalas.items()
                    if isinstance(posiciones, Mapping)
                }
    return cache


def guardar_cache(ruta: Path, cache: Cache) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(cache, ensure_ascii=False, indent=2, sort_keys=True)
    ruta.write_text(texto + "\n", encoding="utf-8", newline="\n")


def fusionar(cache: Cache, campus: str, observadas: Mapping[int, Mapping[int, str]]) -> Cache:
    """Suma lo observado al caché (lo observado hoy pisa lo guardado)."""
    nuevo: Cache = {c: {s: dict(p) for s, p in e.items()} for c, e in cache.items()}
    destino = nuevo.setdefault(campus, {})
    for scaleid, posiciones in observadas.items():
        guardadas = destino.setdefault(str(scaleid), {})
        for posicion, texto in posiciones.items():
            guardadas[str(posicion)] = texto
    return nuevo


def armar(
    scaleid: int,
    cantidad: int | None,
    observadas: Mapping[int, str],
    guardadas: Mapping[str, str],
) -> EscalaArmada:
    """`cantidad` es `grademax` (nº de valores); si falta se toma la mayor posición conocida."""
    conocidas = {int(p): t for p, t in guardadas.items() if p.isdigit()}
    conocidas.update(observadas)
    total = int(cantidad) if cantidad else max([*conocidas, MINIMO_DE_VALORES])
    total = max(total, MINIMO_DE_VALORES)
    valores: list[str] = []
    faltantes: list[int] = []
    for posicion in range(1, total + 1):
        texto = conocidas.get(posicion)
        if texto:
            valores.append(texto)
        else:
            valores.append(f"Valor {posicion}")
            faltantes.append(posicion)
    return EscalaArmada(f"escala-{scaleid}", valores, faltantes)
