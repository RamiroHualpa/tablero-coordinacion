"""Estructura de un curso: módulos, secciones y tareas, listas para convertirse en actividades.

Una actividad se identifica por su `cmid` (el `id` del módulo en `core_course_get_contents`),
nunca por el `instance`: el `cmid` es el que usa el calificador y el que el contrato espera.
"""

from __future__ import annotations

import asyncio
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from relevamiento.moodle.cliente import MoodleClient
from relevamiento.util import a_entero, limpiar_texto

MODULOS_DEL_CONTRATO = frozenset({"assign", "quiz", "forum", "lesson", "workshop"})
_DATAIDS_DE_CIERRE = ("timeclose", "duedate")


@dataclass(frozen=True)
class ModuloCurso:
    """Un módulo del curso, en el orden en que aparece."""

    cmid: int
    modname: str
    titulo: str
    seccion: str | None
    visible: bool
    vence: int | None  # epoch; None si no hay fecha
    assign_id: int | None = None  # id de la instancia de la tarea
    grade: object = None  # `grade` de la tarea: > 0 puntos, < 0 escala, otro = ilegible

    @property
    def es_tarea(self) -> bool:
        return self.modname == "assign"

    @property
    def modulo_contrato(self) -> str:
        return self.modname if self.modname in MODULOS_DEL_CONTRATO else "otro"


def _fecha_de_cierre(modulo: Mapping[str, Any]) -> int | None:
    for fecha in modulo.get("dates") or []:
        if isinstance(fecha, Mapping) and fecha.get("dataid") in _DATAIDS_DE_CIERRE:
            marca = a_entero(fecha.get("timestamp"))
            if marca is not None and marca > 0:
                return marca
    return None


def interpretar(contenidos: object, asignaciones: object, course_id: int) -> list[ModuloCurso]:
    """Une `core_course_get_contents` con `mod_assign_get_assignments` (función pura)."""
    tareas: dict[int, Mapping[str, Any]] = {}
    cursos = asignaciones.get("courses") if isinstance(asignaciones, Mapping) else None
    for curso in cursos or []:
        if isinstance(curso, Mapping) and a_entero(curso.get("id")) == course_id:
            for tarea in curso.get("assignments") or []:
                cmid = a_entero(tarea.get("cmid")) if isinstance(tarea, Mapping) else None
                if cmid is not None:
                    tareas[cmid] = tarea
    salida: list[ModuloCurso] = []
    for seccion in contenidos if isinstance(contenidos, list) else []:
        if not isinstance(seccion, Mapping):
            continue
        nombre_seccion = limpiar_texto(seccion.get("name")) or None
        for modulo in seccion.get("modules") or []:
            if not isinstance(modulo, Mapping):
                continue
            cmid = a_entero(modulo.get("id"))
            if cmid is None:
                continue
            modname = str(modulo.get("modname") or "")
            tarea = tareas.get(cmid) if modname == "assign" else None
            vence = None
            if tarea is not None:
                marca = a_entero(tarea.get("duedate"))
                vence = marca if marca is not None and marca > 0 else None
            if vence is None:
                vence = _fecha_de_cierre(modulo)
            salida.append(
                ModuloCurso(
                    cmid=cmid,
                    modname=modname,
                    titulo=limpiar_texto(modulo.get("name")),
                    seccion=nombre_seccion,
                    visible=bool(modulo.get("visible", 1)),
                    vence=vence,
                    assign_id=a_entero(tarea.get("id")) if tarea is not None else None,
                    grade=tarea.get("grade") if tarea is not None else None,
                )
            )
    return salida


async def leer_estructura(cliente: MoodleClient, course_id: int) -> list[ModuloCurso]:
    """Dos llamadas por curso: contenidos y tareas."""
    contenidos, asignaciones = await asyncio.gather(
        cliente.llamar("core_course_get_contents", {"courseid": course_id}),
        cliente.llamar("mod_assign_get_assignments", {"courseids": [course_id]}),
    )
    return interpretar(contenidos, asignaciones, course_id)
