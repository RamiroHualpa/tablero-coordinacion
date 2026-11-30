"""Armado de los archivos del generador: snapshots, catálogo, perfiles y manifiesto."""

from __future__ import annotations

import hashlib
from typing import Any

from contrato_tablero import calcular_hash, validar

from . import __version__
from .azar import subsemilla
from .configuracion import Configuracion
from .construir_ejemplos import serializar
from .modelo import Mundo
from .tiempo import DIA, a_fecha, a_iso

HERRAMIENTA = f"generador-sintetico {__version__}"
VERSION_CONTRATO = "1.0.0"

TIPO_CATALOGO = {
    "tp": "tp",
    "parcial": "parcial",
    "recuperatorio": "recuperatorio",
    "tpi": "tpi",
    "cuestionario": "cuestionario",
    "foro": "otro",
}


class SnapshotInvalido(Exception):
    """El generador produjo un documento que el validador rechaza (es un defecto del generador)."""


def fechas_de_corte(cfg: Configuracion, cantidad: int) -> list[int]:
    """`cantidad` cortes semanales consecutivos que terminan en el corte final."""
    from .tiempo import a_segundos

    final = a_segundos(cfg.corte_final)
    return [final - 7 * DIA * (cantidad - 1 - k) for k in range(cantidad)]


def snapshot(mundo: Mundo, campus: int, materia: int, numero: int, corte: int) -> dict[str, Any]:
    """El snapshot de una comisión a la fecha de corte, con su hash y ya validado."""
    cfg = mundo.cfg
    sede = mundo.campus_de(campus)
    asignatura = mundo.materia_de(materia)
    actividades = mundo.actividades[(campus, materia)]
    alumnos = []
    for p in mundo.roster(campus, materia, numero):
        tray = mundo.trayectoria(p, materia)
        estado_materia, fecha_materia = mundo.acceso_materia(p, materia, corte)
        estado_campus, fecha_campus = mundo.acceso_campus(p, corte)
        alumnos.append(
            {
                "moodle_user_id": p.moodle_user_id,
                "apellido": p.apellido,
                "nombres": p.nombres,
                "activo_en_moodle": tray.activo,
                "acceso_materia": estado_materia,
                "ultimo_acceso_materia": fecha_materia,
                "acceso_campus": estado_campus,
                "ultimo_acceso_campus": fecha_campus,
                "resultados": [mundo.resultado(a, tray, corte) for a in actividades],
            }
        )
    documento: dict[str, Any] = {
        "contrato": "seguimiento.snapshot",
        "version": VERSION_CONTRATO,
        "generado": {
            "en": a_iso(corte + 5),
            "herramienta": HERRAMIENTA,
            "modo": "tutor",
            "hash": "0" * 64,
        },
        "fecha_corte": a_iso(corte),
        "campus": {"alias": sede.alias, "url": sede.url},
        "dictado": {
            "moodle_course_id": mundo.id_curso(campus, materia),
            "nombre_curso": f"{asignatura.nombre} ({sede.nombre}, ficticia)",
            "materia_codigo": asignatura.codigo,
            "periodo": cfg.periodo,
            "carrera_codigo": cfg.carrera_codigo,
        },
        "actividades": [a.como_documento() for a in actividades],
        "comisiones": [
            {
                "moodle_group_id": mundo.id_grupo(campus, materia, numero),
                "nombre": f"Comisión {numero}",
                "docentes": mundo.docentes(campus, materia, numero),
                "alumnos": alumnos,
            }
        ],
    }
    documento["generado"]["hash"] = calcular_hash(documento)
    resultado = validar(documento)
    if not resultado.valido:
        detalle = "; ".join(f"{e.codigo} {e.ruta}" for e in resultado.errores[:5])
        raise SnapshotInvalido(f"{mundo.clave(campus, materia, numero)}: {detalle}")
    return documento


