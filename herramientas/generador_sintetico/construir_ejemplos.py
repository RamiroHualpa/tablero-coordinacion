"""Construye el corpus de ejemplos del contrato (`contrato/ejemplos/`).

Parte de los documentos válidos de abajo y deriva cada inválido aplicando UNA mutación y recalculando
el hash, de modo que el único error sea el buscado (salvo `HASH_NO_COINCIDE`, donde no se recalcula).
Es determinista: regenerar produce los mismos archivos byte a byte.

Uso (desde la raíz del repositorio):

    python herramientas/generador_sintetico/construir_ejemplos.py            # escribe los archivos
    python herramientas/generador_sintetico/construir_ejemplos.py --verificar  # falla si difieren

Todos los datos son ficticios: ids en rangos reservados, dominios `example.edu`, nombres inventados.
"""

from __future__ import annotations

import argparse
import copy
import json
import re
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from contrato_tablero import calcular_hash

RAIZ = Path(__file__).resolve().parents[2]
CARPETA_EJEMPLOS = RAIZ / "contrato" / "ejemplos"

Documento = dict[str, Any]

CORTE = "2026-11-20T10:00:00-03:00"
GENERADO = "2026-11-20T10:00:05-03:00"


# --- piezas de documentos válidos ----------------------------------------------------------------


def _generado(modo: str = "tutor") -> Documento:
    return {
        "en": GENERADO,
        "herramienta": "ejemplos-contrato 1.0.0",
        "modo": modo,
        "hash": "0" * 64,
    }


def _actividad(cmid: int, titulo: str, **cambios: Any) -> Documento:
    base: Documento = {
        "cmid": cmid,
        "modulo": "assign",
        "titulo": titulo,
        "seccion": "Unidad 1",
        "vence": "2026-09-01T23:59:00-03:00",
        "nota_max": 100,
        "escala": None,
        "visible": True,
    }
    base.update(cambios)
    return base


def _resultado(cmid: int, **cambios: Any) -> Documento:
    base: Documento = {
        "cmid": cmid,
        "entrega": "entregada",
        "entregada_en": "2026-08-30T20:00:00-03:00",
        "correccion": "corregida",
        "nota": 80,
        "nota_texto": "80,00",
        "calificada_en": "2026-09-03T10:00:00-03:00",
    }
    base.update(cambios)
    return base


SIN_ENTREGA: Documento = {
    "entrega": "sin_entrega",
    "entregada_en": None,
    "correccion": "pendiente",
    "nota": None,
    "nota_texto": None,
    "calificada_en": None,
}
NO_APLICA: Documento = {
    "entrega": "no_aplica",
    "entregada_en": None,
    "correccion": "no_aplica",
    "nota": None,
    "nota_texto": None,
    "calificada_en": None,
}
PENDIENTE: Documento = {
    "correccion": "pendiente",
    "nota": None,
    "nota_texto": None,
    "calificada_en": None,
}


def _alumno(
    identificador: int, apellido: str, nombres: str, resultados: list[Documento], **cambios: Any
) -> Documento:
    base: Documento = {
        "moodle_user_id": identificador,
        "apellido": apellido,
        "nombres": nombres,
        "activo_en_moodle": True,
        "acceso_materia": "registrado",
        "ultimo_acceso_materia": "2026-11-19T21:10:00-03:00",
        "acceso_campus": "registrado",
        "ultimo_acceso_campus": "2026-11-20T08:00:00-03:00",
        "resultados": resultados,
    }
    base.update(cambios)
    return base


def _docente(identificador: int, nombre: str, rol: str = "tutor") -> Documento:
    return {"moodle_user_id": identificador, "nombre": nombre, "rol": rol}


def _documento(
    actividades: list[Documento],
    comisiones: list[Documento],
    *,
    modo: str = "tutor",
    campus: str = "sede-a",
    **extra: Any,
) -> Documento:
    documento: Documento = {
        "contrato": "seguimiento.snapshot",
        "version": "1.0.0",
        "generado": _generado(modo),
        "fecha_corte": CORTE,
        "campus": {"alias": campus, "url": f"https://campus-{campus[-1]}.example.edu"},
        "dictado": {
            "moodle_course_id": 9001,
            "nombre_curso": "Programación I (ejemplo)",
            "materia_codigo": "PROG1",
            "periodo": "2026-2C",
        },
        "actividades": actividades,
        "comisiones": comisiones,
    }
    documento.update(extra)
    return documento


# --- documentos válidos ----------------------------------------------------------------------------


