"""Reglas de detección. Cada regla recibe una línea y devuelve los valores sospechosos."""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import PurePosixPath

DOMINIOS_PERMITIDOS = ("example.com", "example.org", "example.net", "example.edu")

# El lookbehind obliga a empezar al inicio de la parte local: sin él, una línea larga sin «@»
# hace que el motor reintente desde cada posición (tiempo cuadrático).
_EMAIL = re.compile(r"(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})")
_JWT = re.compile(r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+")
_CLAVES_CON_PREFIJO = re.compile(
    r"\b(?:sb_secret_[A-Za-z0-9_-]{10,}"
    r"|sbp_[A-Za-z0-9]{20,}"
    r"|ghp_[A-Za-z0-9]{20,}"
    r"|github_pat_[A-Za-z0-9_]{20,}"
    r"|sk-[A-Za-z0-9]{20,}"
    r"|AKIA[0-9A-Z]{16})\b"
)
_TOKEN_HEX = re.compile(r"(?i)\b(?:wstoken|token)=[0-9a-f]{32}\b")
_ASIGNACION = re.compile(
    r"\b(?:[A-Z][A-Z0-9_]*_)?(?:SERVICE_ROLE|PASSWORD|SECRET|TOKEN)[A-Z0-9_]*"
    r"""\s*[=:]\s*(?:"([^"\s]+)"|'([^'\s]+)'|([A-Za-z0-9_+/=-]{8,})(?=\s|$))"""
)
_MARCADOR = re.compile(r"^(?:<[^>]*>|\$\{.*\}|\{\{.*\}\}|\$[A-Za-z_(]|x{3,}|\.{3,}|\*{3,})")


@dataclass(frozen=True)
class Hallazgo:
    regla: str
    valor: str


def _emails(linea: str) -> list[str]:
    encontrados: list[str] = []
    if "@" not in linea:
        return encontrados
    for coincidencia in _EMAIL.finditer(linea):
        dominio = coincidencia.group(1).lower()
        permitido = any(
            dominio == base or dominio.endswith("." + base) for base in DOMINIOS_PERMITIDOS
        )
        if not permitido:
            encontrados.append(coincidencia.group(0))
    return encontrados


def _jwt(linea: str) -> list[str]:
    return [c.group(0) for c in _JWT.finditer(linea)]


def _token(linea: str) -> list[str]:
    encontrados = [c.group(0) for c in _CLAVES_CON_PREFIJO.finditer(linea)]
    encontrados.extend(c.group(0) for c in _TOKEN_HEX.finditer(linea))
    return encontrados


def _asignacion_secreta(linea: str) -> list[str]:
    encontrados: list[str] = []
    for coincidencia in _ASIGNACION.finditer(linea):
        valor = next(g for g in coincidencia.groups() if g is not None)
        if valor and not _MARCADOR.match(valor):
            encontrados.append(valor)
    return encontrados


# Regla -> función de detección por línea (en orden de evaluación).
REGLAS_POR_LINEA: dict[str, Callable[[str], list[str]]] = {
    "email": _emails,
    "jwt": _jwt,
    "token": _token,
    "asignacion-secreta": _asignacion_secreta,
}
REGLA_ARCHIVO_PROHIBIDO = "archivo-prohibido"
TODAS_LAS_REGLAS: tuple[str, ...] = (*REGLAS_POR_LINEA, REGLA_ARCHIVO_PROHIBIDO)


def es_archivo_prohibido(ruta: str) -> bool:
    """`.env` y `.env.*` (salvo `.env.example`), todo lo de `salidas/` y `*.local.json`."""
    partes = PurePosixPath(ruta).parts
    nombre = partes[-1]
    if nombre == ".env.example":
        return False
    if nombre == ".env" or nombre.startswith(".env."):
        return True
    if "salidas" in partes[:-1]:
        return True
    return nombre.endswith(".local.json")


def analizar_linea(ruta: str, linea: str) -> list[Hallazgo]:
    """Aplica las reglas por línea. `.env.example` queda exento de `asignacion-secreta`."""
    hallazgos: list[Hallazgo] = []
    es_ejemplo_de_entorno = PurePosixPath(ruta).name == ".env.example"
    for regla, detectar in REGLAS_POR_LINEA.items():
        if regla == "asignacion-secreta" and es_ejemplo_de_entorno:
            continue
        hallazgos.extend(Hallazgo(regla, valor) for valor in detectar(linea))
    return hallazgos


def enmascarar(valor: str) -> str:
    """Primeros 6 caracteres y puntos suspensivos: el log de la CI pública no filtra el valor."""
    return valor[:6] + "…"
