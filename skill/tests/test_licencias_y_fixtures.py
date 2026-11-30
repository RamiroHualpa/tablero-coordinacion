"""Avisos de licencia de los módulos portados, fixtures sintéticas y sintaxis de Python 3.11."""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest

SKILL = Path(__file__).resolve().parents[1]
RAIZ = SKILL.parent
PAQUETE = SKILL / "src" / "relevamiento"
LEYENDA = (
    "Adaptado de tup-campus-navigator (MIT, © 2026 Juan Ignacio Sarmiento). "
    "Ver THIRD_PARTY_NOTICES.md"
)
PORTADOS = ("cliente", "grupos", "padron", "entregas", "calificador", "titulos")


@pytest.mark.parametrize("modulo", PORTADOS)
def test_modulo_portado_lleva_la_leyenda(modulo: str) -> None:
    texto = (PAQUETE / "moodle" / f"{modulo}.py").read_text(encoding="utf-8")
    assert LEYENDA in texto.split("from __future__")[0]


def test_todo_modulo_con_leyenda_figura_en_el_aviso_y_viceversa() -> None:
    con_leyenda = {
        p.stem for p in PAQUETE.rglob("*.py") if LEYENDA in p.read_text(encoding="utf-8")
    }
    assert con_leyenda == set(PORTADOS)
    aviso = (RAIZ / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
    for modulo in PORTADOS:
        assert f"{modulo}.py" in aviso


def test_el_aviso_incluye_el_texto_de_la_licencia_mit() -> None:
    aviso = (RAIZ / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
    assert "Permission is hereby granted, free of charge" in aviso
    assert "Copyright (c) 2026 Juan Ignacio Sarmiento" in aviso


def test_no_depende_de_tup_campus_navigator_en_ejecucion() -> None:
    for ruta in PAQUETE.rglob("*.py"):
        arbol = ast.parse(ruta.read_text(encoding="utf-8"))
        for nodo in ast.walk(arbol):
            nombres: list[str] = []
            if isinstance(nodo, ast.Import):
                nombres = [a.name for a in nodo.names]
            elif isinstance(nodo, ast.ImportFrom) and nodo.module:
                nombres = [nodo.module]
            for nombre in nombres:
                assert "navigator" not in nombre and not nombre.startswith("mcp")


def test_fixtures_sin_datos_reales() -> None:
    correo = re.compile(r"[\w.+-]+@([\w-]+(?:\.[\w-]+)+)")
    carpeta = SKILL / "tests" / "fixtures"
    archivos = [p for p in carpeta.rglob("*") if p.is_file()]
    assert archivos
    for ruta in archivos:
        for dominio in correo.findall(ruta.read_text(encoding="utf-8")):
            assert dominio == "example.edu", f"{ruta.name}: {dominio}"


def test_los_ids_de_las_fixtures_son_inventados() -> None:
    """Ids de usuario (500 a 9999) y de curso (9001 a 9100): ninguno corresponde a un campus."""
    carpeta = SKILL / "tests" / "fixtures" / "moodle"
    texto = " ".join(p.read_text(encoding="utf-8") for p in carpeta.glob("*.json"))
    assert "tup.sied" not in texto and "campustest" not in texto


def test_el_codigo_y_las_pruebas_se_leen_como_python_311() -> None:
    for carpeta in (PAQUETE, SKILL / "tests"):
        for ruta in carpeta.rglob("*.py"):
            ast.parse(ruta.read_text(encoding="utf-8"), filename=str(ruta), feature_version=(3, 11))


def test_el_paquete_no_escribe_en_moodle() -> None:
    texto = "\n".join(p.read_text(encoding="utf-8") for p in PAQUETE.rglob("*.py"))
    for escritura in ("save_grade", "save_submission", "add_discussion", "send_instant_messages"):
        assert escritura not in texto
