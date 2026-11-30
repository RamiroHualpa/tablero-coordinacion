"""JSON canónico RFC 8785 y hash de idempotencia."""

from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path
from typing import Any

import pytest

from contrato_tablero import calcular_hash, canonizar
from documentos import RAIZ_CONTRATO, documento_base, modificado

VECTORES: dict[str, Any] = json.loads(
    (RAIZ_CONTRATO / "vectores" / "hash.json").read_text(encoding="utf-8")
)
EJEMPLOS = RAIZ_CONTRATO / "ejemplos"


# --- reglas de canonización ---


def test_claves_ordenadas_y_sin_espacios() -> None:
    assert (
        canonizar({"b": [1, 2], "a": {"y": None, "x": True}})
        == '{"a":{"x":true,"y":null},"b":[1,2]}'
    )


def test_el_orden_de_las_claves_es_por_unidades_utf16() -> None:
    # U+1F600 se escribe 0xD83D 0xDE00 en UTF-16: va antes que U+FFFF.
    assert canonizar({"￿": 1, "\U0001f600": 2}) == '{"\U0001f600":2,"￿":1}'
    # Por punto de código iría al revés: la diferencia es justamente la trampa.
    assert sorted(["￿", "\U0001f600"]) == ["￿", "\U0001f600"]


@pytest.mark.parametrize(
    ("valor", "esperado"),
    [
        (80.0, "80"),
        (80, "80"),
        (0.5, "0.5"),
        (-0.0, "0"),
        (0.0001, "0.0001"),
        (0.000001, "0.000001"),
        (1e-7, "1e-7"),
        (1e21, "1e+21"),
        (1e20, "100000000000000000000"),
        (123456789012345680000, "123456789012345680000"),
        (2**53 + 1, "9007199254740992"),
        (-12.5, "-12.5"),
        (1.5e300, "1.5e+300"),
        (5e-324, "5e-324"),
    ],
)
def test_formato_de_numeros_ecmascript(valor: float, esperado: str) -> None:
    assert canonizar(valor) == esperado


@pytest.mark.parametrize("valor", [math.nan, math.inf, -math.inf])
def test_los_numeros_no_finitos_no_se_canonizan(valor: float) -> None:
    with pytest.raises(ValueError):
        canonizar(valor)


def test_escapes_de_cadenas() -> None:
    assert canonizar('a"b\\c') == '"a\\"b\\\\c"'
    assert canonizar("\b\t\n\f\r") == '"\\b\\t\\n\\f\\r"'
    assert canonizar("\x01\x1f\x0b") == '"\\u0001\\u001f\\u000b"'
    # No se escapan la barra, DEL, U+2028 ni los caracteres no ASCII.
    assert canonizar("/\x7f é😀") == '"/\x7f é😀"'


def test_booleanos_nulos_y_listas() -> None:
    assert canonizar([True, False, None, [], {}]) == "[true,false,null,[],{}]"
    assert canonizar((1, 2)) == "[1,2]"


def test_un_tipo_que_no_es_json_se_rechaza() -> None:
    with pytest.raises(TypeError):
        canonizar({"a": {1, 2}})


# --- hash ---


def test_mismo_contenido_en_distinto_orden_tiene_el_mismo_hash() -> None:
    uno = {"a": 1, "b": {"c": 2, "d": 3}}
    otro = {"b": {"d": 3, "c": 2}, "a": 1}
    assert calcular_hash(uno) == calcular_hash(otro)


def test_el_bloque_generado_no_entra_en_el_hash() -> None:
    base = documento_base()
    otro = json.loads(json.dumps(base))
    otro["generado"]["en"] = "2030-01-01T00:00:00Z"
    otro["generado"]["herramienta"] = "otra herramienta"
    otro["generado"]["hash"] = "f" * 64
    assert calcular_hash(otro) == calcular_hash(base)


def test_cambiar_una_nota_cambia_el_hash() -> None:
    base = documento_base()
    cambiado = modificado(base, ("/comisiones/0/alumnos/0/resultados/0/nota", 81))
    assert calcular_hash(cambiado) != calcular_hash(base)


def test_cambiar_una_extension_cambia_el_hash() -> None:
    uno = modificado(documento_base(), ("/extensiones", {"fuente_x": {"k": 1}}))
    otro = modificado(documento_base(), ("/extensiones", {"fuente_x": {"k": 2}}))
    assert calcular_hash(uno) != calcular_hash(otro)


def test_un_decimal_entero_hashea_igual_que_el_entero() -> None:
    entero = modificado(documento_base(), ("/comisiones/0/alumnos/0/resultados/0/nota", 80))
    decimal = modificado(documento_base(), ("/comisiones/0/alumnos/0/resultados/0/nota", 80.0))
    assert calcular_hash(entero) == calcular_hash(decimal)


def test_el_hash_es_sha256_minuscula_de_64_caracteres() -> None:
    hash_ = calcular_hash({"a": 1})
    assert hash_ == hashlib.sha256(b'{"a":1}').hexdigest()
    assert len(hash_) == 64
    assert hash_ == hash_.lower()


# --- vectores compartidos ---


@pytest.mark.parametrize("vector", VECTORES["canonizacion"], ids=lambda v: str(v["nombre"]))
def test_vectores_de_canonizacion(vector: dict[str, Any]) -> None:
    canonica = canonizar(vector["entrada"])
    assert canonica == vector["canonica"]
    assert hashlib.sha256(canonica.encode("utf-8")).hexdigest() == vector["hash"]


@pytest.mark.parametrize("vector", VECTORES["documentos"], ids=lambda v: str(v["nombre"]))
def test_vectores_de_documentos(vector: dict[str, Any]) -> None:
    sin_generado = {k: v for k, v in vector["entrada"].items() if k != "generado"}
    assert canonizar(sin_generado) == vector["canonica"]
    assert calcular_hash(vector["entrada"]) == vector["hash"]


def test_los_vectores_cubren_las_trampas_del_contrato() -> None:
    texto = (RAIZ_CONTRATO / "vectores" / "hash.json").read_text(encoding="utf-8")
    nombres = {v["nombre"] for v in VECTORES["canonizacion"]}
    assert {
        "tildes_orden_utf16",
        "plano_no_basico_orden",
        "numeros_del_contrato",
        "anidacion_profunda",
    } <= nombres
    assert {"listas_vacias", "escapes_control", "numeros_extremos"} <= nombres
    assert "80.0" in texto
    assert "-0," in texto
    assert "0.0001" in texto


def test_el_hash_de_cada_ejemplo_valido_coincide_con_su_generado_hash() -> None:
    archivos = sorted((EJEMPLOS / "validos").glob("*.json"))
    assert len(archivos) >= 6
    for archivo in archivos:
        documento = json.loads(Path(archivo).read_text(encoding="utf-8"))
        assert calcular_hash(documento) == documento["generado"]["hash"], archivo.name