def valido_minimo() -> Documento:
    return _documento(
        [_actividad(90001, "TP 1: Variables")],
        [{"moodle_group_id": 9101, "nombre": "Comisión ejemplo 1", "docentes": [], "alumnos": []}],
    )


def valido_completo() -> Documento:
    actividades = [
        _actividad(90001, "TP 1: Variables"),
        _actividad(90002, "Cuestionario 1", modulo="quiz", vence=None, nota_max=10),
        _actividad(
            90003, "Foro de consultas", modulo="forum", seccion=None, vence=None, nota_max=None
        ),
    ]
    alumnos = [
        _alumno(
            900101,
            "Alumna-Ejemplo",
            "Uno Ficticia",
            [
                _resultado(90001, nota=80.0),
                _resultado(90002, nota=7.5, nota_texto="7,50"),
                _resultado(90003, **NO_APLICA),
            ],
        ),
        _alumno(
            900102,
            "Alumno-Ejemplo",
            "Dos Ficticio",
            [
                _resultado(90001, entrega="borrador", **PENDIENTE),
                _resultado(90002, **SIN_ENTREGA),
                _resultado(90003, **NO_APLICA),
            ],
        ),
        _alumno(
            900103,
            "Alumno-Ejemplo",
            "Tres Ficticio",
            [
                _resultado(90001, **SIN_ENTREGA),
                _resultado(90002, **SIN_ENTREGA),
                _resultado(90003, **NO_APLICA),
            ],
            acceso_materia="nunca",
            ultimo_acceso_materia=None,
        ),
        _alumno(
            900104,
            "Alumna-Ejemplo",
            "Cuatro Ficticia",
            [
                _resultado(90001, **SIN_ENTREGA),
                _resultado(90002, **SIN_ENTREGA),
                _resultado(90003, **NO_APLICA),
            ],
            activo_en_moodle=False,
            acceso_materia="sin_dato",
            ultimo_acceso_materia=None,
            acceso_campus="sin_dato",
            ultimo_acceso_campus=None,
        ),
        _alumno(
            900105,
            "Alumno-Ejemplo",
            "Cinco Ficticio",
            [
                _resultado(90001, **PENDIENTE),
                _resultado(90002, nota=10, nota_texto="10,00"),
                _resultado(90003, **NO_APLICA),
            ],
        ),
    ]
    comision = {
        "moodle_group_id": 9101,
        "nombre": "Comisión ejemplo 1",
        "docentes": [
            _docente(900001, "Docente Ficticio, Uno"),
            _docente(900002, "Docente Ficticia, Dos", "profesor"),
        ],
        "alumnos": alumnos,
    }
    documento = _documento(actividades, [comision])
    documento["dictado"]["carrera_codigo"] = "TUP"
    return documento


def valido_varias_comisiones() -> Documento:
    actividades = [_actividad(90001, "TP 1: Variables"), _actividad(90002, "TP 2: Condicionales")]
    comisiones = []
    for numero in range(1, 4):
        base = 900200 + numero * 10
        alumnos = [
            _alumno(
                base + i,
                "Alumno-Ejemplo",
                f"Comision{numero} N{i} Ficticio",
                [_resultado(90001), _resultado(90002, **SIN_ENTREGA)],
            )
            for i in range(1, 3)
        ]
        # El alumno 900301 cursa también en la comisión 2: la unicidad es por comisión.
        if numero == 2:
            alumnos.append(
                _alumno(
                    900301,
                    "Alumno-Ejemplo",
                    "Dos Comisiones Ficticio",
                    [_resultado(90001), _resultado(90002)],
                )
            )
        if numero == 1:
            alumnos.append(
                _alumno(
                    900301,
                    "Alumno-Ejemplo",
                    "Dos Comisiones Ficticio",
                    [_resultado(90001), _resultado(90002)],
                )
            )
        comisiones.append(
            {
                "moodle_group_id": 9100 + numero,
                "nombre": f"Comisión ejemplo {numero}",
                "docentes": [_docente(900000 + numero, f"Docente Ficticio, {numero}")],
                "alumnos": alumnos,
            }
        )
    return _documento(actividades, comisiones, modo="materia")


def valido_con_extensiones() -> Documento:
    documento = valido_completo()
    documento["extensiones"] = {
        "tutor_n4": {"version": 1, "episodios": 12, "temas": ["bucles", "listas"]},
        "planilla_turnos": {"turno": "noche"},
    }
    documento["comisiones"][0]["alumnos"][0]["extensiones"] = {
        "tutor_n4": {"consultas": 3, "ultima": "2026-11-18T22:00:00-03:00"}
    }
    return documento


