"""Documentos de prueba armados en memoria (los corpus versionados viven en contrato/ejemplos/)."""

from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

from contrato_tablero import calcular_hash

RAIZ_CONTRATO = Path(__file__).resolve().parents[2]
CARPETA_EJEMPLOS = RAIZ_CONTRATO / "ejemplos"
CARPETA_ESQUEMA = RAIZ_CONTRATO / "schema"

CORTE = "2026-11-20T10:00:00-03:00"


def con_hash(documento: dict[str, Any]) -> dict[str, Any]:
    documento["generado"]["hash"] = calcular_hash(documento)
    return documento


def resultado(cmid: int, **cambios: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "cmid": cmid,
        "entrega": "entregada",
        "entregada_en": "2026-09-01T20:00:00-03:00",
        "correccion": "corregida",
        "nota": 80,
        "nota_texto": "80,00",
        "calificada_en": "2026-09-03T10:00:00-03:00",
    }
    base.update(cambios)
    return base


def alumno(identificador: int, cmids: list[int], **cambios: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "moodle_user_id": identificador,
        "apellido": "Ficticio",
        "nombres": f"Alumno {identificador}",
        "activo_en_moodle": True,
        "acceso_materia": "registrado",
        "ultimo_acceso_materia": "2026-11-19T21:10:00-03:00",
        "acceso_campus": "registrado",
        "ultimo_acceso_campus": "2026-11-20T08:00:00-03:00",
        "resultados": [resultado(cmid) for cmid in cmids],
    }
    base.update(cambios)
    return base


def documento_base() -> dict[str, Any]:
    """Snapshot válido: 2 actividades (una con escala), 1 comisión, 1 docente y 2 alumnos."""
    documento: dict[str, Any] = {
        "contrato": "seguimiento.snapshot",
        "version": "1.0.0",
        "generado": {
            "en": CORTE,
            "herramienta": "pruebas-contrato 0.1.0",
            "modo": "tutor",
            "hash": "0" * 64,
        },
        "fecha_corte": CORTE,
        "campus": {"alias": "sede-a", "url": "https://campus-a.example.edu"},
        "dictado": {
            "moodle_course_id": 9001,
            "nombre_curso": "Programación de prueba",
            "materia_codigo": "PROG1",
            "periodo": "2026-2C",
        },
        "actividades": [
            {
                "cmid": 90001,
                "modulo": "assign",
                "titulo": "TP 1 ficticio",
                "seccion": "Unidad 1",
                "vence": "2026-09-01T23:59:00-03:00",
                "nota_max": 100,
                "escala": None,
                "visible": True,
            },
            {
                "cmid": 90002,
                "modulo": "quiz",
                "titulo": "Cuestionario 1 ficticio",
                "seccion": None,
                "vence": None,
                "nota_max": 3,
                "escala": {"nombre": "Concepto", "valores": ["Malo", "Regular", "Bueno"]},
                "visible": True,
            },
        ],
        "comisiones": [
            {
                "moodle_group_id": 9101,
                "nombre": "Comisión ficticia 1",
                "docentes": [
                    {"moodle_user_id": 900001, "nombre": "Docente, Ficticio", "rol": "tutor"}
                ],
                "alumnos": [
                    alumno(
                        900101,
                        [90001, 90002],
                    ),
                    alumno(
                        900102,
                        [90001, 90002],
                        acceso_materia="nunca",
                        ultimo_acceso_materia=None,
                        acceso_campus="sin_dato",
                        ultimo_acceso_campus=None,
                    ),
                ],
            }
        ],
    }
    documento["comisiones"][0]["alumnos"][0]["resultados"][1] = resultado(
        90002, nota=2, nota_texto="Regular"
    )
    documento["comisiones"][0]["alumnos"][1]["resultados"] = [
        resultado(
            90001,
            entrega="sin_entrega",
            entregada_en=None,
            correccion="pendiente",
            nota=None,
            nota_texto=None,
            calificada_en=None,
        ),
        resultado(
            90002,
            entrega="no_aplica",
            entregada_en=None,
            correccion="no_aplica",
            nota=None,
            nota_texto=None,
            calificada_en=None,
        ),
    ]
    return con_hash(documento)


def modificado(documento: dict[str, Any], *cambios: tuple[str, Any]) -> dict[str, Any]:
    """Copia profunda con cambios `("/ruta/0/clave", valor)` y el hash recalculado."""
    copia = copy.deepcopy(documento)
    for ruta, valor in cambios:
        partes = ruta.strip("/").split("/")
        destino: Any = copia
        for parte in partes[:-1]:
            destino = destino[int(parte)] if isinstance(destino, list) else destino[parte]
        ultima = partes[-1]
        if isinstance(destino, list):
            destino[int(ultima)] = valor
        else:
            destino[ultima] = valor
    return con_hash(copia)


def volumen(alumnos: int, actividades: int) -> dict[str, Any]:
    """Snapshot válido de una comisión con la matriz alumno x actividad completa."""
    cmids = [90001 + i for i in range(actividades)]
    documento = documento_base()
    documento["actividades"] = [
        {
            "cmid": cmid,
            "modulo": "assign",
            "titulo": f"Actividad {cmid}",
            "seccion": "Unidad 1",
            "vence": "2026-09-01T23:59:00-03:00",
            "nota_max": 100,
            "escala": None,
            "visible": True,
        }
        for cmid in cmids
    ]
    documento["comisiones"][0]["alumnos"] = [alumno(900101 + i, cmids) for i in range(alumnos)]
    return con_hash(documento)
