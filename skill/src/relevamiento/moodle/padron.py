"""Padrón de una comisión: alumnos, docentes, relojes de acceso y elección del tutor.

Adaptado de tup-campus-navigator (MIT, © 2026 Juan Ignacio Sarmiento). Ver THIRD_PARTY_NOTICES.md

Se conservan tres reglas del original. Un matriculado sin roles cuenta como alumno (no se nombra
responsable a nadie por un campo vacío). Los dos relojes de acceso (`lastcourseaccess` de la
materia y `lastaccess` del campus) vienen en la misma respuesta y son distintos. Y la ausencia
del campo se preserva: «no vino» es `sin_dato`, nunca «nunca entró».
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from relevamiento.avisos import Aviso
from relevamiento.errores import ErrorMoodle, MoodleWSError
from relevamiento.moodle.cliente import MoodleClient
from relevamiento.util import a_entero


@dataclass(frozen=True)
class AlumnoPadron:
    moodle_user_id: int
    apellido: str
    nombres: str
    activo: bool
    # Epoch de Moodle; 0 = nunca; None = el campo no vino o no se pudo leer (sin_dato).
    acceso_materia: int | None
    acceso_campus: int | None


@dataclass(frozen=True)
class DocentePadron:
    moodle_user_id: int
    apellido: str
    nombres: str
    roles: tuple[str, ...]


@dataclass
class Padron:
    group_id: int
    alumnos: list[AlumnoPadron] = field(default_factory=list)
    docentes: list[DocentePadron] = field(default_factory=list)
    avisos: list[Aviso] = field(default_factory=list)


def _roles(usuario: Mapping[str, Any]) -> tuple[str, ...]:
    roles = usuario.get("roles") or []
    return tuple(str(r.get("shortname", "")) for r in roles if isinstance(r, Mapping))


def es_docente(usuario: Mapping[str, Any]) -> bool:
    """Docente es quien tiene algún rol y ninguno es `student`."""
    roles = _roles(usuario)
    return bool(roles) and "student" not in roles


def _acceso(usuario: Mapping[str, Any], clave: str) -> int | None:
    if clave not in usuario:
        return None
    marca = a_entero(usuario[clave])
    return None if marca is None else max(marca, 0)


def _alumno(usuario: Mapping[str, Any], activo: bool) -> AlumnoPadron:
    suspendido = bool(usuario.get("suspended"))
    return AlumnoPadron(
        moodle_user_id=int(usuario["id"]),
        apellido=str(usuario.get("lastname") or ""),
        nombres=str(usuario.get("firstname") or ""),
        activo=activo and not suspendido,
        acceso_materia=_acceso(usuario, "lastcourseaccess"),
        acceso_campus=_acceso(usuario, "lastaccess"),
    )


async def _matriculados(
    cliente: MoodleClient, course_id: int, group_id: int, solo_activos: bool
) -> list[Mapping[str, Any]]:
    carga = await cliente.llamar(
        "core_enrol_get_enrolled_users",
        {
            "courseid": course_id,
            "options": [
                {"name": "groupid", "value": group_id},
                {"name": "onlyactive", "value": solo_activos},
            ],
        },
    )
    if not isinstance(carga, list):
        raise ErrorMoodle("core_enrol_get_enrolled_users: la respuesta no es una lista")
    return [u for u in carga if isinstance(u, Mapping) and a_entero(u.get("id")) is not None]


async def leer_padron(cliente: MoodleClient, course_id: int, group_id: int) -> Padron:
    """Dos lecturas por comisión: activos y todos, para marcar a los suspendidos."""
    activos = await _matriculados(cliente, course_id, group_id, True)
    padron = Padron(group_id=group_id)
    completos: list[Mapping[str, Any]] | None
    try:
        completos = await _matriculados(cliente, course_id, group_id, False)
    except MoodleWSError as error:
        completos = None
        padron.avisos.append(
            Aviso(
                "padron_completo_no_leido",
                f"no se pudo leer el padrón sin filtrar ({error.errorcode}): "
                "todos los alumnos figuran activos",
                group_id=group_id,
            )
        )
    ids_activos = {int(u["id"]) for u in activos}
    for usuario in activos:
        if es_docente(usuario):
            padron.docentes.append(
                DocentePadron(
                    int(usuario["id"]),
                    str(usuario.get("lastname") or ""),
                    str(usuario.get("firstname") or ""),
                    _roles(usuario),
                )
            )
        else:
            padron.alumnos.append(_alumno(usuario, True))
    for usuario in completos or []:
        if int(usuario["id"]) not in ids_activos and not es_docente(usuario):
            padron.alumnos.append(_alumno(usuario, False))
    padron.alumnos.sort(key=lambda a: a.moodle_user_id)
    return padron


# -- elección del tutor ----------------------------------------------------------------------


@dataclass(frozen=True)
class EleccionDeTutor:
    """Rol de cada docente de una comisión y los avisos de la elección."""

    tutor: int | None
    roles: dict[int, str]
    avisos: list[Aviso]


def _prioridad_rol(roles: Sequence[str]) -> int:
    """0 para `teacher` a secas (rol de comisión), 1 para el resto. Solo desempata."""
    return 0 if "teacher" in roles and "editingteacher" not in roles else 1


def elegir_tutores(
    docentes_por_comision: Mapping[int, Sequence[DocentePadron]],
) -> dict[int, EleccionDeTutor]:
    """Modos materia y coordinación: el tutor es quien aparece en menos comisiones del curso.

    Quien aparece en varias es de cátedra (`profesor`). Los empates se resuelven por rol y luego
    por `userid`; si decide el rol el aviso lo marca como criterio débil. El tutor elegido
    conserva el rol `tutor` aunque cubra varias comisiones (si es el único docente del grupo, es
    el responsable); en ese caso el aviso lo dice.
    """
    alcance: dict[int, int] = {}
    for docentes in docentes_por_comision.values():
        for docente in docentes:
            alcance[docente.moodle_user_id] = alcance.get(docente.moodle_user_id, 0) + 1
    salida: dict[int, EleccionDeTutor] = {}
    for group_id, docentes in docentes_por_comision.items():
        avisos: list[Aviso] = []
        if not docentes:
            salida[group_id] = EleccionDeTutor(
                None,
                {},
                [Aviso("comision_sin_docente", "comisión sin docente asignado", group_id=group_id)],
            )
            continue
        orden = sorted(
            docentes,
            key=lambda d: (
                alcance[d.moodle_user_id],
                _prioridad_rol(d.roles),
                d.moodle_user_id,
            ),
        )
        tutor = orden[0]
        if len(orden) > 1 and (alcance[tutor.moodle_user_id] == alcance[orden[1].moodle_user_id]):
            avisos.append(
                Aviso(
                    "tutor_criterio_debil",
                    "varios docentes cubren la misma cantidad de comisiones: el tutor se eligió "
                    "por el rol, un criterio débil; verificalo antes de atribuirle trabajo",
                    group_id=group_id,
                )
            )
        elif alcance[tutor.moodle_user_id] > 1:
            avisos.append(
                Aviso(
                    "tutor_de_catedra",
                    "el único docente del grupo cubre varias comisiones: se lo toma como tutor",
                    group_id=group_id,
                )
            )
        roles: dict[int, str] = {}
        for docente in docentes:
            if docente is tutor:
                roles[docente.moodle_user_id] = "tutor"
            elif alcance[docente.moodle_user_id] > 1:
                roles[docente.moodle_user_id] = "profesor"
            else:
                roles[docente.moodle_user_id] = "otro"
        salida[group_id] = EleccionDeTutor(tutor.moodle_user_id, roles, avisos)
    return salida


def elegir_tutor_propio(
    docentes: Sequence[DocentePadron], group_id: int, userid: int
) -> EleccionDeTutor:
    """Modo tutor: el tutor es el propio usuario si es docente del grupo; el resto es `otro`."""
    if not docentes:
        return EleccionDeTutor(
            None,
            {},
            [Aviso("comision_sin_docente", "comisión sin docente asignado", group_id=group_id)],
        )
    ids = {d.moodle_user_id for d in docentes}
    if userid not in ids:
        return EleccionDeTutor(
            None,
            {d.moodle_user_id: "otro" for d in docentes},
            [
                Aviso(
                    "tutor_no_figura",
                    "el usuario no figura entre los docentes del grupo: ninguno lleva rol tutor",
                    group_id=group_id,
                )
            ],
        )
    return EleccionDeTutor(
        userid,
        {d.moodle_user_id: ("tutor" if d.moodle_user_id == userid else "otro") for d in docentes},
        [],
    )
