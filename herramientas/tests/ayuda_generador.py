"""Ayudas de las pruebas del generador sintético: leer un conjunto y evaluar perfiles."""

from __future__ import annotations

import json
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

RAIZ = Path(__file__).resolve().parents[2]
CARPETA_SINTETICOS = RAIZ / "contrato" / "ejemplos" / "sinteticos"
SEMILLA = 20261129

Documento = dict[str, Any]


def instante(texto: str) -> datetime:
    return datetime.fromisoformat(texto)


class Conjunto:
    """Un conjunto generado (ruta -> texto) con sus JSON ya leídos."""

    def __init__(self, archivos: dict[str, str]) -> None:
        self.archivos = archivos
        self.catalogo: Documento = json.loads(archivos["catalogo.json"])
        self.perfiles: Documento = json.loads(archivos["perfiles.json"])
        self.manifiesto: Documento = json.loads(archivos["manifiesto.json"])
        self.snapshots: dict[str, Documento] = {
            ruta: json.loads(texto)
            for ruta, texto in archivos.items()
            if ruta.startswith(("cortes/", "serie/"))
        }
        self.fechas = sorted({r.split("/")[1] for r in self.snapshots if r.startswith("cortes/")})
        self.perfil_de: dict[tuple[str, int], str] = {
            (a["campus_alias"], a["moodle_user_id"]): a["perfil"] for a in self.perfiles["alumnos"]
        }
        self.tipos: dict[tuple[str, int], tuple[str, bool]] = {
            (d["campus_alias"], a["cmid"]): (a["tipo"], a["obligatoria"])
            for d in self.catalogo["dictados"]
            for a in d["actividades"]
        }

    def del_corte(self, fecha: str) -> list[tuple[str, Documento]]:
        return sorted((r, d) for r, d in self.snapshots.items() if r.startswith(f"cortes/{fecha}/"))

    def ultimo_corte(self) -> list[tuple[str, Documento]]:
        return self.del_corte(self.fechas[-1])

    def alumnos_del_corte(self, fecha: str) -> list[tuple[Documento, Documento]]:
        """(snapshot, alumno) de todas las comisiones de un corte."""
        return [
            (doc, alumno)
            for _, doc in self.del_corte(fecha)
            for alumno in doc["comisiones"][0]["alumnos"]
        ]


def dias_desde_acceso(doc: Documento, alumno: Documento) -> float | None:
    """Días entre el último acceso a la materia y el corte, o `None` si no hay fecha."""
    fecha = alumno["ultimo_acceso_materia"]
    if fecha is None:
        return None
    return (instante(doc["fecha_corte"]) - instante(fecha)) / timedelta(days=1)


def obligatorias_sin_entregar(conjunto: Conjunto, doc: Documento, alumno: Documento) -> int:
    """Cantidad de actividades obligatorias ya vencidas que el alumno no entregó."""
    corte = instante(doc["fecha_corte"])
    alias = doc["campus"]["alias"]
    vencidas = {
        a["cmid"]
        for a in doc["actividades"]
        if instante(a["vence"]) <= corte and conjunto.tipos[(alias, a["cmid"])][1]
    }
    return sum(
        1 for r in alumno["resultados"] if r["cmid"] in vencidas and r["entrega"] != "entregada"
    )


def entregas_en_las_ultimas_dos(doc: Documento, alumno: Documento) -> int:
    """Entregas del alumno en las dos últimas actividades vencidas (de cualquier tipo)."""
    corte = instante(doc["fecha_corte"])
    vencidas = sorted(
        (a for a in doc["actividades"] if instante(a["vence"]) <= corte),
        key=lambda a: a["vence"],
    )
    ultimas = {a["cmid"] for a in vencidas[-2:]}
    return sum(
        1 for r in alumno["resultados"] if r["cmid"] in ultimas and r["entrega"] == "entregada"
    )


def cumple_perfil(conjunto: Conjunto, perfil: str, doc: Documento, alumno: Documento) -> bool:
    """Si el alumno cumple en este corte las condiciones documentadas de su perfil."""
    dias = dias_desde_acceso(doc, alumno)
    faltan = obligatorias_sin_entregar(conjunto, doc, alumno)
    sin_acceso_conocido = alumno["acceso_materia"] != "registrado"
    if perfil == "al_dia":
        return faltan == 0 and dias is not None and dias <= 7
    if perfil == "atrasado":
        return faltan == 1 and (sin_acceso_conocido or (dias is not None and dias <= 14))
    if perfil == "en_riesgo":
        return faltan >= 2 and (sin_acceso_conocido or (dias is not None and 8 <= dias <= 21))
    if perfil == "abandono":
        return (sin_acceso_conocido or (dias is not None and dias > 21)) and (
            entregas_en_las_ultimas_dos(doc, alumno) == 0
        )
    return not alumno["activo_en_moodle"]
