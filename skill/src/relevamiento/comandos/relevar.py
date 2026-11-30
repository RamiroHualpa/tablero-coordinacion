"""`relevar`: lee Moodle, arma un snapshot por comisión, lo valida, lo guarda y lo sube si se pide.

Alcances (mutuamente excluyentes): `--comision` (modo tutor), `--curso` (modo materia) y `--todo`
(modo coordinación). Sin ninguno, el alcance sale del rol del perfil en Supabase. Lo que se
relevaba lo define el catálogo del tablero, no un archivo local.
"""

from __future__ import annotations

import argparse
import asyncio
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from relevamiento.catalogo import (
    Catalogo,
    DictadoCatalogo,
    guardar_copia,
    leer_copia,
)
from relevamiento.comandos.entorno import Entorno, imprimir_json
from relevamiento.comandos.subir import imprimir_resumen, subir_archivos
from relevamiento.config import CAMPUS, Configuracion
from relevamiento.errores import (
    CODIGO_INVALIDO,
    CODIGO_OK,
    CODIGO_RED,
    ErrorCredencialesSupabase,
    ErrorMoodle,
    ErrorRelevamiento,
    ErrorSupabase,
    ErrorUso,
)
from relevamiento.lectura import ResultadoDictado, relevar_dictado
from relevamiento.moodle.escalas import cargar_cache, fusionar, guardar_cache
from relevamiento.salidas import (
    ArchivoLocal,
    carpeta_del_dia,
    guardar_informe,
    guardar_snapshot,
    listar_archivos,
)
from relevamiento.util import iso
from relevamiento.validacion import validar_documento

MODO_POR_ROL = {
    "tutor": "tutor",
    "coordinacion_materia": "materia",
    "coordinacion_carrera": "coordinacion",
    "admin": "coordinacion",
}


@dataclass(frozen=True)
class Objetivo:
    campus: str
    dictado: DictadoCatalogo
    modo: str
    solo_grupos: frozenset[int] | None = None
    explicito: bool = False


def resolver_objetivos(
    args: argparse.Namespace, catalogo: Catalogo, campus_validos: Sequence[str]
) -> list[Objetivo]:
    """Traduce las opciones (o el rol del perfil) a la lista de dictados a relevar."""
    if args.todo and (args.curso is not None or args.comision is not None):
        raise ErrorUso("--comision, --curso y --todo son excluyentes entre sí")
    dictados = [d for d in catalogo.dictados if d.campus_alias in campus_validos]
    if args.comision is not None:
        texto = str(args.comision)
        encontrados = [
            (d, c)
            for d in dictados
            if args.curso is None or d.course_id == args.curso
            for c in d.comisiones
            if c.nombre == texto or (texto.isdigit() and c.group_id == int(texto))
        ]
        if not encontrados:
            raise ErrorUso(
                f"comisión no catalogada: {texto} (no se relevó). "
                "Pedí a coordinación que la cargue en el catálogo."
            )
        if len({(d.campus_alias, d.course_id) for d, _ in encontrados}) > 1:
            raise ErrorUso("la comisión figura en más de un curso: indicá --curso y --campus")
        dictado, comision = encontrados[0]
        return [
            Objetivo(dictado.campus_alias, dictado, "tutor", frozenset({comision.group_id}), True)
        ]
    if args.curso is not None:
        propios = [d for d in dictados if d.course_id == args.curso]
        if not propios:
            raise ErrorUso(
                f"el curso {args.curso} no está en el catálogo: pedí el alta a coordinación"
            )
        if len(propios) > 1:
            raise ErrorUso("el curso figura en más de un campus: indicá --campus")
        return [Objetivo(propios[0].campus_alias, propios[0], "materia", None, True)]
    if args.todo:
        return [Objetivo(d.campus_alias, d, "coordinacion") for d in dictados]
    modo = MODO_POR_ROL.get(catalogo.rol or "")
    if modo is None:
        raise ErrorUso(
            "tu perfil no tiene un rol que permita relevar: pedí a coordinación que lo revise"
        )
    return [Objetivo(d.campus_alias, d, modo) for d in dictados]


