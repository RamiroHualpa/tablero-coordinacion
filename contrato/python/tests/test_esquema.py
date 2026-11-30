"""Esquema, catálogo de códigos, versionado y huellas del contrato."""

from __future__ import annotations

import json
import re
import shutil
from pathlib import Path
from typing import Any

import pytest
from jsonschema import Draft202012Validator

from contrato_tablero import esquema as modulo_esquema
from contrato_tablero import validar
from contrato_tablero.esquema import (
    VERSIONES_SOPORTADAS,
    cargar_desde,
    cargar_esquemas,
    huella,
    verificar_huellas,
)
from documentos import CARPETA_ESQUEMA, RAIZ_CONTRATO, documento_base, modificado

ARCHIVO = CARPETA_ESQUEMA / "seguimiento.snapshot.v1.schema.json"
FASES = {"version", "entrada", "esquema", "coherencia"}


def _esquema() -> dict[str, Any]:
    cargado: dict[str, Any] = json.loads(ARCHIVO.read_text(encoding="utf-8"))
    return cargado


def _objetos(nodo: Any, ruta: str = "") -> list[tuple[str, dict[str, Any]]]:
    """Todos los subesquemas que declaran `properties`, con su ruta."""
    encontrados: list[tuple[str, dict[str, Any]]] = []
    if isinstance(nodo, dict):
        if "properties" in nodo and isinstance(nodo["properties"], dict):
            encontrados.append((ruta, nodo))
        for clave, valor in nodo.items():
            encontrados.extend(_objetos(valor, f"{ruta}/{clave}"))
    elif isinstance(nodo, list):
        for posicion, valor in enumerate(nodo):
            encontrados.extend(_objetos(valor, f"{ruta}/{posicion}"))
    return encontrados


def test_el_esquema_es_valido_contra_el_metaesquema_2020_12() -> None:
    esquema = _esquema()
    Draft202012Validator.check_schema(esquema)
    assert esquema["$schema"] == "https://json-schema.org/draft/2020-12/schema"
    assert esquema["$id"] == "urn:tablero-coordinacion:seguimiento.snapshot:1"
    assert esquema["title"]
    assert esquema["x-version-esquema"] == "1.0.0"


def test_todos_los_objetos_son_cerrados_salvo_extensiones() -> None:
    for ruta, objeto in _objetos(_esquema()):
        assert objeto.get("additionalProperties") is False, ruta


def test_extensiones_es_el_unico_espacio_libre() -> None:
    extensiones = _esquema()["$defs"]["extensiones"]
    assert extensiones["additionalProperties"] == {"type": "object"}
    assert extensiones["propertyNames"]["pattern"] == "^[a-z][a-z0-9_]{1,31}$"


def test_el_esquema_no_tiene_datos_de_contacto_ni_condiciones_derivadas() -> None:
    prohibidas = {
        "email", "correo", "mail", "dni", "documento", "telefono", "celular", "direccion",
        "regular", "promocionado", "habilitado", "en_riesgo", "inactivo", "clasificacion",
    }  # fmt: skip
    nombres = {nombre for _, objeto in _objetos(_esquema()) for nombre in objeto["properties"]}
    assert nombres.isdisjoint(prohibidas)


def test_toda_propiedad_salvo_las_opcionales_es_obligatoria() -> None:
    opcionales = {"extensiones", "carrera_codigo"}
    for ruta, objeto in _objetos(_esquema()):
        if ruta.endswith("/extensiones"):
            continue
        assert set(objeto["properties"]) - set(objeto["required"]) <= opcionales, ruta


def test_un_solo_origen_del_esquema() -> None:
    cargado = cargar_esquemas()[1]
    assert cargado.contenido == ARCHIVO.read_bytes()
    assert cargado.archivo == ARCHIVO
    assert modulo_esquema.carpeta_de_esquemas() == (CARPETA_ESQUEMA, "repositorio")
    # No existe un segundo archivo editable dentro del paquete.
    paquete = Path(modulo_esquema.__file__).parent
    assert not list(paquete.rglob("*.schema.json"))


def test_versiones_soportadas_coinciden_con_los_archivos_de_esquema() -> None:
    assert set(VERSIONES_SOPORTADAS) == set(cargar_esquemas())
    for mayor, menor_maxima in VERSIONES_SOPORTADAS.items():
        version = cargar_esquemas()[mayor].version
        assert version.startswith(f"{mayor}.")
        assert int(version.split(".")[1]) <= menor_maxima


# --- catálogo de códigos ---


def _catalogo() -> list[dict[str, str]]:
    datos = json.loads((RAIZ_CONTRATO / "codigos.json").read_text(encoding="utf-8"))
    codigos: list[dict[str, str]] = datos["codigos"]
    return codigos


