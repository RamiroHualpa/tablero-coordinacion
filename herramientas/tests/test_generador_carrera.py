"""Carrera ficticia: estructura, datos exclusivamente ficticios y salidas coherentes."""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from collections import defaultdict
from datetime import timedelta

import pytest
from ayuda_generador import Conjunto, instante

from generador_sintetico.nombres import APELLIDOS, NOMBRES


def test_estructura_minima_por_defecto(chico: Conjunto) -> None:
    dictados: dict[tuple[str, str], list[str]] = defaultdict(list)
    for _, doc in chico.ultimo_corte():
        dictados[(doc["campus"]["alias"], doc["dictado"]["materia_codigo"])].append(
            doc["comisiones"][0]["nombre"]
        )
        assert len(doc["actividades"]) >= 12
        assert doc["dictado"]["periodo"] == "2026-2C"
        assert 12 <= len(doc["comisiones"][0]["alumnos"]) <= 30
    assert {a for a, _ in dictados} == {"sede-a", "sede-b"}
    assert {m for _, m in dictados} == {"PROG1", "PROG2", "PROG3", "PROG4"}
    assert len(dictados) == 8
    assert all(2 <= len(comisiones) <= 4 for comisiones in dictados.values())


def test_actividades_de_tipos_variados_con_vencimientos_semanales(chico: Conjunto) -> None:
    for _, doc in chico.ultimo_corte():
        alias = doc["campus"]["alias"]
        tipos = [chico.tipos[(alias, a["cmid"])][0] for a in doc["actividades"]]
        assert tipos.count("parcial") == 2
        assert {"tp", "recuperatorio", "tpi", "cuestionario", "otro"} <= set(tipos)
        vencimientos = [instante(a["vence"]) for a in doc["actividades"]]
        assert all(
            b - a == timedelta(days=7) for a, b in zip(vencimientos, vencimientos[1:], strict=False)
        )
        assert {a["modulo"] for a in doc["actividades"]} == {"assign", "quiz", "forum"}
        assert sum(1 for a in doc["actividades"] if a["escala"] is not None) == 1


@pytest.mark.parametrize("nombre", ["chico", "volumen"])
def test_alrededor_del_30_por_ciento_cursa_dos_materias(
    nombre: str, request: pytest.FixtureRequest
) -> None:
    conjunto: Conjunto = request.getfixturevalue(nombre)
    for alias in ("sede-a", "sede-b"):
        materias: dict[int, set[str]] = defaultdict(set)
        for doc, alumno in conjunto.alumnos_del_corte(conjunto.fechas[-1]):
            if doc["campus"]["alias"] == alias:
                materias[alumno["moodle_user_id"]].add(doc["dictado"]["materia_codigo"])
        dos = sum(1 for m in materias.values() if len(m) == 2)
        assert all(len(m) <= 2 for m in materias.values())
        assert 0.2 <= dos / len(materias) <= 0.4, (alias, dos, len(materias))


def test_los_ids_caen_en_rangos_reservados(chico: Conjunto) -> None:
    for doc in chico.snapshots.values():
        assert 9000 <= doc["dictado"]["moodle_course_id"] < 90000
        comision = doc["comisiones"][0]
        assert comision["moodle_group_id"] >= 90000
        assert all(500_000 <= a["moodle_user_id"] < 900_000 for a in comision["alumnos"])
        assert all(d["moodle_user_id"] >= 900_000 for d in comision["docentes"])
        assert all(a["cmid"] >= 700_000 for a in doc["actividades"])
    cursos = {(d["campus_alias"], d["moodle_course_id"]) for d in chico.catalogo["dictados"]}
    assert len(cursos) == len(chico.catalogo["dictados"])
    cmids = [a["cmid"] for d in chico.catalogo["dictados"] for a in d["actividades"]]
    assert len(cmids) == len(set(cmids))


def test_los_ids_de_alumnos_son_unicos_por_comision_y_consistentes_por_persona(
    chico: Conjunto,
) -> None:
    nombres: dict[tuple[str, int], tuple[str, str]] = {}
    for _, doc in chico.ultimo_corte():
        alumnos = doc["comisiones"][0]["alumnos"]
        ids = [a["moodle_user_id"] for a in alumnos]
        assert len(ids) == len(set(ids))
        for a in alumnos:
            persona = (a["apellido"], a["nombres"])
            clave = (doc["campus"]["alias"], a["moodle_user_id"])
            assert nombres.setdefault(clave, persona) == persona


def test_nombres_solo_de_las_listas_ficticias_y_en_nfc(chico: Conjunto) -> None:
    permitidos = set(NOMBRES)
    for texto in (*NOMBRES, *APELLIDOS):
        assert unicodedata.normalize("NFC", texto) == texto
    for _, doc in chico.ultimo_corte():
        for alumno in doc["comisiones"][0]["alumnos"]:
            assert alumno["apellido"] in APELLIDOS
            assert set(alumno["nombres"].split(" ")) <= permitidos
        for docente in doc["comisiones"][0]["docentes"]:
            apellido, nombre = docente["nombre"].split(", ")
            assert apellido in APELLIDOS
            assert nombre in permitidos