async def _cargar_catalogo(
    config: Configuracion, entorno: Entorno, sin_red: bool, notas: list[str]
) -> tuple[Catalogo, str]:
    if sin_red:
        return leer_copia(config.ruta_catalogo), "copia local"
    supabase = entorno.cliente_supabase(config)
    try:
        catalogo = await supabase.catalogo()
    except ErrorCredencialesSupabase:
        raise
    except ErrorSupabase as error:
        if not config.ruta_catalogo.is_file():
            raise
        notas.append(f"sin conexión con Supabase ({error}): se usa la copia local del catálogo")
        return leer_copia(config.ruta_catalogo), "copia local"
    finally:
        await supabase.cerrar()
    guardar_copia(config.ruta_catalogo, catalogo)
    return catalogo, "supabase"


def _resumen_texto(resultado: ResultadoDictado) -> list[str]:
    d = resultado.dictado
    lineas = [
        f"[{resultado.campus_alias}] curso {d.course_id} {d.nombre_curso} · modo {resultado.modo}"
        f" · fecha_corte {iso(resultado.fecha_corte)} · {resultado.llamadas} llamadas a Moodle"
    ]
    for c in resultado.comisiones:
        r = c.snapshot.resumen
        lineas.append(
            f"  comisión {c.nombre} ({c.group_id}): {r.alumnos} alumnos, {r.entregadas} entregas, "
            f"{r.pendientes_de_correccion} pendientes de corrección, "
            f"{r.calificadas_sin_nota} calificadas sin nota"
        )
    for f in resultado.fallidas:
        lineas.append(f"  FALLÓ comisión {f['nombre']} (group_id {f['group_id']}): {f['error']}")
    for gid in resultado.sin_docente:
        lineas.append(f"  comisión sin docente asignado (group_id {gid})")
    for nombre in resultado.no_catalogadas:
        lineas.append(f"  comisión no catalogada: {nombre} (no se relevó)")
    if resultado.grupos_ignorados:
        lineas.append(f"  grupos ignorados: {'; '.join(resultado.grupos_ignorados)}")
    return lineas


async def _correr(
    args: argparse.Namespace, entorno: Entorno, config: Configuracion
) -> tuple[int, dict[str, Any]]:
    notas: list[str] = []
    catalogo, origen = await _cargar_catalogo(config, entorno, args.sin_red, notas)
    campus_validos = [args.campus] if args.campus else config.campus_configurados()
    objetivos = resolver_objetivos(args, catalogo, campus_validos)
    cache = cargar_cache(config.ruta_escalas)
    informe: dict[str, Any] = {
        "generado_en": iso(entorno.ahora()),
        "catalogo": origen,
        "notas": notas,
        "dictados": [],
        "dictados_fallidos": [],
        "archivos": [],
        "invalidos": [],
        "subida": None,
    }
    codigo = CODIGO_OK
    guardados: list[ArchivoLocal] = []
    clientes: dict[str, Any] = {}
    try:
        for objetivo in objetivos:
            if objetivo.campus not in clientes:
                clientes[objetivo.campus] = entorno.cliente_moodle(config, objetivo.campus)
            try:
                resultado = await relevar_dictado(
                    clientes[objetivo.campus],
                    CAMPUS[objetivo.campus],
                    objetivo.dictado,
                    modo=objetivo.modo,
                    ahora=entorno.ahora,
                    solo_grupos=None if objetivo.solo_grupos is None else set(objetivo.solo_grupos),
                    escalas_guardadas=cache.get(objetivo.campus, {}),
                )
            except ErrorUso:
                if objetivo.explicito:
                    raise
                informe["dictados_fallidos"].append(
                    {
                        "campus": objetivo.campus,
                        "course_id": objetivo.dictado.course_id,
                        "error": "curso_fuera_de_alcance",
                    }
                )
                continue
            except ErrorMoodle as error:
                informe["dictados_fallidos"].append(
                    {
                        "campus": objetivo.campus,
                        "course_id": objetivo.dictado.course_id,
                        "error": type(error).__name__,
                    }
                )
                codigo = max(codigo, CODIGO_RED)
                continue
            if resultado.fallidas:
                codigo = max(codigo, CODIGO_RED)
            if resultado.observadas:
                cache = fusionar(cache, objetivo.campus, resultado.observadas)
            for comision in resultado.comisiones:
                documento = comision.snapshot.documento
                errores = validar_documento(documento)
                if errores:
                    informe["invalidos"].append(
                        {
                            "campus": objetivo.campus,
                            "group_id": comision.group_id,
                            "errores": [e.como_dict() for e in errores],
                        }
                    )
                    codigo = max(codigo, CODIGO_INVALIDO)
                    continue
                ruta = guardar_snapshot(config.carpeta_salidas, documento)
                informe["archivos"].append(ruta.name)
            informe["dictados"].append(resultado.informe())
            if not args.json:
                for linea in _resumen_texto(resultado):
                    print(linea)
    finally:
        for cliente in clientes.values():
            await cliente.cerrar()
    if cache:
        guardar_cache(config.ruta_escalas, cache)
    nombres = set(informe["archivos"])
    guardados = [a for a in listar_archivos(config.carpeta_salidas) if a.ruta.name in nombres]
    if args.subir and guardados:
        supabase = entorno.cliente_supabase(config)
        try:
            resumen = await subir_archivos(
                supabase, [a for a in guardados if a.pendiente], entorno.ahora
            )
        finally:
            await supabase.cerrar()
        informe["subida"] = resumen.como_dict()
        codigo = max(codigo, resumen.codigo_salida)
        if not args.json:
            imprimir_resumen(resumen)
    return codigo, informe