def valido_escala_no_numerica() -> Documento:
    escala = {"nombre": "Concepto", "valores": ["Desaprobado", "Aprobado", "Destacado"]}
    actividades = [
        _actividad(90001, "TP 1: Variables", nota_max=3, escala=escala),
        _actividad(90002, "TP 2: Condicionales"),
    ]
    alumnos = [
        _alumno(
            900101,
            "Alumna-Ejemplo",
            "Uno Ficticia",
            [_resultado(90001, nota=3, nota_texto="Destacado"), _resultado(90002)],
        ),
        _alumno(
            900102,
            "Alumno-Ejemplo",
            "Dos Ficticio",
            [_resultado(90001, nota=1, nota_texto="Desaprobado"), _resultado(90002)],
        ),
        _alumno(
            900103,
            "Alumno-Ejemplo",
            "Tres Ficticio",
            [_resultado(90001, nota=2, nota_texto=None), _resultado(90002, **SIN_ENTREGA)],
        ),
    ]
    comision = {
        "moodle_group_id": 9101,
        "nombre": "Comisión ejemplo 1",
        "docentes": [_docente(900001, "Docente Ficticio, Uno")],
        "alumnos": alumnos,
    }
    return _documento(actividades, [comision])


def valido_unicode() -> Documento:
    actividades = [
        _actividad(
            90001, "Introducción: ¿qué es un algoritmo? 😀", seccion="Unidad 1 – Conceptos básicos"
        ),
        _actividad(90002, "Práctica de texto\ncon salto de línea y\ttabulación", seccion=None),
    ]
    alumnos = [
        _alumno(
            900101,
            "Ñandú-Müller",
            "José María Ñoño",
            [_resultado(90001, nota_texto="80,00 ✓"), _resultado(90002)],
        ),
        _alumno(
            900102, "Çelik", "Ángel Üne", [_resultado(90001), _resultado(90002, **SIN_ENTREGA)]
        ),
        _alumno(900103, "山田", "花子", [_resultado(90001), _resultado(90002)]),
        _alumno(
            900104, 'O\'Brien "Ejemplo"', "Ana \\ Barra", [_resultado(90001), _resultado(90002)]
        ),
    ]
    comision = {
        "moodle_group_id": 9101,
        "nombre": "Comisión «ñandú» 😀",
        "docentes": [_docente(900001, "Docente Ficticia, Ángela")],
        "alumnos": alumnos,
    }
    return _documento(actividades, [comision])


def valido_fechas_limite() -> Documento:
    """Fechas con Z, fracción de segundo, desfase positivo, 29 de febrero y diferencia de 300 s con el corte."""
    actividades = [_actividad(90001, "TP 1: Variables", vence="2024-02-29T23:59:59.123456Z")]
    alumno = _alumno(
        900101,
        "Alumno-Ejemplo",
        "Uno Ficticio",
        [
            _resultado(
                90001,
                entregada_en="2026-11-20T10:05:00-03:00",
                calificada_en="2026-11-20T15:00:00+02:00",
            )
        ],
        ultimo_acceso_materia="2026-11-20T13:00:00Z",
        ultimo_acceso_campus="2026-11-20T18:35:00+05:30",
    )
    comision = {
        "moodle_group_id": 9101,
        "nombre": "Comisión ejemplo 1",
        "docentes": [],
        "alumnos": [alumno],
    }
    return _documento(actividades, [comision], modo="coordinacion")


VALIDOS: dict[str, tuple[Callable[[], Documento], str]] = {
    "minimo": (valido_minimo, "Un dictado con una actividad y una comisión sin alumnos."),
    "completo": (
        valido_completo,
        "Cinco alumnos con entregas, borradores, sin entrega, no aplica y los tres estados de acceso.",
    ),
    "varias_comisiones": (
        valido_varias_comisiones,
        "Tres comisiones en modo materia; un alumno cursa en dos comisiones.",
    ),
    "con_extensiones": (
        valido_con_extensiones,
        "Bloques de extensiones en la raíz y en un alumno.",
    ),
    "escala_no_numerica": (
        valido_escala_no_numerica,
        "Una actividad con escala no numérica: la nota es la posición del valor.",
    ),
    "unicode": (
        valido_unicode,
        "Tildes, eñes, ideogramas, símbolos fuera del plano básico, comillas, barra invertida, saltos de línea.",
    ),
    "fechas_limite": (
        valido_fechas_limite,
        "Zonas horarias distintas, fracciones de segundo, 29 de febrero y tolerancia de 300 s.",
    ),
}


# --- inválidos ---------------------------------------------------------------------------------------

Mutacion = Callable[[Documento], None]