def catalogo(mundo: Mundo, semilla: int) -> dict[str, Any]:
    cfg = mundo.cfg
    dictados: list[dict[str, Any]] = []
    comisiones: list[dict[str, Any]] = []
    docentes: dict[tuple[int, int], dict[str, Any]] = {}
    usuarios: list[dict[str, Any]] = [
        {
            "email": "admin@example.edu",
            "nombre": "Admin Ficticio",
            "rol": "admin",
            "alcances": [],
        },
        {
            "email": "coord.tup@example.edu",
            "nombre": "Coordinación de carrera Ficticia",
            "rol": "coordinacion_carrera",
            "alcances": [{"tipo": "carrera", "carrera_codigo": cfg.carrera_codigo}],
        },
        {
            "email": "lectura@example.edu",
            "nombre": "Lectura Ficticia",
            "rol": "lectura",
            "alcances": [{"tipo": "carrera", "carrera_codigo": cfg.carrera_codigo}],
        },
    ]
    for materia in cfg.materias:
        usuarios.append(
            {
                "email": f"coord.materia.{materia.codigo.lower()}@example.edu",
                "nombre": f"Coordinación de {materia.nombre} Ficticia",
                "rol": "coordinacion_materia",
                "alcances": [
                    {
                        "tipo": "dictado",
                        "campus_alias": sede.alias,
                        "materia_codigo": materia.codigo,
                        "moodle_course_id": mundo.id_curso(sede.indice, materia.indice),
                    }
                    for sede in cfg.campus
                    if any(
                        d.campus == sede.indice and d.materia == materia.indice
                        for d in cfg.dictados
                    )
                ],
            }
        )
    for sede_indice, materia_indice, numero in mundo.comisiones():
        sede = mundo.campus_de(sede_indice)
        materia = mundo.materia_de(materia_indice)
        if numero == 1:
            dictados.append(
                {
                    "campus_alias": sede.alias,
                    "materia_codigo": materia.codigo,
                    "moodle_course_id": mundo.id_curso(sede_indice, materia_indice),
                    "nombre_curso": f"{materia.nombre} ({sede.nombre}, ficticia)",
                    "periodo": cfg.periodo,
                    "carrera_codigo": cfg.carrera_codigo,
                    "actividades": [
                        {
                            "cmid": a.cmid,
                            "titulo": a.titulo,
                            "tipo": TIPO_CATALOGO[a.tipo],
                            "obligatoria": a.obligatoria,
                            "vence": a_iso(a.vence),
                        }
                        for a in mundo.actividades[(sede_indice, materia_indice)]
                    ],
                }
            )
        plantel = mundo.docentes(sede_indice, materia_indice, numero)
        for docente in plantel:
            docentes[(sede_indice, docente["moodle_user_id"])] = {
                "campus_alias": sede.alias,
                **docente,
            }
        grupo = mundo.id_grupo(sede_indice, materia_indice, numero)
        comisiones.append(
            {
                "clave": mundo.clave(sede_indice, materia_indice, numero),
                "campus_alias": sede.alias,
                "materia_codigo": materia.codigo,
                "moodle_course_id": mundo.id_curso(sede_indice, materia_indice),
                "moodle_group_id": grupo,
                "nombre": f"Comisión {numero}",
                "alumnos": len(mundo.roster(sede_indice, materia_indice, numero)),
                "docentes": [d["moodle_user_id"] for d in plantel],
            }
        )
        letra = sede.alias.rsplit("-", 1)[-1]
        usuarios.append(
            {
                "email": f"tutor.{letra}{materia_indice + 1}c{numero}@example.edu",
                "nombre": f"Tutor {sede.nombre} {materia.codigo} C{numero} Ficticio",
                "rol": "tutor",
                "alcances": [
                    {
                        "tipo": "comision",
                        "campus_alias": sede.alias,
                        "materia_codigo": materia.codigo,
                        "moodle_group_id": grupo,
                    }
                ],
            }
        )
    return {
        "version": 1,
        "generador": HERRAMIENTA,
        "semilla": semilla,
        "perfil": cfg.nombre,
        "carrera": {"codigo": cfg.carrera_codigo, "nombre": cfg.carrera_nombre},
        "periodo": cfg.periodo,
        "fecha_corte_final": a_iso(mundo.corte_final),
        "campus": [{"alias": c.alias, "url": c.url, "nombre": c.nombre} for c in cfg.campus],
        "materias": [
            {"codigo": m.codigo, "nombre": m.nombre, "orden": m.indice + 1} for m in cfg.materias
        ],
        "dictados": dictados,
        "comisiones": comisiones,
        "docentes": [docentes[k] for k in sorted(docentes)],
        "usuarios": usuarios,
    }


def perfiles(mundo: Mundo, semilla: int) -> dict[str, Any]:
    """Verdad de referencia: el perfil de cada alumno. Nunca viaja dentro de un snapshot."""
    vistos: dict[tuple[int, int], dict[str, Any]] = {}
    for campus, materia, numero in mundo.comisiones():
        for p in mundo.roster(campus, materia, numero):
            hasta = mundo.al_dia_hasta(p)
            vistos[(campus, p.moodle_user_id)] = {
                "campus_alias": mundo.campus_de(campus).alias,
                "moodle_user_id": p.moodle_user_id,
                "perfil": p.perfil,
                "materias": [
                    mundo.materia_de(m).codigo for m in p.materias if mundo.existe(campus, m, p.cn)
                ],
                "giro": p.giro,
                "al_dia_hasta": None if hasta is None else a_iso(hasta),
            }
    return {
        "version": 1,
        "generador": HERRAMIENTA,
        "semilla": semilla,
        "vigente_en": a_iso(mundo.corte_final),
        "alumnos": [vistos[k] for k in sorted(vistos)],
    }


