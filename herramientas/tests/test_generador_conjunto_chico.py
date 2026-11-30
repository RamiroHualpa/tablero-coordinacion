"""El conjunto `chico` versionado, la validez de la salida y la línea de comandos."""

from __future__ import annotations

import dataclasses
from pathlib import Path

import pytest
from ayuda_generador import CARPETA_SINTETICOS, SEMILLA, Conjunto
from contrato_tablero import validar_texto

from generador_sintetico.cli import principal
from generador_sintetico.configuracion import CHICO, Dictado, validar_configuracion
from generador_sintetico.salida import SalidaNoSegura, diferencias, escribir
from generador_sintetico.snapshots import construir

MAXIMO_BYTES = 2 * 1024 * 1024


@pytest.mark.parametrize("nombre", ["chico", "volumen"])
def test_el_validador_python_acepta_el_100_por_ciento_de_la_salida(
    nombre: str, request: pytest.FixtureRequest
) -> None:
    conjunto: Conjunto = request.getfixturevalue(nombre)
    assert conjunto.snapshots
    for ruta, texto in conjunto.archivos.items():
        if ruta.startswith(("cortes/", "serie/")):
            resultado = validar_texto(texto)
            assert resultado.valido, (ruta, [(e.codigo, e.ruta) for e in resultado.errores[:3]])


def test_el_conjunto_chico_versionado_es_exactamente_lo_que_se_genera(chico: Conjunto) -> None:
    assert CARPETA_SINTETICOS.is_dir()
    assert diferencias(chico.archivos, CARPETA_SINTETICOS) == []


def test_el_conjunto_chico_versionado_es_chico_y_tiene_fin_de_linea_lf(chico: Conjunto) -> None:
    archivos = [p for p in CARPETA_SINTETICOS.rglob("*") if p.is_file()]
    assert sum(p.stat().st_size for p in archivos) < MAXIMO_BYTES
    for archivo in archivos:
        datos = archivo.read_bytes()
        assert b"\r" not in datos, archivo
        assert datos.endswith(b"\n"), archivo
        datos.decode("utf-8")


def test_el_conjunto_chico_tiene_un_corte_de_todo_y_una_serie_de_cuatro(chico: Conjunto) -> None:
    cortes = [r for r in chico.snapshots if r.startswith("cortes/")]
    serie = sorted(r for r in chico.snapshots if r.startswith("serie/"))
    assert len(chico.fechas) == 1
    assert len(cortes) == len(chico.catalogo["comisiones"]) == 19
    assert len(serie) == 4
    assert len({r.split("/")[2] for r in serie}) == 1
    assert chico.manifiesto["cortes"] == ["2026-11-20T10:00:00-03:00"]
    assert [r.split("/")[1] for r in serie] == [
        "2026-10-30",
        "2026-11-06",
        "2026-11-13",
        "2026-11-20",
    ]


def test_la_linea_de_comandos_escribe_y_verifica(tmp_path: Path) -> None:
    destino = tmp_path / "salida"
    assert principal(["--salida", str(destino), "--semilla", str(SEMILLA)]) == 0
    assert principal(["--salida", str(destino), "--verificar"]) == 0
    assert (destino / "manifiesto.json").is_file()
    (destino / "catalogo.json").write_text("{}\n", encoding="utf-8")
    assert principal(["--salida", str(destino), "--verificar"]) == 1
    # Escribir de nuevo reemplaza el conjunto anterior (sin dejar sobrantes).
    sobrante = destino / "cortes" / "1999-01-01" / "x.json"
    sobrante.parent.mkdir(parents=True)
    sobrante.write_text("{}\n", encoding="utf-8")
    assert principal(["--salida", str(destino)]) == 0
    assert not sobrante.exists()
    assert principal(["--salida", str(destino), "--verificar"]) == 0


def test_no_pisa_una_carpeta_ajena(tmp_path: Path) -> None:
    (tmp_path / "apuntes.txt").write_text("mío\n", encoding="utf-8")
    with pytest.raises(SalidaNoSegura):
        escribir({"catalogo.json": "{}\n"}, tmp_path)
    assert principal(["--salida", str(tmp_path)]) == 2
    assert (tmp_path / "apuntes.txt").read_text(encoding="utf-8") == "mío\n"


def test_la_configuracion_invalida_se_rechaza() -> None:
    with pytest.raises(ValueError, match="Configuración inválida"):
        validar_configuracion(dataclasses.replace(CHICO, alumnos_max=500))
    with pytest.raises(ValueError, match="Configuración inválida"):
        validar_configuracion(
            dataclasses.replace(CHICO, dictados=(Dictado(0, 0, 1), Dictado(0, 0, 2)))
        )
    with pytest.raises(ValueError, match="Configuración inválida"):
        validar_configuracion(dataclasses.replace(CHICO, actividades=11))
    with pytest.raises(ValueError, match="--cortes"):
        construir(CHICO, SEMILLA, 0)
