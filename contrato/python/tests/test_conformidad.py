"""Conformidad del validador Python con el corpus compartido `contrato/ejemplos/casos.json`.

La prueba gemela de TypeScript (`contrato/src/conformidad.test.ts`) lee el mismo manifiesto: una
divergencia entre validadores hace fallar la prueba de uno de los dos.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from contrato_tablero import ResultadoValidacion, validar, validar_texto
from documentos import CARPETA_EJEMPLOS, RAIZ_CONTRATO, volumen

MANIFIESTO: dict[str, Any] = json.loads(
    (CARPETA_EJEMPLOS / "casos.json").read_text(encoding="utf-8")
)
CASOS: list[dict[str, Any]] = MANIFIESTO["casos"]
CATALOGO = {
    c["codigo"]
    for c in json.loads((RAIZ_CONTRATO / "codigos.json").read_text(encoding="utf-8"))["codigos"]
}


def _identificador(caso: dict[str, Any]) -> str:
    return str(caso.get("archivo", caso.get("id")))


def _ejecutar(caso: dict[str, Any]) -> ResultadoValidacion:
    if "archivo" in caso:
        return validar_texto((CARPETA_EJEMPLOS / caso["archivo"]).read_text(encoding="utf-8"))
    receta = caso["construccion"]
    assert receta["tipo"] == "volumen"
    return validar(volumen(receta["alumnos"], receta["actividades"]))


@pytest.mark.parametrize("caso", CASOS, ids=_identificador)
def test_el_caso_da_el_veredicto_los_codigos_y_las_rutas_esperados(caso: dict[str, Any]) -> None:
    resultado = _ejecutar(caso)
    assert resultado.valido is caso["valido"]
    assert resultado.codigos == set(caso["codigos"])
    rutas = {e.ruta for e in resultado.errores}
    for esperada in caso["rutas"]:
        assert esperada in rutas


def test_cobertura_minima_del_manifiesto() -> None:
    validos = [c for c in CASOS if c["valido"]]
    assert len(validos) >= 6
    nombres = {Path(c["archivo"]).stem for c in validos}
    assert {
        "minimo",
        "completo",
        "varias_comisiones",
        "con_extensiones",
        "escala_no_numerica",
        "unicode",
    } <= nombres
    cubiertos = {codigo for c in CASOS if not c["valido"] for codigo in c["codigos"]}
    assert cubiertos == CATALOGO, f"sin caso: {sorted(CATALOGO - cubiertos)}"


def test_cada_defecto_del_manifiesto_es_unico() -> None:
    for caso in CASOS:
        if not caso["valido"]:
            assert len(caso["codigos"]) == 1, _identificador(caso)


def test_los_validos_no_tienen_errores_y_los_invalidos_si() -> None:
    for caso in CASOS:
        assert bool(caso["codigos"]) is (not caso["valido"])


def test_no_hay_archivos_huerfanos_ni_entradas_sin_archivo() -> None:
    en_disco = {
        f"{subcarpeta}/{p.name}"
        for subcarpeta in ("validos", "invalidos")
        for p in (CARPETA_EJEMPLOS / subcarpeta).glob("*.json")
    }
    en_manifiesto = {c["archivo"] for c in CASOS if "archivo" in c}
    assert en_disco - en_manifiesto == set(), "archivos huérfanos sin entrada en casos.json"
    assert en_manifiesto - en_disco == set(), "entradas de casos.json sin archivo"
    sin_archivo = [c["id"] for c in CASOS if "archivo" not in c]
    assert sin_archivo == ["snapshot_demasiado_grande"]


def test_los_codigos_emitidos_por_el_corpus_existen_en_el_catalogo() -> None:
    emitidos: set[str] = set()
    for caso in CASOS:
        emitidos |= _ejecutar(caso).codigos
    assert emitidos <= CATALOGO
