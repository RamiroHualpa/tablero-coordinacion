"""Línea de comandos de la guardia: informe y códigos de salida 0, 1 y 2."""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from guardia_datos.archivos import enumerar, leer_texto
from guardia_datos.permitidos import ConfiguracionInvalida, Permitido, cargar
from guardia_datos.reglas import (
    REGLA_ARCHIVO_PROHIBIDO,
    analizar_linea,
    enmascarar,
    es_archivo_prohibido,
)

CODIGO_LIMPIO = 0
CODIGO_INFRACCIONES = 1
CODIGO_CONFIGURACION = 2

ARCHIVO_PERMITIDOS = Path(__file__).resolve().parent / "permitidos.json"


@dataclass(frozen=True)
class Infraccion:
    ruta: str
    linea: int
    regla: str
    valor: str

    def texto(self) -> str:
        return f"{self.ruta}:{self.linea}: [{self.regla}] {enmascarar(self.valor)}"


def analizar(
    raiz: Path, permitidos: Sequence[Permitido]
) -> tuple[list[Infraccion], int, list[str]]:
    """Devuelve (infracciones, cantidad de archivos analizados, avisos)."""
    excepciones = {(p.ruta, p.regla) for p in permitidos}
    enumeracion = enumerar(raiz)
    infracciones: list[Infraccion] = []
    for ruta in enumeracion.rutas:
        if es_archivo_prohibido(ruta):
            if (ruta, REGLA_ARCHIVO_PROHIBIDO) not in excepciones:
                infracciones.append(Infraccion(ruta, 0, REGLA_ARCHIVO_PROHIBIDO, ruta))
            continue
        texto = leer_texto(raiz, ruta)
        if texto is None:
            continue
        for numero, linea in enumerate(texto.splitlines(), start=1):
            for hallazgo in analizar_linea(ruta, linea):
                if (ruta, hallazgo.regla) not in excepciones:
                    infracciones.append(Infraccion(ruta, numero, hallazgo.regla, hallazgo.valor))
    return infracciones, len(enumeracion.rutas), enumeracion.avisos


def main(argv: Sequence[str]) -> int:
    parser = argparse.ArgumentParser(prog="guardia_datos", description=__doc__)
    parser.add_argument("--raiz", type=Path, default=Path.cwd(), help="raíz del repositorio")
    parser.add_argument(
        "--permitidos",
        type=Path,
        default=ARCHIVO_PERMITIDOS,
        help="archivo JSON con la lista de permitidos",
    )
    argumentos = parser.parse_args(list(argv))
    raiz: Path = argumentos.raiz.resolve()
    try:
        permitidos = cargar(argumentos.permitidos, raiz)
    except ConfiguracionInvalida as error:
        print(f"guardia_datos: configuración inválida: {error}", file=sys.stderr)
        return CODIGO_CONFIGURACION
    infracciones, analizados, avisos = analizar(raiz, permitidos)
    for aviso in avisos:
        print(f"aviso: {aviso}", file=sys.stderr)
    for infraccion in infracciones:
        print(infraccion.texto())
    if infracciones:
        print(f"{len(infracciones)} infracciones en {analizados} archivos analizados.")
        return CODIGO_INFRACCIONES
    print(f"sin infracciones ({analizados} archivos analizados)")
    return CODIGO_LIMPIO


def principal() -> int:
    """Punto de entrada del comando `guardia-datos` y de `python -m guardia_datos`."""
    return main(sys.argv[1:])
