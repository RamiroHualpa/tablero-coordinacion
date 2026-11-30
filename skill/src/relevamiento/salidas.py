"""Copia local de los snapshots, registro de subidas e informe de corrida.

Los archivos van a `<home>/salidas/AAAA-MM-DD/` (fuera del repositorio), con el nombre
`<alias>_<course_id>_<group_id>_<fecha_corte compacta>_<hash[:12]>.json`. Un archivo escrito no se
modifica nunca: reintentar el mismo snapshot encuentra el archivo y lo reutiliza.
"""

from __future__ import annotations

import json
import os
import stat
from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from relevamiento.util import ZONA

REGISTRO = "registro.jsonl"
INFORME = "informe.json"
ESTADOS_TERMINALES = frozenset({"nuevo", "duplicado", "rechazado"})


def _fecha_corte(documento: Mapping[str, Any]) -> datetime:
    return datetime.fromisoformat(str(documento["fecha_corte"])).astimezone(ZONA)


def carpeta_del_dia(salidas: Path, documento: Mapping[str, Any]) -> Path:
    return salidas / _fecha_corte(documento).strftime("%Y-%m-%d")


def nombre_de_archivo(documento: Mapping[str, Any]) -> str:
    comision = documento["comisiones"][0]
    compacta = _fecha_corte(documento).strftime("%Y%m%dT%H%M%S")
    return (
        f"{documento['campus']['alias']}_{documento['dictado']['moodle_course_id']}_"
        f"{comision['moodle_group_id']}_{compacta}_{documento['generado']['hash'][:12]}.json"
    )


def guardar_snapshot(salidas: Path, documento: Mapping[str, Any]) -> Path:
    """Escribe el snapshot si no existe y lo deja de solo lectura; si existe, no lo toca."""
    carpeta = carpeta_del_dia(salidas, documento)
    carpeta.mkdir(parents=True, exist_ok=True)
    destino = carpeta / nombre_de_archivo(documento)
    if destino.exists():
        return destino
    texto = json.dumps(documento, ensure_ascii=False, indent=2) + "\n"
    with destino.open("x", encoding="utf-8", newline="\n") as archivo:
        archivo.write(texto)
    os.chmod(destino, stat.S_IREAD)
    return destino


def registrar(
    carpeta: Path,
    archivo: Path,
    hash_: str,
    estado: str,
    motivo: str | None,
    en: datetime,
) -> None:
    """Agrega una línea a `registro.jsonl` de la carpeta del archivo."""
    linea = {
        "archivo": archivo.name,
        "hash": hash_,
        "estado": estado,
        "motivo": motivo,
        "en": en.isoformat(timespec="seconds"),
    }
    carpeta.mkdir(parents=True, exist_ok=True)
    with (carpeta / REGISTRO).open("a", encoding="utf-8", newline="\n") as destino:
        destino.write(json.dumps(linea, ensure_ascii=False) + "\n")


def leer_registro(carpeta: Path) -> list[dict[str, Any]]:
    ruta = carpeta / REGISTRO
    if not ruta.is_file():
        return []
    lineas: list[dict[str, Any]] = []
    for texto in ruta.read_text(encoding="utf-8").splitlines():
        try:
            fila = json.loads(texto)
        except ValueError:
            continue
        if isinstance(fila, dict):
            lineas.append(fila)
    return lineas


def guardar_informe(carpeta: Path, informe: Mapping[str, Any]) -> Path:
    """El informe de la última corrida del día (sin nombres de alumnos)."""
    carpeta.mkdir(parents=True, exist_ok=True)
    destino = carpeta / INFORME
    destino.write_text(
        json.dumps(informe, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    return destino


@dataclass(frozen=True)
class ArchivoLocal:
    ruta: Path
    campus: str
    course_id: int
    group_id: int
    fecha_corte: datetime
    estado: str | None  # último estado terminal registrado; None = pendiente

    @property
    def pendiente(self) -> bool:
        return self.estado is None


def _interpretar_nombre(ruta: Path) -> tuple[str, int, int, datetime] | None:
    partes = ruta.stem.split("_")
    if len(partes) != 5:
        return None
    try:
        corte = datetime.strptime(partes[3], "%Y%m%dT%H%M%S").replace(tzinfo=ZONA)
        return partes[0], int(partes[1]), int(partes[2]), corte
    except ValueError:
        return None


def listar_archivos(salidas: Path, dia: str | None = None) -> list[ArchivoLocal]:
    """Todos los snapshots guardados (o los de un día), con su último estado de subida."""
    if not salidas.is_dir():
        return []
    carpetas = [salidas / dia] if dia else sorted(p for p in salidas.iterdir() if p.is_dir())
    archivos: list[ArchivoLocal] = []
    for carpeta in carpetas:
        if not carpeta.is_dir():
            continue
        estados: dict[str, str] = {}
        for fila in leer_registro(carpeta):
            if fila.get("estado") in ESTADOS_TERMINALES:
                estados[str(fila.get("archivo"))] = str(fila["estado"])
        for ruta in sorted(carpeta.glob("*.json")):
            if ruta.name == INFORME:
                continue
            datos = _interpretar_nombre(ruta)
            if datos is None:
                continue
            campus, curso, grupo, corte = datos
            archivos.append(ArchivoLocal(ruta, campus, curso, grupo, corte, estados.get(ruta.name)))
    return archivos


def pendientes(salidas: Path) -> Iterator[ArchivoLocal]:
    return (a for a in listar_archivos(salidas) if a.pendiente)
