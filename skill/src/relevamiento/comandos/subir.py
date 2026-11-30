"""`subir`: envía a Supabase los snapshots guardados que todavía no tienen un resultado final.

Un archivo por llamada, en orden. Cada resultado (nuevo, duplicado o rechazado, con el motivo de la
RPC) queda en `registro.jsonl` de la carpeta del día. Un snapshot que no valida no se sube.
"""

from __future__ import annotations

import argparse
import asyncio
import json
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from relevamiento.comandos.entorno import Entorno, imprimir_json
from relevamiento.config import CAMPUS, Configuracion
from relevamiento.errores import (
    CODIGO_INVALIDO,
    CODIGO_OK,
    CODIGO_RECHAZOS,
    CODIGO_RED,
    ErrorRelevamiento,
    ErrorSupabase,
    ErrorUso,
)
from relevamiento.salidas import ArchivoLocal, listar_archivos, registrar
from relevamiento.supabase import SupabaseClient
from relevamiento.util import ZONA
from relevamiento.validacion import ErrorDeSnapshot, validar_archivo


@dataclass
class ResumenSubida:
    nuevos: list[str] = field(default_factory=list)
    duplicados: list[str] = field(default_factory=list)
    rechazados: list[dict[str, str]] = field(default_factory=list)
    pendientes: list[str] = field(default_factory=list)
    invalidos: list[dict[str, object]] = field(default_factory=list)

    @property
    def codigo_salida(self) -> int:
        codigo = CODIGO_OK
        if self.pendientes:
            codigo = CODIGO_RED
        if self.invalidos:
            codigo = max(codigo, CODIGO_INVALIDO)
        if self.rechazados:
            codigo = max(codigo, CODIGO_RECHAZOS)
        return codigo

    def como_dict(self) -> dict[str, object]:
        return {
            "nuevos": len(self.nuevos),
            "duplicados": len(self.duplicados),
            "rechazados": self.rechazados,
            "pendientes": len(self.pendientes),
            "invalidos": self.invalidos,
        }


async def subir_archivos(
    supabase: SupabaseClient,
    archivos: list[ArchivoLocal],
    ahora: Callable[[], datetime],
) -> ResumenSubida:
    resumen = ResumenSubida()
    for archivo in sorted(archivos, key=lambda a: a.ruta.name):
        errores: list[ErrorDeSnapshot] = validar_archivo(archivo.ruta)
        if errores:
            resumen.invalidos.append(
                {"archivo": archivo.ruta.name, "errores": [e.como_dict() for e in errores]}
            )
            continue
        documento = json.loads(archivo.ruta.read_text(encoding="utf-8"))
        hash_ = str(documento["generado"]["hash"])
        carpeta = archivo.ruta.parent
        try:
            resultado = await supabase.ingestar(documento)
        except ErrorSupabase as error:
            resumen.pendientes.append(archivo.ruta.name)
            registrar(carpeta, archivo.ruta, hash_, "pendiente", str(error), ahora())
            continue
        registrar(carpeta, archivo.ruta, hash_, resultado.estado, resultado.motivo, ahora())
        if resultado.estado == "nuevo":
            resumen.nuevos.append(archivo.ruta.name)
        elif resultado.estado == "duplicado":
            resumen.duplicados.append(archivo.ruta.name)
        else:
            resumen.rechazados.append(
                {"archivo": archivo.ruta.name, "motivo": resultado.motivo or ""}
            )
    return resumen


def _seleccionar(args: argparse.Namespace, config: Configuracion) -> list[ArchivoLocal]:
    if args.archivos:
        existentes: list[ArchivoLocal] = []
        todos = {a.ruta.resolve(): a for a in listar_archivos(config.carpeta_salidas)}
        for texto in args.archivos:
            ruta = Path(texto).resolve()
            if not ruta.is_file():
                raise ErrorUso(f"No existe el archivo {texto}.")
            existentes.append(
                todos.get(ruta) or ArchivoLocal(ruta, "", 0, 0, datetime.now(ZONA), None)
            )
        return existentes
    archivos = listar_archivos(config.carpeta_salidas, args.dia)
    if args.campus:
        archivos = [a for a in archivos if a.campus == args.campus]
    return [a for a in archivos if a.pendiente]


def imprimir_resumen(resumen: ResumenSubida) -> None:
    print(
        f"subidos: {len(resumen.nuevos)} nuevos, {len(resumen.duplicados)} duplicados; "
        f"rechazados: {len(resumen.rechazados)}; pendientes: {len(resumen.pendientes)}; "
        f"inválidos: {len(resumen.invalidos)}"
    )
    for rechazo in resumen.rechazados:
        print(f"  rechazado {rechazo['archivo']}: {rechazo['motivo']}")
    for invalido in resumen.invalidos:
        print(f"  inválido {invalido['archivo']}: no se sube (ejecutá validar)")
    if resumen.pendientes:
        print("  quedaron pendientes: reintentá con «python -m relevamiento subir»")


def ejecutar(args: argparse.Namespace, entorno: Entorno) -> int:
    try:
        config = Configuracion.cargar()
        archivos = _seleccionar(args, config)
        if not archivos:
            if args.json:
                imprimir_json(ResumenSubida().como_dict())
            else:
                print("No hay snapshots pendientes de subir.")
            return CODIGO_OK

        async def principal() -> ResumenSubida:
            supabase = entorno.cliente_supabase(config)
            try:
                return await subir_archivos(supabase, archivos, entorno.ahora)
            finally:
                await supabase.cerrar()

        resumen = asyncio.run(principal())
    except ErrorRelevamiento as error:
        print(str(error))
        return error.codigo_salida
    if args.json:
        imprimir_json(resumen.como_dict())
    else:
        imprimir_resumen(resumen)
    return resumen.codigo_salida


def registrar_comando(sub: argparse._SubParsersAction[Any]) -> None:
    parser = sub.add_parser("subir", help="sube a Supabase los snapshots guardados pendientes")
    parser.add_argument("archivos", nargs="*", help="archivos concretos (por defecto, pendientes)")
    parser.add_argument("--dia", help="solo la carpeta de un día (AAAA-MM-DD)")
    parser.add_argument("--campus", choices=sorted(CAMPUS))
    parser.add_argument("--json", action="store_true", help="salida legible por máquina")
    parser.set_defaults(ejecutar=ejecutar)
