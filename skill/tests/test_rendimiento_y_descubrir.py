"""Presupuesto de llamadas, objetivo de tiempo y comando `descubrir`."""

from __future__ import annotations

import asyncio
import json
import math
import time
from pathlib import Path

import pytest

from ayudas import armar, sin_apellidos
from conftest import AHORA, sin_espera
from relevamiento.cli import main
from relevamiento.lectura import ResultadoDictado, relevar_dictado
from relevamiento.moodle.cliente import MoodleClient
from relevamiento.validacion import validar_documento
from simulado import CLAVE, USUARIO, ServidorMoodle, servidor_curso_grande


def presupuesto(tareas: int, comisiones: int) -> int:
    return 6 + 2 * math.ceil(tareas / 10) + 3 * comisiones


def relevar_grande(
    comisiones: int, alumnos: int, tareas: int, latencia: float = 0.0
) -> tuple[ResultadoDictado, ServidorMoodle, float]:
    servidor, dictado = servidor_curso_grande(comisiones, alumnos, tareas, latencia=latencia)

    async def caso() -> ResultadoDictado:
        async with MoodleClient(
            "tupad",
            "https://tup.sied.utn.edu.ar",
            USUARIO,
            CLAVE,
            transporte=servidor.transporte(),
            dormir=sin_espera,
        ) as cliente:
            return await relevar_dictado(
                cliente,
                "https://tup.sied.utn.edu.ar",
                dictado,
                modo="materia",
                ahora=lambda: AHORA,
            )

    inicio = time.perf_counter()
    resultado = asyncio.run(caso())
    return resultado, servidor, time.perf_counter() - inicio


def test_curso_de_15_comisiones_cabe_en_el_presupuesto_y_en_10_segundos() -> None:
    resultado, servidor, segundos = relevar_grande(15, 25, 30, latencia=0.05)
    assert servidor.total <= 57
    assert servidor.total <= presupuesto(30, 15)
    assert segundos < 10
    assert len(resultado.comisiones) == 15
    assert servidor.maximo_en_vuelo <= 6
    print(f"\nrelevamiento simulado de 15 comisiones: {segundos:.2f} s, {servidor.total} llamadas")


def test_lotes_de_diez_tareas() -> None:
    _, servidor, _ = relevar_grande(2, 3, 25)
    pedidas = [
        [v for k, v in sorted(p.items()) if k.startswith("assignmentids[")]
        for p in servidor.cuerpos_rest
        if p["wsfunction"] == "mod_assign_get_submissions"
    ]
    assert sorted(len(lote) for lote in pedidas) == [5, 10, 10]
    assert servidor.contar("mod_assign_get_grades") == 3


def test_los_snapshots_grandes_validan() -> None:
    resultado, _, _ = relevar_grande(3, 25, 30)
    for comision in resultado.comisiones:
        assert validar_documento(comision.snapshot.documento) == []


# -- descubrir -----------------------------------------------------------------------------------


def test_descubrir_lista_cursos_comisiones_y_catalogo(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _, _ = armar(rol="coordinacion_materia")
    assert main(["descubrir", "--campus", "tupad"], entorno) == 0
    salida = capsys.readouterr().out
    assert "Curso 9001: Curso Sintético de Prueba" in salida
    assert "com1 (7001: A26 C1-01)" in salida and "com3 (7003: A26 C1-03)" in salida
    assert "grupos ignorados: R-Rosario; Entrego_1er_examen; A26 C1-02 (baja)" in salida
    assert "Curso 9002" in salida
    assert "no está en el catálogo: pedí a coordinación que lo cree antes de relevar" in salida
    assert "actividades calificables: 6" in salida
    assert sin_apellidos(salida)


def test_descubrir_curso_lista_las_actividades_con_sugerencias(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _, _ = armar()
    assert main(["descubrir", "--curso", "9001", "--campus", "tupad"], entorno) == 0
    salida = capsys.readouterr().out
    assert "cmid 1101 [assign] TP U1: Variables | sección: Unidad 1" in salida
    assert "cmid 1201 [assign] ENTREGA U2S1: Ejercicio 8 | sección: Unidad 2 | vence: -" in salida
    assert "sugerencia: unidad 2, semana 1" in salida
    assert "cmid 1202 [assign] Parcial" in salida and "fuera de cadencia" in salida
    assert "Foro calificado" in salida  # sin etiquetas HTML
    assert "cmid 1104" not in salida  # video sin nota: no es calificable


def test_descubrir_curso_ajeno(casa: Path, capsys: pytest.CaptureFixture[str]) -> None:
    entorno, moodle, _ = armar()
    assert main(["descubrir", "--curso", "99", "--campus", "tupad"], entorno) == 1
    assert "el curso 99 no está entre tus cursos en este campus" in capsys.readouterr().out
    assert moodle.contar("core_group_get_course_groups") == 0


def test_descubrir_sin_red_usa_el_catalogo_local_si_existe(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _, supabase = armar(rol="coordinacion_materia")
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    capsys.readouterr()
    llamadas = len(supabase.solicitudes)
    assert main(["descubrir", "--sin-red", "--campus", "tupad", "--json"], entorno) == 0
    datos = json.loads(capsys.readouterr().out)
    cursos = {c["course_id"]: c for c in datos["campus"][0]["cursos"]}
    assert cursos[9001]["en_catalogo"] is True and cursos[9002]["en_catalogo"] is False
    assert len(supabase.solicitudes) == llamadas
