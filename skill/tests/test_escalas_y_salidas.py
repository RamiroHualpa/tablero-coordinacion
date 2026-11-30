"""Caché de escalas, escala completada entre corridas y archivos de salida."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from ayudas import armar
from relevamiento.cli import main
from relevamiento.moodle.escalas import armar as armar_escala
from relevamiento.moodle.escalas import cargar_cache, fusionar, guardar_cache
from relevamiento.salidas import guardar_informe, leer_registro, listar_archivos, registrar
from relevamiento.util import ZONA, a_decimal, a_entero, limpiar_texto, redondear_nota


def test_escala_armada_con_lo_observado_y_el_cache() -> None:
    completa = armar_escala(5, 2, {1: "Aprobado", 2: "Desaprobado"}, {})
    assert completa.valores == ["Aprobado", "Desaprobado"] and completa.faltantes == []
    parcial = armar_escala(5, 3, {1: "Aprobado"}, {"3": "Destacado"})
    assert parcial.valores == ["Aprobado", "Valor 2", "Destacado"]
    assert parcial.faltantes == [2] and parcial.nombre == "escala-5"


def test_escala_sin_cantidad_conocida_toma_la_mayor_posicion() -> None:
    assert armar_escala(9, None, {3: "Tres"}, {}).valores == ["Valor 1", "Valor 2", "Tres"]
    assert len(armar_escala(9, None, {}, {}).valores) == 2  # el contrato exige dos como mínimo


def test_cache_ida_y_vuelta_y_fusion(tmp_path: Path) -> None:
    ruta = tmp_path / "escalas.json"
    assert cargar_cache(ruta) == {}
    cache = fusionar({}, "tupad", {5: {1: "Aprobado"}})
    cache = fusionar(cache, "tupad", {5: {2: "Desaprobado"}, 7: {1: "Bien"}})
    guardar_cache(ruta, cache)
    assert cargar_cache(ruta) == {
        "tupad": {"5": {"1": "Aprobado", "2": "Desaprobado"}, "7": {"1": "Bien"}}
    }
    ruta.write_text("no es json", encoding="utf-8")
    assert cargar_cache(ruta) == {}


def test_la_escala_se_completa_con_el_cache_de_otra_corrida(casa: Path) -> None:
    entorno, _, _ = armar(rol="coordinacion_materia")
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    assert json.loads((casa / "escalas.json").read_text(encoding="utf-8")) == {
        "tupad": {"5": {"1": "Aprobado", "2": "Desaprobado"}}
    }
    (casa / "salidas").joinpath("2026-11-29").joinpath("informe.json").unlink()
    # Segunda corrida solo con la comisión 7001, donde nadie tiene todavía el «Desaprobado».
    entorno2, _, _ = armar(rol="tutor")
    assert main(["relevar", "--comision", "7001"], entorno2) == 0
    for archivo in listar_archivos(casa / "salidas"):
        documento = json.loads(archivo.ruta.read_text(encoding="utf-8"))
        if documento["comisiones"][0]["moodle_group_id"] != 7001:
            continue
        escala = next(a["escala"] for a in documento["actividades"] if a["cmid"] == 1201)
        assert escala["valores"] == ["Aprobado", "Desaprobado"]


def test_la_escala_incompleta_sin_cache_lleva_valor_n_y_aviso(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _, _ = armar(rol="tutor")
    assert main(["relevar", "--comision", "7001", "--json"], entorno) == 0
    datos = json.loads(capsys.readouterr().out)
    assert any(a["codigo"] == "escala_incompleta" for a in datos["dictados"][0]["avisos"])
    archivo = listar_archivos(casa / "salidas")[0]
    documento = json.loads(archivo.ruta.read_text(encoding="utf-8"))
    escala = next(a["escala"] for a in documento["actividades"] if a["cmid"] == 1201)
    assert escala["valores"] == ["Aprobado", "Valor 2"]


def test_registro_e_informe_en_la_carpeta_del_dia(tmp_path: Path) -> None:
    from datetime import datetime

    en = datetime(2026, 11, 29, 10, 0, 0, tzinfo=ZONA)
    carpeta = tmp_path / "2026-11-29"
    registrar(carpeta, carpeta / "a.json", "h" * 64, "nuevo", None, en)
    registrar(carpeta, carpeta / "a.json", "h" * 64, "duplicado", None, en)
    assert [r["estado"] for r in leer_registro(carpeta)] == ["nuevo", "duplicado"]
    assert guardar_informe(carpeta, {"x": 1}).read_text(encoding="utf-8").endswith("}\n")
    assert leer_registro(tmp_path / "otra") == []


def test_utilidades_de_conversion() -> None:
    assert a_entero("12") == 12 and a_entero("12.0") == 12 and a_entero("x") is None
    assert a_entero(True) is None and a_entero(None) is None and a_entero(3.5) is None
    assert a_decimal("83,5") == 83.5 and a_decimal(None) is None and a_decimal(True) is None
    assert redondear_nota(80.0) == 80 and redondear_nota(83.333333) == 83.3333
    assert limpiar_texto("<b>Hola</b>\x00  mundo &amp; más") == "Hola mundo & más"
