"""Perfiles de alumnos con verdad de referencia y estados de acceso."""

from __future__ import annotations

import copy
from collections import Counter

import pytest
from ayuda_generador import Conjunto, cumple_perfil, dias_desde_acceso, instante
from contrato_tablero import validar

PROPORCIONES = {"al_dia": 0.55, "atrasado": 0.20, "en_riesgo": 0.15, "abandono": 0.08, "baja": 0.02}


@pytest.mark.parametrize(("nombre", "tolerancia"), [("chico", 0.10), ("volumen", 0.06)])
def test_las_proporciones_son_aproximadas(
    nombre: str, tolerancia: float, request: pytest.FixtureRequest
) -> None:
    conjunto: Conjunto = request.getfixturevalue(nombre)
    cuenta = Counter(conjunto.perfil_de.values())
    total = sum(cuenta.values())
    assert set(cuenta) == set(PROPORCIONES)
    for perfil, esperado in PROPORCIONES.items():
        assert abs(cuenta[perfil] / total - esperado) <= tolerancia, (perfil, cuenta)


def test_perfiles_json_cubre_a_todos_los_alumnos_una_sola_vez(chico: Conjunto) -> None:
    clave = [(a["campus_alias"], a["moodle_user_id"]) for a in chico.perfiles["alumnos"]]
    assert len(clave) == len(set(clave))
    vistos = {
        (doc["campus"]["alias"], alumno["moodle_user_id"])
        for doc, alumno in chico.alumnos_del_corte(chico.fechas[-1])
    }
    assert vistos == set(clave)
    assert chico.perfiles["vigente_en"] == chico.manifiesto["cortes"][-1]


@pytest.mark.parametrize("nombre", ["chico", "volumen"])
def test_cada_alumno_cumple_las_condiciones_de_su_perfil(
    nombre: str, request: pytest.FixtureRequest
) -> None:
    conjunto: Conjunto = request.getfixturevalue(nombre)
    vistos: Counter[str] = Counter()
    for doc, alumno in conjunto.alumnos_del_corte(conjunto.fechas[-1]):
        perfil = conjunto.perfil_de[(doc["campus"]["alias"], alumno["moodle_user_id"])]
        assert cumple_perfil(conjunto, perfil, doc, alumno), (
            perfil,
            doc["comisiones"][0],
            alumno["moodle_user_id"],
        )
        assert alumno["activo_en_moodle"] is (perfil != "baja")
        vistos[perfil] += 1
    assert set(vistos) == set(PROPORCIONES)


def test_perfil_abandono_en_concreto(chico: Conjunto) -> None:
    casos = 0
    for doc, alumno in chico.alumnos_del_corte(chico.fechas[-1]):
        if chico.perfil_de[(doc["campus"]["alias"], alumno["moodle_user_id"])] != "abandono":
            continue
        dias = dias_desde_acceso(doc, alumno)
        assert dias is None or dias > 21
        casos += 1
    assert casos > 0


def test_perfil_al_dia_en_concreto(chico: Conjunto) -> None:
    for doc, alumno in chico.alumnos_del_corte(chico.fechas[-1]):
        if chico.perfil_de[(doc["campus"]["alias"], alumno["moodle_user_id"])] != "al_dia":
            continue
        dias = dias_desde_acceso(doc, alumno)
        assert alumno["acceso_materia"] == "registrado"
        assert dias is not None
        assert dias <= 7
        corte = instante(doc["fecha_corte"])
        for actividad, resultado in zip(doc["actividades"], alumno["resultados"], strict=True):
            tipo, obligatoria = chico.tipos[(doc["campus"]["alias"], actividad["cmid"])]
            if obligatoria and instante(actividad["vence"]) <= corte:
                assert resultado["entrega"] == "entregada", tipo


