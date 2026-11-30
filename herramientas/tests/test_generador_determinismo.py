"""Determinismo: mismos parámetros y semilla, mismos bytes; subsemillas por entidad."""

from __future__ import annotations

import dataclasses
import random

from ayuda_generador import SEMILLA, Conjunto

from generador_sintetico.azar import Azar, subsemilla
from generador_sintetico.configuracion import CHICO, Configuracion, Dictado
from generador_sintetico.snapshots import construir


def _pequena() -> Configuracion:
    """Un campus con las 4 materias y 2 comisiones: rápido para repetir ejecuciones."""
    return dataclasses.replace(
        CHICO,
        campus=CHICO.campus[:1],
        dictados=tuple(Dictado(0, m, 2) for m in range(4)),
        serie_comision=None,
    )


def test_subsemilla_es_estable_y_distingue_entidades() -> None:
    assert subsemilla(SEMILLA, "persona/0/x0-1-0") == subsemilla(SEMILLA, "persona/0/x0-1-0")
    assert subsemilla(SEMILLA, "a") != subsemilla(SEMILLA, "b")
    assert subsemilla(SEMILLA, "a") != subsemilla(SEMILLA + 1, "a")
    # Valor fijo: si cambia, la salida deja de ser reproducible entre PCs y versiones.
    assert subsemilla(20261129, "prueba") == 0x2274A577E3F58603


def test_azar_solo_usa_random_de_la_biblioteca_y_es_estable() -> None:
    azar = Azar(SEMILLA, "prueba")
    assert [azar.azar() for _ in range(3)] == [
        0.2423999905544395,
        0.38985238690345136,
        0.08591847843693035,
    ]
    referencia = random.Random(subsemilla(SEMILLA, "prueba"))
    otro = Azar(SEMILLA, "prueba")
    assert [referencia.random() for _ in range(5)] == [otro.azar() for _ in range(5)]


def test_dos_ejecuciones_con_la_misma_semilla_son_identicas() -> None:
    cfg = _pequena()
    assert construir(cfg, SEMILLA, 2) == construir(cfg, SEMILLA, 2)


def test_otra_semilla_da_otra_salida() -> None:
    cfg = _pequena()
    assert construir(cfg, SEMILLA, 1) != construir(cfg, SEMILLA + 1, 1)


def test_agregar_una_comision_no_cambia_los_snapshots_existentes() -> None:
    antes = construir(CHICO, SEMILLA, 1)
    for campus, materia in ((0, 2), (1, 0), (0, 3)):
        dictados = tuple(
            Dictado(d.campus, d.materia, d.comisiones + 1)
            if (d.campus, d.materia) == (campus, materia)
            else d
            for d in CHICO.dictados
        )
        despues = construir(dataclasses.replace(CHICO, dictados=dictados), SEMILLA, 1)
        nuevos = sorted(set(despues) - set(antes))
        assert any(ruta.startswith("cortes/") for ruta in nuevos), "la comisión nueva debe aparecer"
        for ruta, contenido in antes.items():
            if ruta.startswith(("cortes/", "serie/")):
                assert despues[ruta] == contenido, f"cambió {ruta} al agregar a {campus}/{materia}"


def test_el_conjunto_chico_es_el_mismo_en_dos_corridas(chico: Conjunto) -> None:
    assert Conjunto(construir(CHICO, SEMILLA, 1)).archivos == chico.archivos
