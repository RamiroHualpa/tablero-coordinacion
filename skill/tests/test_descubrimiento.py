"""Clasificación de grupos, padrón, tutor, accesos y sugerencias de título (descubrimiento)."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest

from conftest import sin_espera
from relevamiento.moodle import grupos, titulos
from relevamiento.moodle.cliente import MoodleClient
from relevamiento.moodle.padron import (
    DocentePadron,
    elegir_tutor_propio,
    elegir_tutores,
    es_docente,
    leer_padron,
)
from simulado import CLAVE, USUARIO, ServidorMoodle, servidor_curso_chico

# -- grupos --------------------------------------------------------------------------------------


def test_los_dos_vocabularios_del_campus() -> None:
    nombres = ["A26 C1-06", "Comisión 7", "R-Rosario", "Entrego_1er_examen", "Miercoles 19:00 Hs."]
    clases = {n: grupos.clasificar(n) for n in nombres}
    assert [n for n, c in clases.items() if c == grupos.COMISION] == ["A26 C1-06", "Comisión 7"]
    assert grupos.etiqueta("A26 C1-06") == "com6"
    assert grupos.etiqueta("Comisión 7") == "com7"
    assert clases["R-Rosario"] == grupos.REGIONAL
    assert clases["Entrego_1er_examen"] == grupos.OTRO
    assert clases["Miercoles 19:00 Hs."] == grupos.OTRO


@pytest.mark.parametrize(
    "nombre", ["A26 C1-06 (baja)", "Comisión 1 - Coloquio", "Inscripción a Comisiones"]
)
def test_nombres_con_sufijo_o_que_mencionan_comisiones_son_otro(nombre: str) -> None:
    assert grupos.clasificar(nombre) == grupos.OTRO


def test_regional_con_otra_capitalizacion() -> None:
    assert grupos.clasificar("r-córdoba") == grupos.REGIONAL
    assert grupos.regional_de("r-córdoba") == "córdoba"


@pytest.mark.parametrize(
    ("nombre", "esperada"),
    [
        ("M25 C4-03", "com3"),
        ("COMISIÓN N° 7", "com7"),
        ("Comision 12", "com12"),
        ("Comisión Nº 2", "com2"),
    ],
)
def test_numero_de_comision(nombre: str, esperada: str) -> None:
    assert grupos.etiqueta(nombre) == esperada
    assert grupos.numero(esperada) == int(esperada[3:])


def test_numero_ilegible_ordena_primero() -> None:
    assert grupos.numero("") == 0
    assert grupos.numero("comX") == 0


# -- títulos -------------------------------------------------------------------------------------


def test_codigo_estructurado_gana_sobre_palabras() -> None:
    sugerencia = titulos.leer("ENTREGA U2S1: Ejercicio 8 de la Práctica 1")
    assert (sugerencia.unidad, sugerencia.semana) == (2, 1)
    assert sugerencia.etiqueta == "U2S1"


def test_prefijo_de_semana_sin_unidad() -> None:
    sugerencia = titulos.leer("S5-Cuestionario: técnicas de conteo")
    assert (sugerencia.unidad, sugerencia.semana) == (None, 5)
    assert titulos.semana_prefijo("S13- Foro") == 13
    assert titulos.semana_prefijo("Análisis de S5-algo") is None


def test_unidad_por_palabra_y_fuera_de_cadencia() -> None:
    assert titulos.leer("Actividad de cierre unidad 4 - Git").unidad == 4
    assert titulos.leer("Recuperatorio del parcial").fuera_de_cadencia
    assert titulos.leer("Integrador final").fuera_de_cadencia
    assert not titulos.leer("Cuestionario de conteo").fuera_de_cadencia


# -- padrón --------------------------------------------------------------------------------------


def cliente(servidor: ServidorMoodle) -> MoodleClient:
    return MoodleClient(
        "tupad",
        "https://campus.example.edu",
        USUARIO,
        CLAVE,
        transporte=servidor.transporte(),
        dormir=sin_espera,
    )


def leer(servidor: ServidorMoodle, grupo: int) -> Any:
    async def caso() -> Any:
        async with cliente(servidor) as c:
            return await leer_padron(c, 9001, grupo)

    return asyncio.run(caso())


def test_docente_matriculado_y_alumnos() -> None:
    padron = leer(servidor_curso_chico(), 7001)
    assert [d.moodle_user_id for d in padron.docentes] == [501, 502]
    assert [a.moodle_user_id for a in padron.alumnos] == [9001, 9002, 9003, 9004]


def test_matriculado_sin_roles_cuenta_como_alumno() -> None:
    assert not es_docente({"id": 1, "roles": []})
    assert not es_docente({"id": 1})
    assert es_docente({"id": 1, "roles": [{"shortname": "teacher"}]})
    assert not es_docente({"id": 1, "roles": [{"shortname": "teacher"}, {"shortname": "student"}]})
    padron = leer(servidor_curso_chico(), 7001)
    sin_roles = next(a for a in padron.alumnos if a.moodle_user_id == 9004)
    assert sin_roles.activo


def test_alumno_suspendido_figura_inactivo() -> None:
    padron = leer(servidor_curso_chico(), 7002)
    por_id = {a.moodle_user_id: a for a in padron.alumnos}
    assert por_id[9005].activo
    assert not por_id[9006].activo


def test_falla_la_lectura_completa_todos_activos_con_aviso() -> None:
    servidor = servidor_curso_chico()
    activos = servidor.rutas["core_enrol_get_enrolled_users"]

    def padron(p: dict[str, str]) -> Any:
        if (
            any(v == "0" for k, v in p.items() if k.endswith("[value]"))
            and "options[1][value]" in p
        ):
            return {
                "exception": "moodle_exception",
                "errorcode": "nopermissiontoviewgrades",
                "message": "x",
            }
        return activos(p)

    servidor.rutas["core_enrol_get_enrolled_users"] = padron
    resultado = leer(servidor, 7002)
    assert all(a.activo for a in resultado.alumnos)
    assert [a.codigo for a in resultado.avisos] == ["padron_completo_no_leido"]


def test_dos_relojes_de_acceso_y_tres_estados() -> None:
    padron = leer(servidor_curso_chico(), 7001)
    por_id = {a.moodle_user_id: a for a in padron.alumnos}
    uno = por_id[9001]
    assert uno.acceso_materia == 1794900000 and uno.acceso_campus == 1795050000
    assert uno.acceso_materia != uno.acceso_campus
    assert por_id[9004].acceso_materia == 0  # nunca
    assert por_id[9003].acceso_materia is None  # sin_dato: el campo no vino
    assert por_id[9003].acceso_campus == 1795000000


def test_el_padron_no_conserva_email_ni_ciudad() -> None:
    padron = leer(servidor_curso_chico(), 7001)
    for alumno in padron.alumnos:
        assert not hasattr(alumno, "email")
        assert "example.edu" not in repr(alumno)


# -- elección del tutor --------------------------------------------------------------------------


def docente(uid: int, *roles: str) -> DocentePadron:
    return DocentePadron(uid, f"Apellido{uid}", "Nombre", roles or ("editingteacher",))


def test_profesor_de_catedra_en_varias_comisiones() -> None:
    a, b = docente(1), docente(2)
    eleccion = elegir_tutores({1: [a], 2: [a, b], 3: [a]})
    assert eleccion[2].tutor == 2
    assert eleccion[2].roles == {1: "profesor", 2: "tutor"}


def test_empate_de_alcance_se_resuelve_por_rol_y_avisa() -> None:
    a, b = docente(1, "editingteacher"), docente(2, "teacher")
    eleccion = elegir_tutores({1: [a, b]})
    assert eleccion[1].tutor == 2  # `teacher` a secas antes que `editingteacher`
    assert [x.codigo for x in eleccion[1].avisos] == ["tutor_criterio_debil"]


def test_empate_total_decide_por_userid() -> None:
    eleccion = elegir_tutores({1: [docente(8), docente(5)]})
    assert eleccion[1].tutor == 5


def test_comision_sin_docente_es_un_hallazgo() -> None:
    eleccion = elegir_tutores({1: []})
    assert eleccion[1].tutor is None
    assert [x.codigo for x in eleccion[1].avisos] == ["comision_sin_docente"]


def test_modo_tutor_el_propio_usuario_y_el_resto_otro() -> None:
    eleccion = elegir_tutor_propio([docente(501), docente(502)], 7001, 501)
    assert eleccion.roles == {501: "tutor", 502: "otro"}
    ajeno = elegir_tutor_propio([docente(502)], 7001, 501)
    assert ajeno.tutor is None and ajeno.roles == {502: "otro"}