@dataclass(frozen=True)
class Invalido:
    id: str
    base: str
    descripcion: str
    codigos: tuple[str, ...]
    rutas: tuple[str, ...]
    mutar: Mutacion
    recalcular_hash: bool = True
    texto_crudo: str | None = None
    extras: dict[str, Any] = field(default_factory=dict)


ALUMNO0 = "/comisiones/0/alumnos/0"
RESULTADO0 = f"{ALUMNO0}/resultados/0"


def _alumno0(d: Documento) -> Documento:
    alumno: Documento = d["comisiones"][0]["alumnos"][0]
    return alumno


def _fijar(ruta: str, valor: Any) -> Mutacion:
    """Mutación que asigna `valor` en `ruta` (JSON Pointer simple)."""

    def mutar(d: Documento) -> None:
        partes = ruta.strip("/").split("/")
        destino: Any = d
        for parte in partes[:-1]:
            destino = destino[int(parte)] if isinstance(destino, list) else destino[parte]
        if isinstance(destino, list):
            destino[int(partes[-1])] = copy.deepcopy(valor)
        else:
            destino[partes[-1]] = copy.deepcopy(valor)

    return mutar


def _quitar(ruta: str) -> Mutacion:
    def mutar(d: Documento) -> None:
        partes = ruta.strip("/").split("/")
        destino: Any = d
        for parte in partes[:-1]:
            destino = destino[int(parte)] if isinstance(destino, list) else destino[parte]
        del destino[partes[-1]]

    return mutar


def _varias(*mutaciones: Mutacion) -> Mutacion:
    def mutar(d: Documento) -> None:
        for mutacion in mutaciones:
            mutacion(d)

    return mutar


def _agregar_actividad_duplicada(d: Documento) -> None:
    d["actividades"].append(copy.deepcopy(d["actividades"][0]))


def _agregar_comision_duplicada(d: Documento) -> None:
    d["comisiones"].append(copy.deepcopy(d["comisiones"][0]))


def _agregar_alumno_duplicado(d: Documento) -> None:
    d["comisiones"][0]["alumnos"].append(copy.deepcopy(_alumno0(d)))


def _agregar_docente_duplicado(d: Documento) -> None:
    d["comisiones"][0]["docentes"].append(copy.deepcopy(d["comisiones"][0]["docentes"][0]))


def _agregar_resultado_duplicado(d: Documento) -> None:
    _alumno0(d)["resultados"].append(copy.deepcopy(_alumno0(d)["resultados"][0]))


def _agregar_resultado_inexistente(d: Documento) -> None:
    extra = copy.deepcopy(_alumno0(d)["resultados"][0])
    extra["cmid"] = 99999
    _alumno0(d)["resultados"].append(extra)


def _quitar_ultimo_resultado(d: Documento) -> None:
    _alumno0(d)["resultados"].pop()


def _alterar_nota_sin_rehacer_hash(d: Documento) -> None:
    _alumno0(d)["resultados"][0]["nota"] = 81


def _inflar_extensiones(d: Documento) -> None:
    d["extensiones"] = {"fuente_x": {"relleno": "x" * 270_000}}


def _escala_con_nota_max_distinto(d: Documento) -> None:
    d["actividades"][0]["nota_max"] = 4


MD = "completo"
ES = "escala_no_numerica"


