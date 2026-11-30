"""Lectura de un dictado completo: orquesta las llamadas a Moodle y arma un snapshot por comisión.

Presupuesto de llamadas por curso: `core_webservice_get_site_info`, `core_enrol_get_users_courses`,
`core_group_get_course_groups`, `core_course_get_contents`, `mod_assign_get_assignments` y, en modo
tutor, `core_group_get_course_user_groups` (6 como máximo); `ceil(tareas / 10)` de entregas y de
calificaciones; y por comisión dos padrones y un calificador. Una comisión que falla queda fuera
del resultado y figura en el informe con su `group_id`: no frena a las demás.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from relevamiento import __version__
from relevamiento.avisos import Aviso
from relevamiento.catalogo import ComisionCatalogo, DictadoCatalogo
from relevamiento.errores import ErrorMoodle, ErrorUso, MoodleWSError
from relevamiento.mapeo import (
    ActividadesDelDictado,
    ContextoDictado,
    DatosComision,
    ErrorPermisos,
    SnapshotArmado,
    armar_snapshot,
    construir_actividades,
)
from relevamiento.moodle import grupos
from relevamiento.moodle.calificador import Calificador, leer_calificador
from relevamiento.moodle.cliente import MoodleClient
from relevamiento.moodle.entregas import leer_calificaciones, leer_entregas
from relevamiento.moodle.estructura import ModuloCurso, leer_estructura
from relevamiento.moodle.padron import (
    DocentePadron,
    EleccionDeTutor,
    Padron,
    elegir_tutor_propio,
    elegir_tutores,
    leer_padron,
)
from relevamiento.util import a_entero, iso

HERRAMIENTA = f"relevamiento-seguimiento {__version__}"


@dataclass
class ComisionLeida:
    group_id: int
    nombre: str
    snapshot: SnapshotArmado


@dataclass
class ResultadoDictado:
    dictado: DictadoCatalogo
    campus_alias: str
    modo: str
    fecha_corte: datetime
    comisiones: list[ComisionLeida] = field(default_factory=list)
    fallidas: list[dict[str, Any]] = field(default_factory=list)
    grupos_ignorados: list[str] = field(default_factory=list)
    sin_docente: list[int] = field(default_factory=list)
    no_catalogadas: list[str] = field(default_factory=list)
    avisos: list[Aviso] = field(default_factory=list)
    observadas: dict[int, dict[int, str]] = field(default_factory=dict)
    llamadas: int = 0

    def informe(self) -> dict[str, Any]:
        """Resumen sin nombres de alumnos ni identificadores de usuarios."""
        avisos = [*self.avisos]
        for comision in self.comisiones:
            avisos.extend(comision.snapshot.avisos)
        return {
            "campus": self.campus_alias,
            "modo": self.modo,
            "curso": {
                "course_id": self.dictado.course_id,
                "nombre": self.dictado.nombre_curso,
                "materia": self.dictado.materia_codigo,
                "periodo": self.dictado.periodo,
            },
            "fecha_corte": iso(self.fecha_corte),
            "comisiones": [
                {
                    "group_id": c.group_id,
                    "nombre": c.nombre,
                    **c.snapshot.resumen.como_dict(),
                }
                for c in self.comisiones
            ],
            "comisiones_fallidas": self.fallidas,
            "grupos_ignorados": self.grupos_ignorados,
            "comisiones_sin_docente": self.sin_docente,
            "comisiones_no_catalogadas": self.no_catalogadas,
            "avisos": [a.como_dict() for a in avisos],
            "llamadas_a_moodle": self.llamadas,
        }


def _codigo_de_error(error: Exception) -> str:
    if isinstance(error, MoodleWSError):
        return error.errorcode or "error_de_moodle"
    if isinstance(error, ErrorPermisos):
        return "acceso_materia_ausente"
    return type(error).__name__


@dataclass
class _LecturaComision:
    group_id: int
    nombre: str
    padron: Padron
    calificador: Calificador


async def _leer_comision(
    cliente: MoodleClient, course_id: int, comision: ComisionCatalogo
) -> _LecturaComision:
    padron, calificador = await asyncio.gather(
        leer_padron(cliente, course_id, comision.group_id),
        leer_calificador(cliente, course_id, comision.group_id),
    )
    if padron.alumnos and not calificador.por_usuario:
        raise MoodleWSError(
            "gradereport_user_get_grade_items",
            "calificador_vacio",
            "el calificador no devolvió notas para ningún alumno (posible falta de permiso)",
        )
    return _LecturaComision(comision.group_id, comision.nombre, padron, calificador)


async def _mis_grupos(cliente: MoodleClient, course_id: int) -> set[int] | None:
    """Grupos del propio usuario; `None` si el servicio no está habilitado en el campus."""
    try:
        carga = await cliente.llamar(
            "core_group_get_course_user_groups",
            {"courseid": course_id, "userid": await cliente.userid()},
        )
    except MoodleWSError:
        return None
    ids = {
        a_entero(g.get("id"))
        for g in (carga.get("groups") if isinstance(carga, Mapping) else None) or []
        if isinstance(g, Mapping)
    }
    return {i for i in ids if i is not None}


def _contexto(
    dictado: DictadoCatalogo,
    cliente: MoodleClient,
    url: str,
    modo: str,
    fecha_corte: datetime,
    nombre_curso: str,
) -> ContextoDictado:
    return ContextoDictado(
        campus_alias=cliente.alias,
        campus_url=url,
        course_id=dictado.course_id,
        nombre_curso=nombre_curso or dictado.nombre_curso,
        materia_codigo=dictado.materia_codigo,
        periodo=dictado.periodo,
        carrera_codigo=dictado.carrera_codigo,
        modo=modo,
        herramienta=HERRAMIENTA,
        fecha_corte=fecha_corte,
        incluidas=dictado.incluidas,
        catalogadas=dictado.catalogadas,
    )


async def relevar_dictado(
    cliente: MoodleClient,
    url_campus: str,
    dictado: DictadoCatalogo,
    *,
    modo: str,
    ahora: Callable[[], datetime],
    solo_grupos: set[int] | None = None,
    escalas_guardadas: Mapping[str, Mapping[str, str]] | None = None,
) -> ResultadoDictado:
    """Relevamiento de un dictado: un snapshot por comisión del catálogo que Moodle muestra."""
    fecha_corte = ahora()
    llamadas_iniciales = cliente.llamadas
    resultado = ResultadoDictado(dictado, cliente.alias, modo, fecha_corte)
    userid = await cliente.userid()
    cursos = await cliente.llamar("core_enrol_get_users_courses", {"userid": userid})
    cursos_propios = (
        {a_entero(c.get("id")): c for c in cursos if isinstance(c, Mapping)}
        if isinstance(cursos, list)
        else {}
    )
    curso = cursos_propios.get(dictado.course_id)
    if curso is None:
        raise ErrorUso(f"el curso {dictado.course_id} no está entre tus cursos en este campus")
    grupos_moodle, modulos = await asyncio.gather(
        cliente.llamar("core_group_get_course_groups", {"courseid": dictado.course_id}),
        leer_estructura(cliente, dictado.course_id),
    )
    comisiones_moodle: dict[int, str] = {}
    for grupo in (
        grupos_moodle.get("groups", [])
        if isinstance(grupos_moodle, Mapping)
        else (grupos_moodle or [])
    ):
        gid = a_entero(grupo.get("id")) if isinstance(grupo, Mapping) else None
        nombre = str(grupo.get("name") or "") if isinstance(grupo, Mapping) else ""
        if gid is None:
            continue
        if grupos.clasificar(nombre) == grupos.COMISION:
            comisiones_moodle[gid] = nombre
        else:
            resultado.grupos_ignorados.append(nombre)

    candidatas = set(comisiones_moodle)
    # Sin `core_group_get_course_user_groups` (servicio no habilitado) el modo tutor lee los
    # padrones de los grupos catalogados y se queda con aquellos donde figura como docente.
    por_padron = False
    if solo_grupos is None and modo == "tutor":
        propios = await _mis_grupos(cliente, dictado.course_id)
        if propios is not None:
            candidatas &= propios
        else:
            por_padron = True
    elif solo_grupos is not None:
        candidatas &= solo_grupos
    catalogadas = {c.group_id: c for c in dictado.comisiones}
    for gid in sorted(candidatas - catalogadas.keys()):
        if solo_grupos is None and not por_padron:
            resultado.no_catalogadas.append(comisiones_moodle[gid])
    for gid in sorted(catalogadas.keys() - comisiones_moodle.keys()):
        if solo_grupos is None or gid in solo_grupos:
            resultado.avisos.append(
                Aviso(
                    "comision_catalogada_inexistente",
                    "el catálogo tiene una comisión que el aula no muestra: no se relevó",
                    group_id=gid,
                )
            )
    objetivo = [
        ComisionCatalogo(gid, comisiones_moodle[gid])
        for gid in sorted(candidatas & catalogadas.keys())
    ]
    objetivo.sort(key=lambda c: (grupos.numero(grupos.etiqueta(c.nombre) or ""), c.group_id))
    for nombre in resultado.no_catalogadas:
        resultado.avisos.append(
            Aviso("comision_no_catalogada", f"comisión no catalogada: {nombre} (no se relevó)")
        )

    lecturas = await asyncio.gather(
        *(_leer_comision(cliente, dictado.course_id, c) for c in objetivo), return_exceptions=True
    )
    leidas: list[_LecturaComision] = []
    for comision, lectura in zip(objetivo, lecturas, strict=True):
        if isinstance(lectura, ErrorMoodle):
            resultado.fallidas.append(
                {
                    "group_id": comision.group_id,
                    "nombre": comision.nombre,
                    "error": _codigo_de_error(lectura),
                }
            )
        elif isinstance(lectura, BaseException):
            raise lectura
        elif por_padron and userid not in {d.moodle_user_id for d in lectura.padron.docentes}:
            continue  # no es una comisión del usuario
        else:
            leidas.append(lectura)

    contexto = _contexto(
        dictado, cliente, url_campus, modo, fecha_corte, str(curso.get("fullname") or "")
    )
    tareas = [m.assign_id for m in modulos if _es_tarea_incluida(m, contexto)]
    entregas: Mapping[int, Mapping[int, Any]] = {}
    calificaciones: Mapping[int, Mapping[int, Any]] = {}
    if leidas and tareas:
        entregas, calificaciones = await asyncio.gather(
            leer_entregas(cliente, [t for t in tareas if t is not None]),
            leer_calificaciones(cliente, [t for t in tareas if t is not None]),
        )
    actividades: ActividadesDelDictado = construir_actividades(
        contexto, modulos, [lec.calificador for lec in leidas], (escalas_guardadas or {})
    )
    resultado.avisos.extend(actividades.avisos)
    resultado.observadas = actividades.observadas

    docentes: dict[int, list[DocentePadron]] = {lec.group_id: lec.padron.docentes for lec in leidas}
    elecciones: dict[int, EleccionDeTutor] = (
        {gid: elegir_tutor_propio(docs, gid, userid) for gid, docs in docentes.items()}
        if modo == "tutor"
        else elegir_tutores(docentes)
    )
    generado_en = ahora()
    for lectura in leidas:
        eleccion = elecciones[lectura.group_id]
        if not lectura.padron.docentes:
            resultado.sin_docente.append(lectura.group_id)
        datos = DatosComision(
            lectura.group_id,
            lectura.nombre,
            lectura.padron,
            eleccion,
            lectura.calificador,
            entregas,
            calificaciones,
        )
        try:
            armado = armar_snapshot(contexto, actividades, datos, generado_en)
        except ErrorPermisos as error:
            resultado.fallidas.append(
                {
                    "group_id": lectura.group_id,
                    "nombre": lectura.nombre,
                    "error": _codigo_de_error(error),
                }
            )
            continue
        resultado.comisiones.append(ComisionLeida(lectura.group_id, lectura.nombre, armado))
    resultado.llamadas = cliente.llamadas - llamadas_iniciales
    return resultado


def _es_tarea_incluida(modulo: ModuloCurso, contexto: ContextoDictado) -> bool:
    return modulo.es_tarea and modulo.assign_id is not None and modulo.cmid in contexto.incluidas
