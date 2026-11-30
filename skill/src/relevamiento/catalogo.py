"""Catálogo de lo que se releva: dictados, comisiones y actividades, leído de Supabase.

El catálogo lo administra coordinación en el tablero; la skill solo lo lee con el JWT del usuario,
de modo que la RLS limita el resultado a su alcance. La copia local `catalogo.json` no contiene
datos personales (ni siquiera el nombre del perfil).
"""

from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from relevamiento.errores import ErrorConfiguracion, ErrorUso
from relevamiento.util import a_entero

VERSION_COPIA = 1

SELECCION_DICTADOS = (
    "moodle_course_id,nombre_curso,estado,"
    "materia(codigo,carrera(codigo)),periodo(codigo),campus!inner(alias),"
    "comision(moodle_group_id,nombre,estado),actividad(cmid,incluida)"
)


@dataclass(frozen=True)
class ComisionCatalogo:
    group_id: int
    nombre: str


@dataclass
class DictadoCatalogo:
    campus_alias: str
    course_id: int
    nombre_curso: str
    materia_codigo: str
    periodo: str
    carrera_codigo: str | None
    comisiones: list[ComisionCatalogo] = field(default_factory=list)
    actividades: dict[int, bool] = field(default_factory=dict)  # cmid -> incluida

    @property
    def incluidas(self) -> frozenset[int]:
        return frozenset(c for c, incluida in self.actividades.items() if incluida)

    @property
    def catalogadas(self) -> frozenset[int]:
        return frozenset(self.actividades)

    def comision(self, group_id: int) -> ComisionCatalogo | None:
        return next((c for c in self.comisiones if c.group_id == group_id), None)


@dataclass
class Catalogo:
    rol: str | None = None
    dictados: list[DictadoCatalogo] = field(default_factory=list)

    def dictado(self, campus_alias: str, course_id: int) -> DictadoCatalogo | None:
        return next(
            (
                d
                for d in self.dictados
                if d.campus_alias == campus_alias and d.course_id == course_id
            ),
            None,
        )

    def del_campus(self, campus_alias: str) -> list[DictadoCatalogo]:
        return [d for d in self.dictados if d.campus_alias == campus_alias]


def interpretar(filas: object, rol: str | None) -> Catalogo:
    """Convierte la respuesta de PostgREST (dictados con recursos embebidos) en un catálogo."""
    catalogo = Catalogo(rol=rol)
    for fila in filas if isinstance(filas, list) else []:
        if not isinstance(fila, Mapping) or fila.get("estado", "activo") != "activo":
            continue
        course_id = a_entero(fila.get("moodle_course_id"))
        campus = fila.get("campus")
        materia = fila.get("materia")
        periodo = fila.get("periodo")
        if (
            course_id is None
            or not isinstance(campus, Mapping)
            or not isinstance(materia, Mapping)
            or not isinstance(periodo, Mapping)
        ):
            continue
        carrera = materia.get("carrera")
        dictado = DictadoCatalogo(
            campus_alias=str(campus.get("alias")),
            course_id=course_id,
            nombre_curso=str(fila.get("nombre_curso") or ""),
            materia_codigo=str(materia.get("codigo")),
            periodo=str(periodo.get("codigo")),
            carrera_codigo=str(carrera["codigo"])
            if isinstance(carrera, Mapping) and carrera.get("codigo")
            else None,
        )
        for comision in fila.get("comision") or []:
            group_id = a_entero(comision.get("moodle_group_id"))
            if group_id is not None and comision.get("estado", "activa") == "activa":
                dictado.comisiones.append(ComisionCatalogo(group_id, str(comision.get("nombre"))))
        for actividad in fila.get("actividad") or []:
            cmid = a_entero(actividad.get("cmid"))
            if cmid is not None:
                dictado.actividades[cmid] = bool(actividad.get("incluida"))
        catalogo.dictados.append(dictado)
    catalogo.dictados.sort(key=lambda d: (d.campus_alias, d.course_id))
    return catalogo


def a_json(catalogo: Catalogo) -> dict[str, Any]:
    return {
        "version": VERSION_COPIA,
        "rol": catalogo.rol,
        "dictados": [
            {
                "campus_alias": d.campus_alias,
                "course_id": d.course_id,
                "nombre_curso": d.nombre_curso,
                "materia_codigo": d.materia_codigo,
                "periodo": d.periodo,
                "carrera_codigo": d.carrera_codigo,
                "comisiones": [{"group_id": c.group_id, "nombre": c.nombre} for c in d.comisiones],
                "actividades": [
                    {"cmid": cmid, "incluida": incluida}
                    for cmid, incluida in sorted(d.actividades.items())
                ],
            }
            for d in catalogo.dictados
        ],
    }


def de_json(carga: object) -> Catalogo:
    if not isinstance(carga, Mapping) or carga.get("version") != VERSION_COPIA:
        raise ErrorConfiguracion("La copia local del catálogo no tiene un formato conocido.")
    catalogo = Catalogo(rol=carga.get("rol"))
    for d in carga.get("dictados") or []:
        dictado = DictadoCatalogo(
            campus_alias=d["campus_alias"],
            course_id=int(d["course_id"]),
            nombre_curso=d["nombre_curso"],
            materia_codigo=d["materia_codigo"],
            periodo=d["periodo"],
            carrera_codigo=d.get("carrera_codigo"),
            comisiones=[ComisionCatalogo(int(c["group_id"]), c["nombre"]) for c in d["comisiones"]],
            actividades={int(a["cmid"]): bool(a["incluida"]) for a in d["actividades"]},
        )
        catalogo.dictados.append(dictado)
    return catalogo


def guardar_copia(ruta: Path, catalogo: Catalogo) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(a_json(catalogo), ensure_ascii=False, indent=2)
    ruta.write_text(texto + "\n", encoding="utf-8", newline="\n")


def leer_copia(ruta: Path) -> Catalogo:
    if not ruta.is_file():
        raise ErrorUso("sin catálogo local: ejecutá relevar una vez con conexión")
    try:
        return de_json(json.loads(ruta.read_text(encoding="utf-8")))
    except (ValueError, KeyError, TypeError) as error:
        raise ErrorConfiguracion(
            "La copia local del catálogo está dañada: ejecutá relevar una vez con conexión."
        ) from error
