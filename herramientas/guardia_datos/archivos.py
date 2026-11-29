"""Enumeración de los archivos que Git versiona o versionaría."""

from __future__ import annotations

import fnmatch
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

_IGNORAR_SIEMPRE = {".git", "node_modules", ".venv", "__pycache__"}
_LIMITE_BYTES = 2_000_000


@dataclass
class Enumeracion:
    rutas: list[str]
    avisos: list[str] = field(default_factory=list)


def _git(raiz: Path, *args: str) -> list[str] | None:
    try:
        resultado = subprocess.run(
            ["git", "-C", str(raiz), *args],
            capture_output=True,
            check=True,
        )
    except (OSError, subprocess.CalledProcessError):
        return None
    return [r for r in resultado.stdout.decode("utf-8").split("\0") if r]


def _patrones_gitignore(raiz: Path) -> list[str]:
    archivo = raiz / ".gitignore"
    if not archivo.is_file():
        return []
    patrones: list[str] = []
    for linea in archivo.read_text(encoding="utf-8").splitlines():
        texto = linea.strip()
        if texto and not texto.startswith(("#", "!")):
            patrones.append(texto.strip("/"))
    return patrones


def _ignorado(ruta: str, patrones: list[str]) -> bool:
    partes = ruta.split("/")
    for patron in patrones:
        if any(fnmatch.fnmatch(parte, patron) for parte in partes):
            return True
        if fnmatch.fnmatch(ruta, patron):
            return True
    return False


def _recorrer(raiz: Path) -> Enumeracion:
    patrones = _patrones_gitignore(raiz)
    rutas: list[str] = []
    for archivo in sorted(raiz.rglob("*")):
        relativa = archivo.relative_to(raiz).as_posix()
        if not archivo.is_file() or _IGNORAR_SIEMPRE & set(relativa.split("/")):
            continue
        if _ignorado(relativa, patrones):
            continue
        rutas.append(relativa)
    aviso = (
        "Git no está disponible: se recorrió el árbol con una versión simplificada de .gitignore."
    )
    return Enumeracion(rutas=rutas, avisos=[aviso])


def enumerar(raiz: Path) -> Enumeracion:
    """Rastreados + no ignorados; suma los rastreados por separado para ver los forzados."""
    todos = _git(raiz, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
    if todos is None:
        return _recorrer(raiz)
    rastreados = _git(raiz, "ls-files", "-z", "--cached") or []
    return Enumeracion(rutas=sorted(set(todos) | set(rastreados)))


def leer_texto(raiz: Path, ruta: str) -> str | None:
    """Devuelve el texto del archivo, o `None` si es binario, enorme o no se puede leer."""
    archivo = raiz / ruta
    try:
        if archivo.stat().st_size > _LIMITE_BYTES:
            return None
        contenido = archivo.read_bytes()
    except OSError:
        return None
    if b"\0" in contenido[:8192]:
        return None
    return contenido.decode("utf-8", errors="replace")
