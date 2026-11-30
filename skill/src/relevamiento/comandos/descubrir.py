"""`descubrir`: qué cursos, comisiones y actividades ve el usuario en el campus.

Solo informa: no escribe nada en Moodle ni propone altas al catálogo (el alta la hace coordinación
desde el tablero). Las sugerencias de unidad y semana salen del título y son orientativas.
"""

from __future__ import annotations

import argparse
import asyncio
from collections.abc import Mapping
from typing import Any

from relevamiento.catalogo import Catalogo, leer_copia
from relevamiento.comandos.entorno import Entorno, imprimir_json
from relevamiento.config import CAMPUS, Configuracion
from relevamiento.errores import (
    CODIGO_OK,
    ErrorConfiguracion,
    ErrorRelevamiento,
    ErrorUso,
)
from relevamiento.moodle import grupos, titulos
from relevamiento.moodle.cliente import MoodleClient
from relevamiento.moodle.estructura import MODULOS_DEL_CONTRATO, ModuloCurso, leer_estructura
from relevamiento.util import a_entero, a_iso, limpiar_texto

NO_ESTA_EN_EL_CATALOGO = "no está en el catálogo: pedí a coordinación que lo cree antes de relevar"


def _actividad(modulo: ModuloCurso) -> dict[str, Any]:
    sugerencia = titulos.leer(modulo.titulo)
    return {
        "cmid": modulo.cmid,
        "modulo": modulo.modulo_contrato,
        "titulo": modulo.titulo,
        "seccion": modulo.seccion,
        "vence": a_iso(modulo.vence),
        "sugerencia": {
            "unidad": sugerencia.unidad,
            "semana": sugerencia.semana,
            "fuera_de_cadencia": sugerencia.fuera_de_cadencia,
        },
    }


async def _curso(
    cliente: MoodleClient,
    curso: Mapping[str, Any],
    con_actividades: bool,
    catalogo: Catalogo | None,
) -> dict[str, Any]:
    course_id = int(curso["id"])
    lista, modulos = await asyncio.gather(
        cliente.llamar("core_group_get_course_groups", {"courseid": course_id}),
        leer_estructura(cliente, course_id),
    )
    comisiones: list[dict[str, Any]] = []
    ignorados: list[str] = []
    for grupo in lista if isinstance(lista, list) else []:
        nombre = str(grupo.get("name") or "")
        if grupos.clasificar(nombre) == grupos.COMISION:
            comisiones.append(
                {
                    "group_id": a_entero(grupo.get("id")),
                    "nombre": nombre,
                    "etiqueta": grupos.etiqueta(nombre),
                }
            )
        else:
            ignorados.append(nombre)
    comisiones.sort(key=lambda c: (grupos.numero(c["etiqueta"] or ""), c["group_id"] or 0))
    calificables = [m for m in modulos if m.modname in MODULOS_DEL_CONTRATO]
    datos: dict[str, Any] = {
        "course_id": course_id,
        "nombre": limpiar_texto(curso.get("fullname")),
        "nombre_corto": limpiar_texto(curso.get("shortname")),
        "comisiones": comisiones,
        "grupos_ignorados": ignorados,
        "actividades_calificables": len(calificables),
        "en_catalogo": None
        if catalogo is None
        else catalogo.dictado(cliente.alias, course_id) is not None,
    }
    if con_actividades:
        datos["actividades"] = [_actividad(m) for m in calificables]
    return datos


async def _campus(
    config: Configuracion,
    entorno: Entorno,
    alias: str,
    curso: int | None,
    catalogo: Catalogo | None,
) -> dict[str, Any]:
    cliente = entorno.cliente_moodle(config, alias)
    try:
        userid = await cliente.userid()
        cursos = await cliente.llamar("core_enrol_get_users_courses", {"userid": userid})
        propios = [c for c in cursos if isinstance(c, Mapping)] if isinstance(cursos, list) else []
        if curso is not None:
            propios = [c for c in propios if a_entero(c.get("id")) == curso]
            if not propios:
                raise ErrorUso(f"el curso {curso} no está entre tus cursos en este campus")
        resultados = await asyncio.gather(
            *(_curso(cliente, c, curso is not None, catalogo) for c in propios)
        )
        return {"campus": alias, "cursos": list(resultados)}
    finally:
        await cliente.cerrar()


