"""`estado`: por comisión, cuándo fue el último snapshot guardado y el último aceptado.

Solo recuentos y fechas: nunca nombres de alumnos.
"""

from __future__ import annotations

import argparse
import asyncio
from datetime import datetime
from typing import Any

from relevamiento.catalogo import Catalogo, leer_copia
from relevamiento.comandos.entorno import Entorno, imprimir_json
from relevamiento.config import CAMPUS, Configuracion
from relevamiento.errores import CODIGO_OK, ErrorRelevamiento, ErrorSupabase
from relevamiento.salidas import ArchivoLocal, listar_archivos
from relevamiento.util import ZONA

Clave = tuple[str, int, int]


async def _leer_remoto(
    config: Configuracion, entorno: Entorno
) -> tuple[Catalogo | None, dict[Clave, str]]:
    supabase = entorno.cliente_supabase(config)
    try:
        return await supabase.catalogo(), await supabase.ultimas_cargas()
    except ErrorSupabase:
        return None, {}
    finally:
        await supabase.cerrar()


def _iso(momento: datetime | None) -> str | None:
    return momento.astimezone(ZONA).isoformat(timespec="seconds") if momento else None


def calcular_filas(
    archivos: list[ArchivoLocal],
    catalogo: Catalogo | None,
    remotas: dict[Clave, str],
    ahora: datetime,
    campus: str | None,
) -> list[dict[str, Any]]:
    claves: dict[Clave, str] = {}
    if catalogo is not None:
        for dictado in catalogo.dictados:
            for comision in dictado.comisiones:
                claves[(dictado.campus_alias, dictado.course_id, comision.group_id)] = (
                    comision.nombre
                )
    for archivo in archivos:
        claves.setdefault((archivo.campus, archivo.course_id, archivo.group_id), "")
    filas: list[dict[str, Any]] = []
    for (alias, curso, grupo), nombre in sorted(claves.items()):
        if campus and alias != campus:
            continue
        propios = [
            a for a in archivos if (a.campus, a.course_id, a.group_id) == (alias, curso, grupo)
        ]
        ultimo_local = max((a.fecha_corte for a in propios), default=None)
        aceptados = [a.fecha_corte for a in propios if a.estado in ("nuevo", "duplicado")]
        if (alias, curso, grupo) in remotas:
            aceptados.append(datetime.fromisoformat(remotas[(alias, curso, grupo)]))
        ultimo_aceptado = max(aceptados, default=None)
        referencia = ultimo_aceptado or ultimo_local
        antiguedad = round((ahora - referencia).total_seconds() / 3600, 1) if referencia else None
        filas.append(
            {
                "campus": alias,
                "course_id": curso,
                "group_id": grupo,
                "comision": nombre,
                "ultimo_guardado": _iso(ultimo_local),
                "ultimo_aceptado": _iso(ultimo_aceptado),
                "antiguedad_horas": antiguedad,
                "pendientes": sum(1 for a in propios if a.pendiente),
            }
        )
    return filas


def ejecutar(args: argparse.Namespace, entorno: Entorno) -> int:
    try:
        config = Configuracion.cargar(exigir_archivo=not args.sin_red)
        catalogo: Catalogo | None = None
        remotas: dict[Clave, str] = {}
        if not args.sin_red:
            catalogo, remotas = asyncio.run(_leer_remoto(config, entorno))
        if catalogo is None:
            try:
                catalogo = leer_copia(config.ruta_catalogo)
            except ErrorRelevamiento:
                catalogo = None
        archivos = listar_archivos(config.carpeta_salidas)
        filas = calcular_filas(archivos, catalogo, remotas, entorno.ahora(), args.campus)
    except ErrorRelevamiento as error:
        print(str(error))
        return error.codigo_salida
    pendientes = sum(f["pendientes"] for f in filas)
    if args.json:
        imprimir_json({"comisiones": filas, "pendientes": pendientes})
        return CODIGO_OK
    if not filas:
        print("No hay comisiones ni snapshots guardados.")
    for fila in filas:
        etiqueta = fila["comision"] or f"grupo {fila['group_id']}"
        antiguedad = (
            "sin cargas" if fila["antiguedad_horas"] is None else f"{fila['antiguedad_horas']} h"
        )
        print(
            f"{fila['campus']} curso {fila['course_id']} · {etiqueta}: "
            f"guardado {fila['ultimo_guardado'] or '-'} "
            f"· aceptado {fila['ultimo_aceptado'] or '-'} "
            f"· antigüedad {antiguedad} · pendientes: {fila['pendientes']}"
        )
    print(f"pendientes: {pendientes}")
    if pendientes:
        print("Ejecutá «python -m relevamiento subir» para enviarlos.")
    return CODIGO_OK


def registrar_comando(sub: argparse._SubParsersAction[Any]) -> None:
    parser = sub.add_parser("estado", help="muestra la frescura de las cargas por comisión")
    parser.add_argument("--sin-red", action="store_true", help="solo lo guardado localmente")
    parser.add_argument("--campus", choices=sorted(CAMPUS))
    parser.add_argument("--json", action="store_true", help="salida legible por máquina")
    parser.set_defaults(ejecutar=ejecutar)