def test_ningun_archivo_generado_tiene_emails_salvo_los_usuarios_del_tablero(
    chico: Conjunto,
) -> None:
    for ruta, texto in chico.archivos.items():
        if ruta != "catalogo.json":
            assert "@" not in texto, ruta
    emails = [u["email"] for u in chico.catalogo["usuarios"]]
    assert emails
    assert all(e.endswith("@example.edu") for e in emails)
    assert len(emails) == len(set(emails))
    assert {"admin@example.edu", "coord.tup@example.edu"} <= set(emails)
    assert "tutor.a3c1@example.edu" in emails
    assert "coord.materia.prog3@example.edu" in emails
    for sede in chico.catalogo["campus"]:
        assert re.fullmatch(r"https://campus-[a-z]\.example\.edu", sede["url"])


def test_marca_de_sintetico_en_todos_los_snapshots(chico: Conjunto) -> None:
    for doc in chico.snapshots.values():
        assert doc["generado"]["herramienta"].startswith("generador-sintetico")
        assert doc["generado"]["modo"] == "tutor"


def test_el_catalogo_es_coherente_con_los_snapshots(chico: Conjunto) -> None:
    cursos = {(d["campus_alias"], d["moodle_course_id"]) for d in chico.catalogo["dictados"]}
    grupos = {(c["campus_alias"], c["moodle_group_id"]) for c in chico.catalogo["comisiones"]}
    alias = {c["alias"] for c in chico.catalogo["campus"]}
    docentes = {(d["campus_alias"], d["moodle_user_id"]) for d in chico.catalogo["docentes"]}
    cantidades = {
        (c["campus_alias"], c["moodle_group_id"]): c["alumnos"]
        for c in chico.catalogo["comisiones"]
    }
    for doc in chico.snapshots.values():
        sede = doc["campus"]["alias"]
        comision = doc["comisiones"][0]
        assert sede in alias
        assert (sede, doc["dictado"]["moodle_course_id"]) in cursos
        assert (sede, comision["moodle_group_id"]) in grupos
        assert all((sede, d["moodle_user_id"]) in docentes for d in comision["docentes"])
        assert cantidades[(sede, comision["moodle_group_id"])] == len(comision["alumnos"])


def test_los_usuarios_del_tablero_apuntan_a_cosas_que_existen(chico: Conjunto) -> None:
    grupos = {(c["campus_alias"], c["moodle_group_id"]) for c in chico.catalogo["comisiones"]}
    cursos = {(d["campus_alias"], d["moodle_course_id"]) for d in chico.catalogo["dictados"]}
    roles = {u["rol"] for u in chico.catalogo["usuarios"]}
    assert roles == {"admin", "coordinacion_carrera", "coordinacion_materia", "tutor", "lectura"}
    for usuario in chico.catalogo["usuarios"]:
        for alcance in usuario["alcances"]:
            if alcance["tipo"] == "comision":
                assert (alcance["campus_alias"], alcance["moodle_group_id"]) in grupos
            elif alcance["tipo"] == "dictado":
                assert (alcance["campus_alias"], alcance["moodle_course_id"]) in cursos
            else:
                assert alcance["carrera_codigo"] == chico.catalogo["carrera"]["codigo"]
    tutores = [u for u in chico.catalogo["usuarios"] if u["rol"] == "tutor"]
    assert len(tutores) == len(chico.catalogo["comisiones"])


def test_el_manifiesto_describe_cada_archivo(chico: Conjunto) -> None:
    listados = {e["ruta"]: e for e in chico.manifiesto["archivos"]}
    assert set(listados) == set(chico.archivos) - {"manifiesto.json"}
    for ruta, entrada in listados.items():
        contenido = chico.archivos[ruta].encode("utf-8")
        assert entrada["sha256"] == hashlib.sha256(contenido).hexdigest()
        assert entrada["bytes"] == len(contenido)
        if entrada["tipo"] == "snapshot":
            doc = chico.snapshots[ruta]
            alumnos = doc["comisiones"][0]["alumnos"]
            assert entrada["hash_snapshot"] == doc["generado"]["hash"]
            assert entrada["alumnos"] == len(alumnos)
            assert entrada["actividades"] == len(doc["actividades"])
            assert entrada["resultados"] == len(alumnos) * len(doc["actividades"])
    totales = chico.manifiesto["totales"]
    assert totales["archivos"] == len(listados)
    assert totales["snapshots"] == len(chico.snapshots)
    assert totales["bytes"] == sum(e["bytes"] for e in listados.values())
    assert chico.manifiesto["perfil"] == "chico"
    assert chico.manifiesto["semilla"] == 20261129


def test_rutas_con_la_estructura_del_diseno(chico: Conjunto) -> None:
    for ruta in chico.archivos:
        assert re.fullmatch(
            r"catalogo\.json|perfiles\.json|manifiesto\.json"
            r"|(cortes|serie)/\d{4}-\d{2}-\d{2}/[a-z0-9-]+\.json",
            ruta,
        ), ruta
    assert json.loads(chico.archivos["manifiesto.json"]) == chico.manifiesto
