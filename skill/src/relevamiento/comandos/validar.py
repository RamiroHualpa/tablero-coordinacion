"""`validar`: revisa snapshots guardados contra el contrato, sin copiar valores a la salida."""

from __future__ import annotations

import argparse
from datetime import datetime
from pathlib import Path
from typing import Any

from relevamiento.comandos.entorno import Entorno, imprimir_json
from relevamiento.config import CAMPUS, Configuracion
from relevamiento.errores import CODIGO_INVALIDO, CODIGO_OK, ErrorRelevamiento, ErrorUso
from relevamiento.salidas import ArchivoLocal, listar_archivos
from relevamiento.util import ZONA
from relevamiento.validacion import validar_archivo


def _seleccionar(args: argparse.Namespace, config: Configuracion, hoy: str) -> list[ArchivoLocal]:
    if args.archivos:
        conocidos = {a.ruta.resolve(): a for a in listar_archivos(config.carpeta_salidas)}
        salida: list[ArchivoLocal] = []
        for texto in args.archivos:
            ruta = Path(texto).resolve()
            if not ruta.is_file():
                raise ErrorUso(f"No existe el archivo {texto}.")
            salida.append(
                conocidos.get(ruta) or ArchivoLocal(ruta, "", 0, 0, datetime.now(ZONA), None)
            )
        return salida
    if args.pendientes:
        archivos = [a for a in listar_archivos(config.carpeta_salidas) if a.pendiente]
    else:
        archivos = listar_archivos(config.carpeta_salidas, args.dia or hoy)
    if args.campus:
        archivos = [a for a in archivos if a.campus == args.campus]
    return archivos


def ejecutar(args: argparse.Namespace, entorno: Entorno) -> int:
    try:
        config = Configuracion.cargar(exigir_archivo=False)
        archivos = _seleccionar(args, config, entorno.ahora().strftime("%Y-%m-%d"))
    except ErrorRelevamiento as error:
        print(str(error))
        return error.codigo_salida
    informe: list[dict[str, Any]] = []
    for archivo in archivos:
        errores = validar_archivo(archivo.ruta)
        informe.append(
            {
                "archivo": archivo.ruta.name,
                "valido": not errores,
                "errores": [e.como_dict() for e in errores],
            }
        )
    invalidos = [f for f in informe if not f["valido"]]
    if args.json:
        imprimir_json({"archivos": informe, "invalidos": len(invalidos)})
    else:
        for fila in informe:
            if fila["valido"]:
                print(f"OK       {fila['archivo']}")
            else:
                print(f"INVÁLIDO {fila['archivo']}")
                for detalle in fila["errores"]:
                    print(f"    {detalle['codigo']} en {detalle['ruta'] or '/'}")
        print(f"{len(informe)} archivos revisados, {len(invalidos)} inválidos.")
    return CODIGO_INVALIDO if invalidos else CODIGO_OK


def registrar_comando(sub: argparse._SubParsersAction[Any]) -> None:
    parser = sub.add_parser("validar", help="valida snapshots guardados contra el contrato")
    parser.add_argument("archivos", nargs="*", help="archivos concretos")
    parser.add_argument("--dia", help="carpeta de un día (AAAA-MM-DD); por defecto, hoy")
    parser.add_argument("--pendientes", action="store_true", help="todos los pendientes de subir")
    parser.add_argument("--campus", choices=sorted(CAMPUS))
    parser.add_argument("--json", action="store_true", help="salida legible por máquina")
    parser.set_defaults(ejecutar=ejecutar)