def test_el_catalogo_tiene_los_21_codigos_con_fase_y_descripcion() -> None:
    catalogo = _catalogo()
    codigos = [c["codigo"] for c in catalogo]
    assert len(codigos) == 21
    assert len(set(codigos)) == 21
    assert "ACCESO_INCOHERENTE" in codigos
    for entrada in catalogo:
        assert re.fullmatch(r"[A-Z]+(_[A-Z]+)*", entrada["codigo"])
        assert entrada["fase"] in FASES
        assert len(entrada["descripcion"]) > 20


def test_el_codigo_de_cada_validador_existe_en_el_catalogo() -> None:
    catalogo = {c["codigo"] for c in _catalogo()}
    fuentes = Path(modulo_esquema.__file__).parent
    emitidos: set[str] = set()
    for archivo in fuentes.glob("*.py"):
        texto = archivo.read_text(encoding="utf-8")
        emitidos |= set(re.findall(r'(?:_error|ErrorValidacion)\(\s*"([A-Z_]+)"', texto))
    assert emitidos
    assert emitidos <= catalogo
    # y al revés: no hay códigos huérfanos en el catálogo
    assert catalogo <= emitidos


# --- versionado: huellas y registro de cambios ---


def _huellas() -> dict[str, str]:
    registradas: dict[str, str] = json.loads(
        (CARPETA_ESQUEMA / "huellas.json").read_text(encoding="utf-8")
    )
    return registradas


def test_las_huellas_registradas_coinciden_con_los_esquemas() -> None:
    assert verificar_huellas(CARPETA_ESQUEMA, _huellas()) == []


def test_alterar_el_esquema_sin_subir_la_version_falla(tmp_path: Path) -> None:
    for archivo in CARPETA_ESQUEMA.glob("seguimiento.snapshot.v*.schema.json"):
        shutil.copy(archivo, tmp_path / archivo.name)
    copia = tmp_path / ARCHIVO.name
    alterado = json.loads(copia.read_text(encoding="utf-8"))
    alterado["properties"]["version"]["pattern"] = "^1\\..*$"
    copia.write_text(json.dumps(alterado, indent=2), encoding="utf-8")
    problemas = verificar_huellas(tmp_path, _huellas())
    assert len(problemas) == 1
    assert "sigue declarando la versión 1.0.0" in problemas[0]


def test_una_version_nueva_exige_registrar_su_huella(tmp_path: Path) -> None:
    copia = tmp_path / ARCHIVO.name
    alterado = _esquema()
    alterado["x-version-esquema"] = "1.1.0"
    copia.write_text(json.dumps(alterado, indent=2), encoding="utf-8")
    assert "no tiene huella registrada" in verificar_huellas(tmp_path, _huellas())[0]


def test_la_huella_ignora_el_fin_de_linea() -> None:
    assert huella(b"a\r\nb\n") == huella(b"a\nb\n")


def test_el_changelog_registra_cada_version_del_esquema() -> None:
    changelog = (RAIZ_CONTRATO / "CHANGELOG.md").read_text(encoding="utf-8")
    for cargado in cargar_esquemas().values():
        assert re.search(
            rf"^## {re.escape(cargado.version)} — \d{{4}}-\d{{2}}-\d{{2}}$", changelog, re.MULTILINE
        )
    assert set(_huellas()) == {c.version for c in cargar_esquemas().values()}


# --- convivencia de versiones mayores y aceptación del receptor -----------------------------------


def test_dos_versiones_mayores_conviven_y_se_elige_por_la_mayor(tmp_path: Path) -> None:
    shutil.copy(ARCHIVO, tmp_path / ARCHIVO.name)
    segunda = _esquema()
    segunda["$id"] = "urn:tablero-coordinacion:seguimiento.snapshot:2"
    segunda["x-version-esquema"] = "2.0.0"
    segunda["properties"]["version"]["pattern"] = r"^2\.[0-9]+\.[0-9]+$"
    (tmp_path / "seguimiento.snapshot.v2.schema.json").write_text(
        json.dumps(segunda), encoding="utf-8"
    )
    cargados = cargar_desde(tmp_path)
    assert {m: c.version for m, c in cargados.items()} == {1: "1.0.0", 2: "2.0.0"}
    assert (
        cargados[2].esquema["properties"]["version"]["pattern"]
        != cargados[1].esquema["properties"]["version"]["pattern"]
    )


def test_un_receptor_nuevo_acepta_un_emisor_viejo_y_rechaza_uno_mas_nuevo(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    documento = documento_base()
    monkeypatch.setitem(VERSIONES_SOPORTADAS, 1, 2)  # un receptor que conoce hasta 1.2.x
    assert validar(documento).valido  # emisor 1.0.0
    assert validar(modificado(documento, ("/version", "1.2.9"))).valido
    assert validar(modificado(documento, ("/version", "1.3.0"))).codigos == {"VERSION_NO_SOPORTADA"}
