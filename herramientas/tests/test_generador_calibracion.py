"""Opciones de calibración por dictado (tamaño de comisión y perfiles) y demoras de corrección."""

from __future__ import annotations

from collections import Counter
from dataclasses import replace

import pytest

from generador_sintetico.configuracion import CHICO, Configuracion, Dictado, validar_configuracion
from generador_sintetico.modelo import Mundo

SEMILLA = 7


def _con_dictados(*dictados: Dictado, fraccion: float = CHICO.fraccion_compartida) -> Configuracion:
    return replace(CHICO, dictados=dictados, serie_comision=None, fraccion_compartida=fraccion)


def test_sin_opciones_el_conjunto_chico_no_cambia() -> None:
    # Las opciones nuevas son None/(2, 4, 7): mismos tamaños que antes (la prueba del conjunto
    # versionado compara además los archivos completos).
    mundo = Mundo(CHICO, SEMILLA)
    for campus, materia, numero in mundo.comisiones():
        assert CHICO.alumnos_min <= mundo.tamano(campus, materia, numero) <= CHICO.alumnos_max


def test_el_rango_de_alumnos_del_dictado_manda_sobre_el_global() -> None:
    cfg = _con_dictados(Dictado(0, 0, 3, alumnos=(45, 53)), Dictado(0, 1, 2))
    mundo = Mundo(cfg, SEMILLA)
    for numero in range(1, 4):
        assert 45 <= mundo.tamano(0, 0, numero) <= 53
    for numero in range(1, 3):
        assert cfg.alumnos_min <= mundo.tamano(0, 1, numero) <= cfg.alumnos_max


def test_los_perfiles_del_dictado_cambian_la_mezcla_de_alumnos() -> None:
    solo_abandono = (
        ("al_dia", 0.0),
        ("atrasado", 0.0),
        ("en_riesgo", 0.0),
        ("abandono", 1.0),
        ("baja", 0.0),
    )
    cfg = _con_dictados(
        Dictado(0, 0, 2, alumnos=(30, 30), perfiles=solo_abandono),
        Dictado(0, 1, 2, alumnos=(30, 30)),
        fraccion=0.0,
    )
    mundo = Mundo(cfg, SEMILLA)
    prog1 = Counter(p.perfil for n in (1, 2) for p in mundo.roster(0, 0, n))
    prog2 = Counter(p.perfil for n in (1, 2) for p in mundo.roster(0, 1, n))
    assert prog1 == Counter({"abandono": 60})
    assert prog2["al_dia"] > 0 and prog2["abandono"] < 60


def test_las_demoras_salen_de_la_configuracion() -> None:
    mundo = Mundo(replace(CHICO, demoras=(1,)), SEMILLA)
    assert {mundo._demora_correccion(c, m, n) for c, m, n in mundo.comisiones()} == {1}


@pytest.mark.parametrize(
    "dictado",
    [
        Dictado(0, 0, 2, alumnos=(10, 5)),
        Dictado(0, 0, 2, alumnos=(1, 120)),
        Dictado(0, 0, 2, perfiles=(("al_dia", 0.5), ("atrasado", 0.4))),
        Dictado(0, 0, 2, perfiles=(("otro", 1.0),)),
    ],
)
def test_valida_las_opciones_del_dictado(dictado: Dictado) -> None:
    with pytest.raises(ValueError, match="Configuración inválida"):
        validar_configuracion(_con_dictados(dictado, Dictado(0, 1, 2)))


def test_valida_las_demoras() -> None:
    with pytest.raises(ValueError, match="demoras"):
        validar_configuracion(replace(CHICO, demoras=()))