def invalidos() -> list[Invalido]:
    lista: list[Invalido] = [
        # --- versión y entrada
        Invalido(
            "version_no_soportada_mayor",
            MD,
            "Versión mayor 2 en un receptor que solo conoce la 1.",
            ("VERSION_NO_SOPORTADA",),
            ("/version",),
            _fijar("/version", "2.0.0"),
        ),
        Invalido(
            "version_no_soportada_malformada",
            MD,
            "Versión sin parche.",
            ("VERSION_NO_SOPORTADA",),
            ("/version",),
            _fijar("/version", "1.0"),
        ),
        Invalido(
            "version_no_soportada_menor_nueva",
            MD,
            "Menor 1.1.0 posterior a la máxima conocida (1.0.x).",
            ("VERSION_NO_SOPORTADA",),
            ("/version",),
            _fijar("/version", "1.1.0"),
        ),
        Invalido(
            "json_invalido",
            MD,
            "Texto truncado que no es JSON.",
            ("JSON_INVALIDO",),
            ("",),
            lambda d: None,
            texto_crudo='{"contrato": "seguimiento.snapshot", "version": "1.0.0",\n',
        ),
        # --- esquema
        Invalido(
            "esquema_contrato_equivocado",
            MD,
            "El campo contrato vale otro nombre.",
            ("ESQUEMA",),
            ("/contrato",),
            _fijar("/contrato", "otro.contrato"),
        ),
        Invalido(
            "esquema_modo_desconocido",
            MD,
            "generado.modo fuera de la enumeración.",
            ("ESQUEMA",),
            ("/generado/modo",),
            _fijar("/generado/modo", "administrador"),
        ),
        Invalido(
            "esquema_hash_mal_formado",
            MD,
            "generado.hash de 63 caracteres.",
            ("ESQUEMA",),
            ("/generado/hash",),
            _fijar("/generado/hash", "a" * 63),
            recalcular_hash=False,
        ),
        Invalido(
            "esquema_fecha_sin_zona",
            MD,
            "fecha_corte sin zona horaria.",
            ("ESQUEMA",),
            ("/fecha_corte",),
            _fijar("/fecha_corte", "2026-11-20T10:00:00"),
        ),
        Invalido(
            "esquema_alias_invalido",
            MD,
            "campus.alias con mayúsculas y espacio.",
            ("ESQUEMA",),
            ("/campus/alias",),
            _fijar("/campus/alias", "TUPaD Central"),
        ),
        Invalido(
            "esquema_modulo_fuera_de_enumeracion",
            MD,
            "modulo scorm no pertenece a la enumeración.",
            ("ESQUEMA",),
            ("/actividades/0/modulo",),
            _fijar("/actividades/0/modulo", "scorm"),
        ),
        Invalido(
            "esquema_sin_comisiones",
            MD,
            "La lista de comisiones está vacía.",
            ("ESQUEMA",),
            ("/comisiones",),
            _fijar("/comisiones", []),
        ),
        Invalido(
            "esquema_acceso_omitido",
            MD,
            "Un alumno omite acceso_materia.",
            ("ESQUEMA",),
            (ALUMNO0,),
            _quitar(f"{ALUMNO0}/acceso_materia"),
        ),
        Invalido(
            "esquema_propiedad_omitida",
            MD,
            "Un resultado omite nota_texto en lugar de enviarla nula.",
            ("ESQUEMA",),
            (RESULTADO0,),
            _quitar(f"{RESULTADO0}/nota_texto"),
        ),
        Invalido(
            "esquema_acceso_fuera_de_enumeracion",
            MD,
            "acceso_campus vale desconocido.",
            ("ESQUEMA",),
            (f"{ALUMNO0}/acceso_campus",),
            _fijar(f"{ALUMNO0}/acceso_campus", "desconocido"),
        ),
        Invalido(
            "esquema_email_en_alumno",
            MD,
            "Un alumno trae la propiedad email (dato personal prohibido).",
            ("ESQUEMA",),
            (ALUMNO0,),
            _fijar(f"{ALUMNO0}/email", "alumno.ficticio@example.edu"),
        ),
        Invalido(
            "esquema_propiedad_desconocida",
            MD,
            "Propiedad adicional en la raíz.",
            ("ESQUEMA",),
            ("",),
            _fijar("/notas_internas", "x"),
        ),
        Invalido(
            "esquema_extension_no_objeto",
            MD,
            "Una clave de extensiones tiene valor numérico.",
            ("ESQUEMA",),
            ("/extensiones/fuente_x",),
            _fijar("/extensiones", {"fuente_x": 5}),
        ),
        Invalido(
            "esquema_condicion_derivada",
            MD,
            "Un alumno trae una condición derivada (en_riesgo).",
            ("ESQUEMA",),
            (ALUMNO0,),
            _fijar(f"{ALUMNO0}/en_riesgo", True),
        ),
        # --- coherencia: unicidad y matriz
        Invalido(
            "actividad_duplicada",
            MD,
            "Una actividad repite el cmid de otra.",
            ("ACTIVIDAD_DUPLICADA",),
            ("/actividades/3",),
            _agregar_actividad_duplicada,
        ),
        Invalido(
            "comision_duplicada",
            MD,
            "Dos comisiones comparten moodle_group_id.",
            ("COMISION_DUPLICADA",),
            ("/comisiones/1",),
            _agregar_comision_duplicada,
        ),
        Invalido(
            "alumno_duplicado",
            MD,
            "Un alumno figura dos veces en la misma comisión.",
            ("ALUMNO_DUPLICADO",),
            ("/comisiones/0/alumnos/5",),
            _agregar_alumno_duplicado,
        ),
        Invalido(
            "docente_duplicado",
            MD,
            "Un docente figura dos veces en la misma comisión.",
            ("DOCENTE_DUPLICADO",),
            ("/comisiones/0/docentes/2",),
            _agregar_docente_duplicado,
        ),
        Invalido(
            "resultado_duplicado",
            MD,
            "Un alumno tiene dos resultados para la misma actividad.",
            ("RESULTADO_DUPLICADO",),
            (f"{ALUMNO0}/resultados/3",),
            _agregar_resultado_duplicado,
        ),
        Invalido(
            "resultado_actividad_inexistente",
            MD,
            "Un resultado referencia un cmid ausente de actividades.",
            ("RESULTADO_ACTIVIDAD_INEXISTENTE",),
            (f"{ALUMNO0}/resultados/3",),
            _agregar_resultado_inexistente,
        ),
        Invalido(
            "matriz_incompleta",
            MD,
            "Un alumno no tiene el resultado de la última actividad.",
            ("MATRIZ_INCOMPLETA",),
            (ALUMNO0,),
            _quitar_ultimo_resultado,
        ),
        # --- coherencia: un resultado
        Invalido(
            "resultado_incoherente_nota_sin_correccion",
            MD,
            "Corrección pendiente con nota.",
            ("RESULTADO_INCOHERENTE",),
            (RESULTADO0,),
            _varias(
                _fijar(f"{RESULTADO0}/correccion", "pendiente"),
                _fijar(f"{RESULTADO0}/calificada_en", None),
            ),
        ),
        Invalido(
            "resultado_incoherente_sin_entrega_con_fecha",
            MD,
            "Sin entrega pero con fecha de entrega.",
            ("RESULTADO_INCOHERENTE",),
            ("/comisiones/0/alumnos/2/resultados/0",),
            _fijar(
                "/comisiones/0/alumnos/2/resultados/0/entregada_en", "2026-08-30T20:00:00-03:00"
            ),
        ),
        Invalido(
            "resultado_incoherente_no_aplica_con_correccion",
            MD,
            "Entrega no_aplica con corrección pendiente.",
            ("RESULTADO_INCOHERENTE",),
            ("/comisiones/0/alumnos/0/resultados/2",),
            _fijar("/comisiones/0/alumnos/0/resultados/2/correccion", "pendiente"),
        ),
        Invalido(
            "resultado_incoherente_corregida_sin_nota",
            MD,
            "Corregida sin nota.",
            ("RESULTADO_INCOHERENTE",),
            ("/comisiones/0/alumnos/0/resultados/0",),
            _varias(_fijar(f"{RESULTADO0}/nota", None), _fijar(f"{RESULTADO0}/nota_texto", None)),
        ),
        Invalido(
            "resultado_incoherente_texto_sin_nota",
            MD,
            "nota_texto sin nota.",
            ("RESULTADO_INCOHERENTE",),
            ("/comisiones/0/alumnos/1/resultados/0",),
            _fijar("/comisiones/0/alumnos/1/resultados/0/nota_texto", "70,00"),
        ),
        Invalido(
            "nota_fuera_de_rango_maxima",
            MD,
            "Nota 120 en una actividad de máximo 100.",
            ("NOTA_FUERA_DE_RANGO",),
            (f"{RESULTADO0}/nota",),
            _fijar(f"{RESULTADO0}/nota", 120),
        ),
        Invalido(
            "nota_fuera_de_rango_negativa",
            MD,
            "Nota negativa.",
            ("NOTA_FUERA_DE_RANGO",),
            (f"{RESULTADO0}/nota",),
            _fijar(f"{RESULTADO0}/nota", -1),
        ),
        Invalido(
            "nota_fuera_de_rango_escala",
            ES,
            "Posición 4 en una escala de tres valores.",
            ("NOTA_FUERA_DE_RANGO",),
            (f"{RESULTADO0}/nota",),
            _fijar(f"{RESULTADO0}/nota", 4),
        ),
        Invalido(
            "escala_incoherente",
            ES,
            "nota_max 4 con una escala de tres valores.",
            ("ESCALA_INCOHERENTE",),
            ("/actividades/0",),
            _escala_con_nota_max_distinto,
        ),
        # --- coherencia: fechas, accesos, números y textos
        Invalido(
            "fecha_invalida_mes_inexistente",
            MD,
            "31 de febrero.",
            ("FECHA_INVALIDA",),
            (f"{RESULTADO0}/entregada_en",),
            _fijar(f"{RESULTADO0}/entregada_en", "2026-02-31T10:00:00-03:00"),
        ),
        Invalido(
            "fecha_invalida_hora_25",
            MD,
            "Hora 25.",
            ("FECHA_INVALIDA",),
            ("/actividades/0/vence",),
            _fijar("/actividades/0/vence", "2026-09-01T25:00:00-03:00"),
        ),
        Invalido(
            "fecha_posterior_al_corte_entrega",
            MD,
            "Entrega un día posterior al corte.",
            ("FECHA_POSTERIOR_AL_CORTE",),
            (f"{RESULTADO0}/entregada_en",),
            _fijar(f"{RESULTADO0}/entregada_en", "2026-11-21T10:00:00-03:00"),
        ),
        Invalido(
            "fecha_posterior_al_corte_acceso",
            MD,
            "Último acceso posterior al corte.",
            ("FECHA_POSTERIOR_AL_CORTE",),
            (f"{ALUMNO0}/ultimo_acceso_materia",),
            _fijar(f"{ALUMNO0}/ultimo_acceso_materia", "2026-11-25T10:00:00-03:00"),
        ),
        Invalido(
            "fecha_posterior_al_corte_generacion",
            MD,
            "El corte es un día posterior a la generación.",
            ("FECHA_POSTERIOR_AL_CORTE",),
            ("/fecha_corte",),
            _fijar("/fecha_corte", "2026-11-21T10:00:00-03:00"),
        ),
        Invalido(
            "acceso_incoherente_registrado_sin_fecha",
            MD,
            "registrado sin fecha de último acceso.",
            ("ACCESO_INCOHERENTE",),
            (ALUMNO0,),
            _fijar(f"{ALUMNO0}/ultimo_acceso_materia", None),
        ),
        Invalido(
            "acceso_incoherente_nunca_con_fecha",
            MD,
            "nunca con fecha de último acceso.",
            ("ACCESO_INCOHERENTE",),
            (ALUMNO0,),
            _fijar(f"{ALUMNO0}/acceso_campus", "nunca"),
        ),
        Invalido(
            "acceso_incoherente_sin_dato_con_fecha",
            MD,
            "sin_dato con fecha de último acceso.",
            ("ACCESO_INCOHERENTE",),
            (ALUMNO0,),
            _fijar(f"{ALUMNO0}/acceso_materia", "sin_dato"),
        ),
        Invalido(
            "numero_no_soportado_decimales",
            MD,
            "Nota con cinco decimales.",
            ("NUMERO_NO_SOPORTADO",),
            (f"{RESULTADO0}/nota",),
            _fijar(f"{RESULTADO0}/nota", 80.12345),
        ),
        Invalido(
            "numero_no_soportado_en_extensiones",
            MD,
            "Número mayor que 10^9 dentro de extensiones.",
            ("NUMERO_NO_SOPORTADO",),
            ("/extensiones/fuente_x/total",),
            _fijar("/extensiones", {"fuente_x": {"total": 1_000_000_000_001}}),
        ),
        Invalido(
            "texto_no_normalizado_acento_combinante",
            MD,
            "Apellido con la e y el acento combinante en lugar de é.",
            ("TEXTO_NO_NORMALIZADO",),
            (f"{ALUMNO0}/apellido",),
            _fijar(f"{ALUMNO0}/apellido", "José"),
        ),
        Invalido(
            "texto_no_normalizado_sustituto_suelto",
            MD,
            "Nombre con un sustituto Unicode suelto.",
            ("TEXTO_NO_NORMALIZADO",),
            (f"{ALUMNO0}/nombres",),
            _fijar(f"{ALUMNO0}/nombres", "Ana\ud800"),
        ),
        Invalido(
            "texto_no_normalizado_caracter_de_control",
            MD,
            "Nombre con un carácter de control (campana).",
            ("TEXTO_NO_NORMALIZADO",),
            (f"{ALUMNO0}/nombres",),
            _fijar(f"{ALUMNO0}/nombres", "Ana\u0007"),
        ),
        # --- integridad y tamaños
        Invalido(
            "hash_no_coincide",
            MD,
            "Se cambió una nota después de calcular el hash.",
            ("HASH_NO_COINCIDE",),
            ("/generado/hash",),
            _alterar_nota_sin_rehacer_hash,
            recalcular_hash=False,
        ),
        Invalido(
            "extensiones_demasiado_grandes",
            MD,
            "Un bloque de extensiones de unos 270 KB.",
            ("EXTENSIONES_DEMASIADO_GRANDES",),
            ("",),
            _inflar_extensiones,
        ),
    ]
    return lista