def _carpeta_informe(config: Configuracion, entorno: Entorno) -> Any:
    return carpeta_del_dia(config.carpeta_salidas, {"fecha_corte": iso(entorno.ahora())})


def ejecutar(args: argparse.Namespace, entorno: Entorno) -> int:
    try:
        if args.todo and (args.curso is not None or args.comision is not None):
            raise ErrorUso("--comision, --curso y --todo son excluyentes entre sí")
        if args.subir and args.sin_red:
            raise ErrorUso("--subir no se puede combinar con --sin-red")
        config = Configuracion.cargar()
        codigo, informe = asyncio.run(_correr(args, entorno, config))
    except ErrorRelevamiento as error:
        print(str(error))
        return error.codigo_salida
    carpeta = _carpeta_informe(config, entorno)
    guardar_informe(carpeta, informe)
    if args.json:
        imprimir_json(informe)
    else:
        for nota in informe["notas"]:
            print(f"nota: {nota}")
        guardados = len(informe["archivos"])
        if not args.subir:
            print(f"{guardados} snapshots guardados en {carpeta}, pendientes de subir.")
        for invalido in informe["invalidos"]:
            codigos = ", ".join(e["codigo"] for e in invalido["errores"][:5])
            print(f"  INVÁLIDO group_id {invalido['group_id']}: {codigos}")
        for fallido in informe["dictados_fallidos"]:
            print(
                f"  FALLÓ el curso {fallido['course_id']} ({fallido['campus']}): {fallido['error']}"
            )
        print(f"informe: {carpeta / 'informe.json'}")
    return codigo


def registrar_comando(sub: argparse._SubParsersAction[Any]) -> None:
    parser = sub.add_parser("relevar", help="lee Moodle y guarda un snapshot por comisión")
    parser.add_argument("--comision", help="group_id o nombre de una comisión (modo tutor)")
    parser.add_argument("--curso", type=int, help="course_id de un curso (modo materia)")
    parser.add_argument("--todo", action="store_true", help="todos los dictados (coordinación)")
    parser.add_argument("--subir", action="store_true", help="sube al terminar")
    parser.add_argument(
        "--sin-red", action="store_true", help="sin Supabase: usa el catálogo local"
    )
    parser.add_argument("--campus", choices=sorted(CAMPUS))
    parser.add_argument("--json", action="store_true", help="salida legible por máquina")
    parser.set_defaults(ejecutar=ejecutar)
