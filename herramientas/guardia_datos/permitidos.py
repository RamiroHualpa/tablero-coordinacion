"""Lista de permitidos: excepciones justificadas por ruta y regla."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from guardia_datos.reglas import TODAS_LAS_REGLAS


class ConfiguracionInvalida(Exception):
    """La lista de permitidos (u otra configuración de la guardia) no es válida."""


@dataclass(frozen=True)
class Permitido:
    ruta: str
    regla: str
    motivo: str


def cargar(archivo: Path, raiz: Path) -> list[Permitido]:
    """Lee y valida la lista. Cada entrada exige ruta existente, regla conocida y motivo."""
    if not archivo.is_file():
        return []
    try:
        datos = json.loads(archivo.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ConfiguracionInvalida(f"no se pudo leer {archivo.name}: {error}") from error
    entradas = datos.get("permitidos") if isinstance(datos, dict) else None
    if not isinstance(entradas, list):
        raise ConfiguracionInvalida(f"{archivo.name}: falta la lista «permitidos»")
    resultado: list[Permitido] = []
    for posicion, entrada in enumerate(entradas, start=1):
        if not isinstance(entrada, dict):
            raise ConfiguracionInvalida(f"entrada {posicion}: debe ser un objeto")
        ruta = str(entrada.get("ruta", "")).strip()
        regla = str(entrada.get("regla", "")).strip()
        motivo = str(entrada.get("motivo", "")).strip()
        if not motivo:
            raise ConfiguracionInvalida(f"entrada {posicion} ({ruta or '?'}): falta el motivo")
        if not ruta or not (raiz / ruta).is_file():
            raise ConfiguracionInvalida(f"entrada {posicion}: la ruta «{ruta}» no existe")
        if regla not in TODAS_LAS_REGLAS:
            raise ConfiguracionInvalida(f"entrada {posicion}: regla desconocida «{regla}»")
        resultado.append(Permitido(ruta=ruta, regla=regla, motivo=motivo))
    return resultado