CONSTRUIDOS: list[dict[str, Any]] = [
    {
        "id": "snapshot_demasiado_grande",
        "construccion": {"tipo": "volumen", "alumnos": 1500, "actividades": 100},
        "descripcion": (
            "Una comisión de 1500 alumnos por 100 actividades: el JSON canónico supera 5 MiB. "
            "No se versiona; cada prueba lo arma en memoria con la misma receta."
        ),
        "valido": False,
        "codigos": ["SNAPSHOT_DEMASIADO_GRANDE"],
        "rutas": [""],
    }
]


# --- escritura -----------------------------------------------------------------------------------------

_ESCAPAR = re.compile("[̀-ͯ\ud800-\udfff]")


def serializar(documento: Documento) -> str:
    """JSON con sangría de 2, UTF-8 legible; las marcas combinantes y sustitutos van escapados."""
    texto = json.dumps(documento, indent=2, ensure_ascii=False)
    texto = _ESCAPAR.sub(lambda m: f"\\u{ord(m.group(0)):04x}", texto)
    return texto + "\n"


def _con_hash(documento: Documento) -> Documento:
    documento["generado"]["hash"] = calcular_hash(documento)
    return documento


def construir() -> dict[str, str]:
    """Todos los archivos del corpus: ruta relativa a `contrato/ejemplos` -> contenido."""
    archivos: dict[str, str] = {}
    casos: list[dict[str, Any]] = []
    bases: dict[str, Documento] = {}
    for nombre, (fabrica, descripcion) in VALIDOS.items():
        documento = _con_hash(fabrica())
        bases[nombre] = documento
        ruta = f"validos/{nombre}.json"
        archivos[ruta] = serializar(documento)
        casos.append(
            {
                "archivo": ruta,
                "descripcion": descripcion,
                "valido": True,
                "codigos": [],
                "rutas": [],
            }
        )
    for invalido in invalidos():
        ruta = f"invalidos/{invalido.id}.json"
        if invalido.texto_crudo is not None:
            archivos[ruta] = invalido.texto_crudo
        else:
            documento = copy.deepcopy(bases[invalido.base])
            invalido.mutar(documento)
            if invalido.recalcular_hash:
                _con_hash(documento)
            archivos[ruta] = serializar(documento)
        casos.append(
            {
                "archivo": ruta,
                "descripcion": invalido.descripcion,
                "valido": False,
                "codigos": sorted(invalido.codigos),
                "rutas": list(invalido.rutas),
            }
        )
    casos.extend(CONSTRUIDOS)
    casos.sort(key=lambda c: str(c.get("archivo", c.get("id"))))
    archivos["casos.json"] = (
        json.dumps({"version": 1, "casos": casos}, indent=2, ensure_ascii=False) + "\n"
    )
    return archivos


