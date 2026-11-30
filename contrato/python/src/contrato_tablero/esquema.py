"""Carga del JSON Schema del contrato (una sola fuente: `contrato/schema/`).

En una rueda instalada, el esquema viaja copiado en `_esquemas/` (lo genera `force-include` al
construir). En desarrollo (`pip install -e`) se lee directamente la carpeta del repositorio.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

_PAQUETE = Path(__file__).resolve().parent
_NOMBRE = re.compile(r"seguimiento\.snapshot\.v([0-9]+)\.schema\.json")

# Versión mayor -> menor máxima que este receptor conoce (acepta 1.0.x, rechaza 1.1.0).
VERSIONES_SOPORTADAS: dict[int, int] = {1: 0}


@dataclass(frozen=True)
class EsquemaCargado:
    mayor: int
    version: str
    archivo: Path
    contenido: bytes
    esquema: dict[str, Any]


def carpeta_de_esquemas() -> tuple[Path, str]:
    """Carpeta con los archivos de esquema y su origen (`paquete` o `repositorio`)."""
    empaquetada = _PAQUETE / "_esquemas"
    if empaquetada.is_dir():
        return empaquetada, "paquete"
    return _PAQUETE.parents[2] / "schema", "repositorio"


def huella(contenido: bytes) -> str:
    """SHA-256 de un archivo de esquema con los saltos de línea normalizados a LF."""
    return hashlib.sha256(contenido.replace(b"\r\n", b"\n")).hexdigest()


def cargar_desde(carpeta: Path) -> dict[int, EsquemaCargado]:
    """Carga los esquemas `seguimiento.snapshot.v<mayor>.schema.json` de una carpeta, por mayor."""
    cargados: dict[int, EsquemaCargado] = {}
    for archivo in sorted(carpeta.glob("seguimiento.snapshot.v*.schema.json")):
        coincidencia = _NOMBRE.fullmatch(archivo.name)
        if coincidencia is None:
            continue
        contenido = archivo.read_bytes()
        esquema: dict[str, Any] = json.loads(contenido.decode("utf-8"))
        mayor = int(coincidencia.group(1))
        cargados[mayor] = EsquemaCargado(
            mayor=mayor,
            version=str(esquema["x-version-esquema"]),
            archivo=archivo,
            contenido=contenido,
            esquema=esquema,
        )
    return cargados


@lru_cache(maxsize=1)
def cargar_esquemas() -> dict[int, EsquemaCargado]:
    """Esquemas publicados (uno por versión mayor); el validador elige por la mayor declarada."""
    return cargar_desde(carpeta_de_esquemas()[0])


def sin_referencias(esquema: dict[str, Any]) -> dict[str, Any]:
    """Copia del esquema con cada `$ref` local a `#/$defs/<nombre>` reemplazado por su definición.

    Es equivalente (el esquema no es recursivo) y evita que `jsonschema` resuelva una referencia
    por cada elemento validado, que es lo más caro del recorrido.
    """
    definiciones: dict[str, Any] = esquema.get("$defs", {})

    def expandir(nodo: Any) -> Any:
        if isinstance(nodo, dict):
            referencia = nodo.get("$ref")
            if isinstance(referencia, str) and referencia.startswith("#/$defs/"):
                resto = {k: v for k, v in nodo.items() if k != "$ref"}
                return {
                    **expandir(definiciones[referencia.removeprefix("#/$defs/")]),
                    **expandir(resto),
                }
            return {k: expandir(v) for k, v in nodo.items() if k != "$defs"}
        if isinstance(nodo, list):
            return [expandir(v) for v in nodo]
        return nodo

    resultado: dict[str, Any] = expandir(esquema)
    return resultado


def verificar_huellas(carpeta: Path, huellas: dict[str, str]) -> list[str]:
    """Problemas entre los esquemas de `carpeta` y las huellas registradas por versión.

    Cambiar el contenido de un esquema sin subir `x-version-esquema` deja la huella vieja y falla
    acá; una versión nueva exige además registrar su huella (y su entrada en el CHANGELOG).
    """
    problemas: list[str] = []
    for archivo in sorted(carpeta.glob("seguimiento.snapshot.v*.schema.json")):
        contenido = archivo.read_bytes()
        version = str(json.loads(contenido.decode("utf-8"))["x-version-esquema"])
        registrada = huellas.get(version)
        if registrada is None:
            problemas.append(f"{archivo.name}: la versión {version} no tiene huella registrada")
        elif registrada != huella(contenido):
            problemas.append(
                f"{archivo.name}: el contenido cambió pero sigue declarando la versión {version}"
            )
    return problemas
