"""`configurar`: crea el `.env` por entrada oculta y, con `--verificar`, comprueba el acceso.

Los secretos se piden con entrada oculta en la terminal del usuario: jamás por argumentos de línea
de comandos ni por la entrada estándar sin terminal, para que no queden en el historial de una
conversación ni de la consola.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import stat
from typing import Any

from relevamiento.comandos.entorno import Entorno
from relevamiento.config import (
    CAMPUS,
    CLAVES_SUPABASE,
    Configuracion,
    leer_env,
    ruta_env,
    todas_las_claves,
    verificar_fuera_del_repositorio,
)
from relevamiento.errores import (
    CODIGO_OK,
    CODIGO_RED,
    CODIGO_USO,
    ErrorCredencialesSupabase,
    ErrorMoodle,
    ErrorRelevamiento,
    ErrorSupabase,
)


def _escribir_env(valores: dict[str, str]) -> None:
    ruta = ruta_env()
    verificar_fuera_del_repositorio(ruta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    if ruta.exists():
        os.chmod(ruta, stat.S_IREAD | stat.S_IWRITE)
    lineas = [f"{clave}={valores[clave]}" for clave in todas_las_claves() if valores.get(clave)]
    ruta.write_text("\n".join(lineas) + "\n", encoding="utf-8", newline="\n")
    os.chmod(ruta, stat.S_IREAD)  # solo lectura para el usuario


def _pedir(entorno: Entorno) -> dict[str, str]:
    ruta = ruta_env()
    verificar_fuera_del_repositorio(ruta)
    actuales = leer_env(ruta.read_text(encoding="utf-8")) if ruta.is_file() else {}
    valores = dict(actuales)
    print("Ingresá cada dato (no se muestra al escribir). Enter deja el valor actual.")
    print("Campus: dejá vacío el usuario de un campus que no uses.")
    for clave in todas_las_claves():
        existe = " (ya cargado)" if actuales.get(clave) else ""
        respuesta = entorno.pedir_secreto(f"{clave}{existe}: ").strip()
        if respuesta:
            valores[clave] = respuesta
    return valores


async def _verificar(config: Configuracion, entorno: Entorno) -> int:
    codigo = CODIGO_OK
    for alias in CAMPUS:
        if alias not in config.campus_configurados():
            print(f"{alias}: sin credenciales")
            continue
        cliente = entorno.cliente_moodle(config, alias)
        try:
            await cliente.verificar_token()
            print(f"{alias}: token OK")
        except ErrorMoodle as error:
            print(f"{alias}: token FALLÓ ({error})")
            codigo = CODIGO_RED
        finally:
            await cliente.cerrar()
    if not all(config.valores.get(clave) for clave in CLAVES_SUPABASE):
        print("supabase: sin credenciales")
        return max(codigo, CODIGO_USO)
    supabase = entorno.cliente_supabase(config)
    try:
        await supabase.login()
        print("supabase: login OK")
    except (ErrorSupabase, ErrorCredencialesSupabase) as error:
        print(f"supabase: login FALLÓ ({error})")
        codigo = max(codigo, error.codigo_salida)
    finally:
        await supabase.cerrar()
    return codigo


def ejecutar(args: argparse.Namespace, entorno: Entorno) -> int:
    try:
        if not entorno.es_terminal():
            ruta = ruta_env()
            print(
                "configurar necesita una terminal interactiva: ejecutalo en tu propia terminal "
                "(no desde una conversación). Alternativa: creá el archivo a mano en\n"
                f"  {ruta}\ncon las claves:\n  " + "\n  ".join(todas_las_claves()),
            )
            if not args.verificar:
                return CODIGO_USO
        else:
            _escribir_env(_pedir(entorno))
            print(f"Archivo de credenciales guardado en {ruta_env()} (solo lectura).")
        if not args.verificar:
            return CODIGO_OK
        config = Configuracion.cargar()
        return asyncio.run(_verificar(config, entorno))
    except ErrorRelevamiento as error:
        print(str(error))
        return error.codigo_salida


def registrar(sub: argparse._SubParsersAction[Any]) -> None:
    parser = sub.add_parser("configurar", help="crea el archivo de credenciales (.env)")
    parser.add_argument("--verificar", action="store_true", help="comprueba token y login")
    parser.add_argument("--campus", choices=sorted(CAMPUS), help="campus (informativo)")
    parser.add_argument("--json", action="store_true", help="salida legible por máquina")
    parser.set_defaults(ejecutar=ejecutar)
