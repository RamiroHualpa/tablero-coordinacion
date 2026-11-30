"""Escritura y verificación de la salida del generador en disco."""

from __future__ import annotations

import shutil
from pathlib import Path

SUBCARPETAS = ("cortes", "serie")
ARCHIVOS_RAIZ = ("catalogo.json", "perfiles.json", "manifiesto.json")


class SalidaNoSegura(Exception):
    """La carpeta de salida tiene contenido ajeno al generador."""


def _es_nuestra(destino: Path) -> bool:
    return (
        not destino.exists()
        or not any(destino.iterdir())
        or (destino / "manifiesto.json").is_file()
    )


def escribir(archivos: dict[str, str], destino: Path) -> None:
    """Reemplaza el conjunto anterior (si lo hay) por `archivos`, en UTF-8 con LF."""
    if not _es_nuestra(destino):
        raise SalidaNoSegura(
            f"{destino} no está vacía ni tiene un manifiesto.json del generador: no se pisa."
        )
    for subcarpeta in SUBCARPETAS:
        shutil.rmtree(destino / subcarpeta, ignore_errors=True)
    for nombre in ARCHIVOS_RAIZ:
        (destino / nombre).unlink(missing_ok=True)
    for ruta, contenido in archivos.items():
        objetivo = destino / ruta
        objetivo.parent.mkdir(parents=True, exist_ok=True)
        objetivo.write_bytes(contenido.encode("utf-8"))


def diferencias(archivos: dict[str, str], destino: Path) -> list[str]:
    """Rutas que faltan, sobran o cambian en `destino` respecto de lo que se generaría."""
    distintas = [
        ruta
        for ruta, contenido in archivos.items()
        if not (destino / ruta).is_file()
        or (destino / ruta).read_bytes() != contenido.encode("utf-8")
    ]
    existentes: set[str] = {n for n in ARCHIVOS_RAIZ if (destino / n).is_file()}
    for subcarpeta in SUBCARPETAS:
        carpeta = destino / subcarpeta
        if carpeta.is_dir():
            existentes.update(
                p.relative_to(destino).as_posix() for p in carpeta.rglob("*") if p.is_file()
            )
    distintas.extend(sorted(existentes - archivos.keys()))
    return sorted(distintas)
