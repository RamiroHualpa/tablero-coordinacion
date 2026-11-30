"""Entregas y calificaciones de tareas, leídas por lotes para todo el curso.

Adaptado de tup-campus-navigator (MIT, © 2026 Juan Ignacio Sarmiento). Ver THIRD_PARTY_NOTICES.md

Reglas heredadas del original:
- `get_submissions` devuelve también los registros `status: "new"` (el alumno abrió la tarea y no
  entregó): solo `submitted` es una entrega.
- `mod_assign_get_grades` informa `-1` (`"-1.00000"`) cuando no hay calificación: es «sin
  calificar», nunca una nota.
- Los dos servicios aceptan una lista de tareas y devuelven todo el curso; se cruzan con el padrón
  por `userid`.
"""

from __future__ import annotations

import asyncio
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from relevamiento.moodle.cliente import MoodleClient
from relevamiento.util import a_decimal, a_entero

TAMANO_DE_LOTE = 10


@dataclass(frozen=True)
class Entrega:
    estado: str  # submitted, draft, new, reopened...
    modificada: int | None  # epoch
    estado_de_calificacion: str | None  # `gradingstatus`; None si no vino


@dataclass(frozen=True)
class Calificacion:
    valor: float | None  # None = sin calificar (-1 o ausente)
    modificada: int | None


def en_lotes(items: Sequence[int], tamano: int = TAMANO_DE_LOTE) -> list[list[int]]:
    return [list(items[i : i + tamano]) for i in range(0, len(items), tamano)]


def interpretar_entregas(carga: object) -> dict[int, dict[int, Entrega]]:
    """{assign_id: {userid: Entrega}}; si hay varios intentos queda el más reciente."""
    salida: dict[int, dict[int, Entrega]] = {}
    tareas = carga.get("assignments") if isinstance(carga, Mapping) else None
    for tarea in tareas or []:
        assign_id = a_entero(tarea.get("assignmentid")) if isinstance(tarea, Mapping) else None
        if assign_id is None:
            continue
        por_usuario: dict[int, tuple[int, Entrega]] = {}
        for fila in tarea.get("submissions") or []:
            userid = a_entero(fila.get("userid")) if isinstance(fila, Mapping) else None
            if userid is None:
                continue
            estado_calif = fila.get("gradingstatus")
            entrega = Entrega(
                estado=str(fila.get("status") or ""),
                modificada=a_entero(fila.get("timemodified")),
                estado_de_calificacion=str(estado_calif) if estado_calif else None,
            )
            intento = a_entero(fila.get("attemptnumber")) or 0
            previo = por_usuario.get(userid)
            if previo is None or intento >= previo[0]:
                por_usuario[userid] = (intento, entrega)
        salida[assign_id] = {u: e for u, (_, e) in por_usuario.items()}
    return salida


def interpretar_calificaciones(carga: object) -> dict[int, dict[int, Calificacion]]:
    """{assign_id: {userid: Calificacion}}; queda la fila de `timemodified` más reciente."""
    salida: dict[int, dict[int, Calificacion]] = {}
    tareas = carga.get("assignments") if isinstance(carga, Mapping) else None
    for tarea in tareas or []:
        assign_id = a_entero(tarea.get("assignmentid")) if isinstance(tarea, Mapping) else None
        if assign_id is None:
            continue
        por_usuario: dict[int, Calificacion] = {}
        for fila in tarea.get("grades") or []:
            userid = a_entero(fila.get("userid")) if isinstance(fila, Mapping) else None
            if userid is None:
                continue
            valor = a_decimal(fila.get("grade"))
            if valor is not None and valor < 0:
                valor = None
            nueva = Calificacion(valor, a_entero(fila.get("timemodified")))
            previa = por_usuario.get(userid)
            if previa is None or (nueva.modificada or 0) >= (previa.modificada or 0):
                por_usuario[userid] = nueva
        salida[assign_id] = por_usuario
    return salida


async def _lotes(cliente: MoodleClient, funcion: str, assign_ids: Sequence[int]) -> list[Any]:
    return list(
        await asyncio.gather(
            *(cliente.llamar(funcion, {"assignmentids": lote}) for lote in en_lotes(assign_ids))
        )
    )


async def leer_entregas(
    cliente: MoodleClient, assign_ids: Sequence[int]
) -> dict[int, dict[int, Entrega]]:
    salida: dict[int, dict[int, Entrega]] = {}
    for carga in await _lotes(cliente, "mod_assign_get_submissions", assign_ids):
        salida.update(interpretar_entregas(carga))
    return salida


async def leer_calificaciones(
    cliente: MoodleClient, assign_ids: Sequence[int]
) -> dict[int, dict[int, Calificacion]]:
    salida: dict[int, dict[int, Calificacion]] = {}
    for carga in await _lotes(cliente, "mod_assign_get_grades", assign_ids):
        salida.update(interpretar_calificaciones(carga))
    return salida
