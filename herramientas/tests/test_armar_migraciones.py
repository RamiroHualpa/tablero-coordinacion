"""Pruebas de `armar_migraciones.py`: orden, hashes, transacción, guardia y salida determinista."""

from __future__ import annotations

import hashlib
import re
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import armar_migraciones as am  # noqa: E402


def _crear(carpeta: Path, archivos: dict[str, str]) -> Path:
    migraciones = carpeta / "supabase" / "migrations"
    migraciones.mkdir(parents=True)
    for nombre, texto in archivos.items():
        (migraciones / nombre).write_text(texto, encoding="utf-8", newline="\n")
    (carpeta / "package.json").write_text('{"version": "9.8.7"}', encoding="utf-8")
    return migraciones


ARCHIVOS = {
    "20261203000100_tercera.sql": "CREATE TABLE public.c (x int);\n",
    "20261201000100_primera.sql": "CREATE TABLE public.perfil (id int);\n",
    "20261201000200_segunda.sql": "CREATE TABLE public.b (x int);\n",
}


def test_orden_numerico_y_hashes(tmp_path: Path) -> None:
    carpeta = _crear(tmp_path, ARCHIVOS)
    sql = am.armar(carpeta)
    posiciones = [sql.index(f"-- {n}\n") for n in sorted(ARCHIVOS)]
    assert posiciones == sorted(posiciones)
    for nombre, texto in ARCHIVOS.items():
        digest = hashlib.sha256(texto.encode("utf-8")).hexdigest()
        assert f"--   {digest}  {nombre}" in sql
        assert f"-- sha256: {digest}" in sql
    assert "-- Versión del repositorio : 9.8.7" in sql
    assert "-- Migraciones             : 3" in sql


def test_una_transaccion_con_guardia_al_inicio(tmp_path: Path) -> None:
    sql = am.armar(_crear(tmp_path, ARCHIVOS))
    sentencias = [linea for linea in sql.splitlines() if re.fullmatch(r"(BEGIN|COMMIT);", linea)]
    assert sentencias == ["BEGIN;", "COMMIT;"]
    assert (
        sql.index("BEGIN;")
        < sql.index("to_regclass('public.perfil')")
        < sql.index("CREATE TABLE public.perfil")
    )
    assert sql.rstrip().endswith("COMMIT;")


def test_salida_determinista(tmp_path: Path) -> None:
    carpeta = _crear(tmp_path, ARCHIVOS)
    assert am.armar(carpeta) == am.armar(carpeta)


def test_rechaza_migraciones_que_controlan_la_transaccion(tmp_path: Path) -> None:
    carpeta = _crear(tmp_path, {"20261201000100_mala.sql": "BEGIN;\nSELECT 1;\nCOMMIT;\n"})
    with pytest.raises(am.ErrorDeArmado, match="controla la transacción"):
        am.armar(carpeta)


def test_acepta_begin_de_plpgsql(tmp_path: Path) -> None:
    texto = (
        "CREATE FUNCTION f() RETURNS int LANGUAGE plpgsql AS $$\nBEGIN\n  RETURN 1;\nEND;\n$$;\n"
    )
    assert texto.strip() in am.armar(_crear(tmp_path, {"20261201000100_f.sql": texto}))


def test_rechaza_nombres_invalidos_y_carpeta_vacia(tmp_path: Path) -> None:
    with pytest.raises(am.ErrorDeArmado, match="inválido"):
        am.armar(_crear(tmp_path, {"sin_fecha.sql": "SELECT 1;\n"}))
    vacia = tmp_path / "otra" / "supabase" / "migrations"
    vacia.mkdir(parents=True)
    with pytest.raises(am.ErrorDeArmado, match="No hay migraciones"):
        am.armar(vacia)


def test_cli_escribe_en_la_ruta_indicada(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    destino = tmp_path / "salida" / "consolidado.sql"
    assert am.main(["--salida", str(destino)]) == 0
    assert "Escrito" in capsys.readouterr().out
    assert destino.read_text(encoding="utf-8").startswith("-- ====")


def test_las_migraciones_reales_se_consolidan_en_orden() -> None:
    sql = am.armar()
    nombres = sorted(p.name for p in am.CARPETA_MIGRACIONES.glob("*.sql"))
    assert nombres[-1] == "20261213000100_ping.sql"
    posiciones = [sql.index(f"-- {n}\n") for n in nombres]
    assert posiciones == sorted(posiciones)
    assert len(re.findall(r"^COMMIT;$", sql, re.MULTILINE)) == 1