def construir(cfg: Configuracion, semilla: int, cortes: int = 1) -> dict[str, str]:
    """Todos los archivos del conjunto: ruta relativa a la salida -> contenido (UTF-8, LF)."""
    if cortes < 1:
        raise ValueError("--cortes debe ser al menos 1")
    mundo = Mundo(cfg, semilla)
    archivos: dict[str, str] = {}
    entradas: list[dict[str, Any]] = []

    def agregar(ruta: str, documento: dict[str, Any], comision: str, corte: int) -> None:
        contenido = serializar(documento)
        archivos[ruta] = contenido
        comision_doc = documento["comisiones"][0]
        alumnos = comision_doc["alumnos"]
        entradas.append(
            {
                "ruta": ruta,
                "tipo": "snapshot",
                "comision": comision,
                "fecha_corte": a_iso(corte),
                "hash_snapshot": documento["generado"]["hash"],
                "alumnos": len(alumnos),
                "actividades": len(documento["actividades"]),
                "resultados": sum(len(a["resultados"]) for a in alumnos),
                "sha256": hashlib.sha256(contenido.encode("utf-8")).hexdigest(),
                "bytes": len(contenido.encode("utf-8")),
            }
        )

    para_serie = {
        corte: carpeta for carpeta, corte in ((a_fecha(c), c) for c in fechas_de_corte(cfg, cortes))
    }
    del para_serie  # (solo para validar `cortes`; las rutas se arman abajo)
    cache: dict[tuple[int, int, int, int], dict[str, Any]] = {}

    def obtener(campus: int, materia: int, numero: int, corte: int) -> dict[str, Any]:
        clave = (campus, materia, numero, corte)
        if clave not in cache:
            cache[clave] = snapshot(mundo, campus, materia, numero, corte)
        return cache[clave]

    for corte in fechas_de_corte(cfg, cortes):
        for campus, materia, numero in mundo.comisiones():
            clave = mundo.clave(campus, materia, numero)
            documento = obtener(campus, materia, numero, corte)
            agregar(f"cortes/{a_fecha(corte)}/{clave}.json", documento, clave, corte)
    if cfg.serie_comision is not None:
        for campus, materia, numero in mundo.comisiones():
            clave = mundo.clave(campus, materia, numero)
            if clave != cfg.serie_comision:
                continue
            for corte in fechas_de_corte(cfg, cfg.serie_cortes):
                documento = obtener(campus, materia, numero, corte)
                agregar(f"serie/{a_fecha(corte)}/{clave}.json", documento, clave, corte)
                cache.pop((campus, materia, numero, corte), None)
        if not any(e["ruta"].startswith("serie/") for e in entradas):
            raise ValueError(f"serie_comision {cfg.serie_comision!r} no existe en la configuración")

    for ruta, documento in (
        ("catalogo.json", catalogo(mundo, semilla)),
        ("perfiles.json", perfiles(mundo, semilla)),
    ):
        contenido = serializar(documento)
        archivos[ruta] = contenido
        registros = len(
            documento["alumnos"] if ruta == "perfiles.json" else documento["comisiones"]
        )
        entradas.append(
            {
                "ruta": ruta,
                "tipo": ruta.removesuffix(".json"),
                "registros": registros,
                "sha256": hashlib.sha256(contenido.encode("utf-8")).hexdigest(),
                "bytes": len(contenido.encode("utf-8")),
            }
        )

    snapshots = [e for e in entradas if e["tipo"] == "snapshot"]
    manifiesto = {
        "version": 1,
        "generador": HERRAMIENTA,
        "semilla": semilla,
        "perfil": cfg.nombre,
        "cortes": [a_iso(c) for c in fechas_de_corte(cfg, cortes)],
        "huella_configuracion": f"{subsemilla(semilla, cfg.nombre):016x}",
        "totales": {
            "archivos": len(entradas),
            "snapshots": len(snapshots),
            "alumnos": sum(e["alumnos"] for e in snapshots),
            "resultados": sum(e["resultados"] for e in snapshots),
            "bytes": sum(e["bytes"] for e in entradas),
        },
        "archivos": sorted(entradas, key=lambda e: str(e["ruta"])),
    }
    archivos["manifiesto.json"] = serializar(manifiesto)
    return archivos