async def _catalogo(config: Configuracion, entorno: Entorno) -> tuple[Catalogo | None, str | None]:
    try:
        supabase = entorno.cliente_supabase(config)
    except ErrorRelevamiento as error:
        return None, str(error)
    try:
        return await supabase.catalogo(), None
    except ErrorRelevamiento as error:
        return None, str(error)
    finally:
        await supabase.cerrar()


def _imprimir(datos: Mapping[str, Any]) -> None:
    for campus in datos["campus"]:
        print(f"== {campus['campus']} ==")
        for curso in campus["cursos"]:
            print(f"Curso {curso['course_id']}: {curso['nombre']} ({curso['nombre_corto']})")
            if curso["en_catalogo"] is False:
                print(f"  {NO_ESTA_EN_EL_CATALOGO}")
            elif curso["en_catalogo"] is None:
                print("  catálogo: sin información (usá la red o ejecutá relevar con conexión)")
            etiquetas = ", ".join(
                f"{c['etiqueta']} ({c['group_id']}: {c['nombre']})" for c in curso["comisiones"]
            )
            print(f"  comisiones ({len(curso['comisiones'])}): {etiquetas or '-'}")
            if curso["grupos_ignorados"]:
                print(f"  grupos ignorados: {'; '.join(curso['grupos_ignorados'])}")
            print(f"  actividades calificables: {curso['actividades_calificables']}")
            for actividad in curso.get("actividades", []):
                sugerencia = actividad["sugerencia"]
                partes = []
                if sugerencia["unidad"] is not None:
                    partes.append(f"unidad {sugerencia['unidad']}")
                if sugerencia["semana"] is not None:
                    partes.append(f"semana {sugerencia['semana']}")
                if sugerencia["fuera_de_cadencia"]:
                    partes.append("fuera de cadencia")
                print(
                    f"    cmid {actividad['cmid']} [{actividad['modulo']}] {actividad['titulo']} "
                    f"| sección: {actividad['seccion'] or '-'} | vence: {actividad['vence'] or '-'}"
                    f" | sugerencia: {', '.join(partes) or '-'}"
                )


def ejecutar(args: argparse.Namespace, entorno: Entorno) -> int:
    try:
        config = Configuracion.cargar()
        alias_posibles = [args.campus] if args.campus else config.campus_configurados()
        if not alias_posibles:
            raise ErrorConfiguracion("No hay ningún campus con credenciales de Moodle cargadas.")
        catalogo: Catalogo | None = None
        if not args.sin_red:
            catalogo, _ = asyncio.run(_catalogo(config, entorno))
        if catalogo is None:
            try:
                catalogo = leer_copia(config.ruta_catalogo)
            except ErrorRelevamiento:
                catalogo = None

        async def todos() -> list[dict[str, Any]]:
            return [await _campus(config, entorno, a, args.curso, catalogo) for a in alias_posibles]

        datos = {"campus": asyncio.run(todos())}
    except ErrorRelevamiento as error:
        print(str(error))
        return error.codigo_salida
    if args.json:
        imprimir_json(datos)
    else:
        _imprimir(datos)
    return CODIGO_OK


def registrar_comando(sub: argparse._SubParsersAction[Any]) -> None:
    parser = sub.add_parser("descubrir", help="lista cursos, comisiones y actividades visibles")
    parser.add_argument("--curso", type=int, help="detalla las actividades de un curso")
    parser.add_argument("--campus", choices=sorted(CAMPUS))
    parser.add_argument("--sin-red", action="store_true", help="no consulta Supabase")
    parser.add_argument("--json", action="store_true", help="salida legible por máquina")
    parser.set_defaults(ejecutar=ejecutar)