@pytest.mark.parametrize("nombre", ["chico", "volumen"])
def test_estados_de_acceso_coherentes_con_su_fecha(
    nombre: str, request: pytest.FixtureRequest
) -> None:
    conjunto: Conjunto = request.getfixturevalue(nombre)
    for fecha in conjunto.fechas:
        for doc, alumno in conjunto.alumnos_del_corte(fecha):
            corte = instante(doc["fecha_corte"])
            for estado, ultimo in (
                ("acceso_materia", "ultimo_acceso_materia"),
                ("acceso_campus", "ultimo_acceso_campus"),
            ):
                assert (alumno[estado] == "registrado") is (alumno[ultimo] is not None)
                assert alumno[estado] in ("registrado", "nunca", "sin_dato")
                if alumno[ultimo] is not None:
                    assert instante(alumno[ultimo]) <= corte
            if "registrado" == alumno["acceso_materia"] == alumno["acceso_campus"]:
                assert instante(alumno["ultimo_acceso_campus"]) >= instante(
                    alumno["ultimo_acceso_materia"]
                )
            if alumno["acceso_materia"] == "registrado":
                assert alumno["acceso_campus"] != "nunca"


def test_el_conjunto_chico_tiene_alumnos_de_cada_estado_de_acceso(chico: Conjunto) -> None:
    alumnos = [a for _, a in chico.alumnos_del_corte(chico.fechas[-1])]
    for campo in ("acceso_materia", "acceso_campus"):
        assert {a[campo] for a in alumnos} == {"registrado", "nunca", "sin_dato"}


@pytest.mark.parametrize("nombre", ["chico", "volumen"])
def test_abandono_y_baja_incluyen_casos_nunca(nombre: str, request: pytest.FixtureRequest) -> None:
    conjunto: Conjunto = request.getfixturevalue(nombre)
    nunca: Counter[str] = Counter()
    for doc, alumno in conjunto.alumnos_del_corte(conjunto.fechas[-1]):
        perfil = conjunto.perfil_de[(doc["campus"]["alias"], alumno["moodle_user_id"])]
        if alumno["acceso_materia"] == "nunca":
            nunca[perfil] += 1
            # Quien nunca entró a la materia no pudo entregar nada.
            assert all(r["entrega"] in ("sin_entrega", "no_aplica") for r in alumno["resultados"])
            assert alumno["ultimo_acceso_materia"] is None
        if perfil == "al_dia":
            assert alumno["acceso_materia"] == "registrado"
    assert nunca["abandono"] > 0
    assert nunca["baja"] > 0
    assert set(nunca) <= {"abandono", "baja"}


def test_el_acceso_al_campus_de_una_persona_es_el_mismo_en_sus_dos_materias(
    chico: Conjunto,
) -> None:
    por_persona: dict[tuple[str, int], set[tuple[str, str | None]]] = {}
    for doc, alumno in chico.alumnos_del_corte(chico.fechas[-1]):
        clave = (doc["campus"]["alias"], alumno["moodle_user_id"])
        por_persona.setdefault(clave, set()).add(
            (alumno["acceso_campus"], alumno["ultimo_acceso_campus"])
        )
    assert any(len(v) == 1 for v in por_persona.values())
    assert all(len(v) == 1 for v in por_persona.values())


def test_los_snapshots_no_llevan_perfiles_ni_condiciones_derivadas(chico: Conjunto) -> None:
    for ruta, texto in chico.archivos.items():
        if ruta.startswith(("cortes/", "serie/")):
            assert "perfil" not in texto
            for derivado in ("en_riesgo", "al_dia", "abandono", "regular", "promocion"):
                assert derivado not in texto, (ruta, derivado)


def test_un_perfil_dentro_del_snapshot_seria_rechazado_por_el_contrato(chico: Conjunto) -> None:
    _, doc = chico.ultimo_corte()[0]
    assert validar(doc).valido
    con_perfil = copy.deepcopy(doc)
    con_perfil["comisiones"][0]["alumnos"][0]["perfil"] = "al_dia"
    resultado = validar(con_perfil)
    assert not resultado.valido
    assert resultado.codigos == {"ESQUEMA"}


def test_perfiles_json_lista_solo_las_materias_que_el_alumno_cursa(chico: Conjunto) -> None:
    cursadas: dict[tuple[str, int], set[str]] = {}
    for doc, alumno in chico.alumnos_del_corte(chico.fechas[-1]):
        clave = (doc["campus"]["alias"], alumno["moodle_user_id"])
        cursadas.setdefault(clave, set()).add(doc["dictado"]["materia_codigo"])
    for entrada in chico.perfiles["alumnos"]:
        clave = (entrada["campus_alias"], entrada["moodle_user_id"])
        assert set(entrada["materias"]) == cursadas[clave]
