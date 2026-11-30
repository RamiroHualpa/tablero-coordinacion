"""El corpus versionado de `contrato/ejemplos/` es exactamente lo que construye el script."""

from __future__ import annotations

from pathlib import Path

from generador_sintetico import construir_ejemplos as ce


def test_regenerar_produce_los_mismos_archivos() -> None:
    assert ce.diferencias() == []


def test_construir_es_determinista() -> None:
    assert ce.construir() == ce.construir()


def test_escribir_en_otra_carpeta_y_verificar(tmp_path: Path) -> None:
    ce.escribir(tmp_path)
    assert ce.diferencias(tmp_path) == []
    (tmp_path / "validos" / "minimo.json").write_text("{}\n", encoding="utf-8")
    (tmp_path / "invalidos" / "sobrante.json").write_text("{}\n", encoding="utf-8")
    assert ce.diferencias(tmp_path) == ["invalidos/sobrante.json", "validos/minimo.json"]


def test_cada_invalido_tiene_un_solo_defecto_y_los_validos_ninguno() -> None:
    from contrato_tablero import validar_texto

    archivos = ce.construir()
    for ruta, contenido in archivos.items():
        if ruta == "casos.json" or ruta.endswith("json_invalido.json"):
            continue
        resultado = validar_texto(contenido)
        if ruta.startswith("validos/"):
            assert resultado.valido, ruta
        else:
            assert len(resultado.codigos) == 1, (ruta, resultado.codigos)


def test_los_ejemplos_son_ficticios() -> None:
    for ruta, contenido in ce.construir().items():
        for linea in contenido.splitlines():
            if "@" in linea:
                assert "@example.edu" in linea, (ruta, linea)