def escribir(destino: Path = CARPETA_EJEMPLOS) -> list[str]:
    archivos = construir()
    for subcarpeta in ("validos", "invalidos"):
        carpeta = destino / subcarpeta
        carpeta.mkdir(parents=True, exist_ok=True)
        for sobrante in carpeta.glob("*.json"):
            if f"{subcarpeta}/{sobrante.name}" not in archivos:
                sobrante.unlink()
    for ruta, contenido in archivos.items():
        (destino / ruta).write_bytes(contenido.encode("utf-8"))
    return sorted(archivos)


def diferencias(destino: Path = CARPETA_EJEMPLOS) -> list[str]:
    """Rutas cuyo contenido en disco difiere de lo que se construiría (incluye sobrantes y faltantes)."""
    archivos = construir()
    distintas = [
        ruta
        for ruta, contenido in archivos.items()
        if not (destino / ruta).is_file()
        or (destino / ruta).read_bytes() != contenido.encode("utf-8")
    ]
    for subcarpeta in ("validos", "invalidos"):
        carpeta = destino / subcarpeta
        if carpeta.is_dir():
            distintas.extend(
                f"{subcarpeta}/{p.name}"
                for p in carpeta.glob("*.json")
                if f"{subcarpeta}/{p.name}" not in archivos
            )
    return sorted(distintas)


def principal(argv: list[str] | None = None) -> int:
    analizador = argparse.ArgumentParser(
        description="Construye el corpus de ejemplos del contrato."
    )
    analizador.add_argument("--verificar", action="store_true", help="falla si el disco difiere")
    argumentos = analizador.parse_args(argv)
    if argumentos.verificar:
        distintas = diferencias()
        if distintas:
            print("Difieren del corpus construido:", *distintas, sep="\n  - ")
            return 1
        print("El corpus de ejemplos está al día.")
        return 0
    escritos = escribir()
    print(f"Se escribieron {len(escritos)} archivos en {CARPETA_EJEMPLOS.relative_to(RAIZ)}.")
    return 0


if __name__ == "__main__":
    sys.exit(principal())
