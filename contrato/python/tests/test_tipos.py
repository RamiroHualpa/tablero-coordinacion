"""Los TypedDict de `contrato_tablero.tipos` declaran las mismas propiedades que el esquema."""

from __future__ import annotations

import json
from typing import Any

import pytest

from contrato_tablero import tipos
from documentos import CARPETA_ESQUEMA

ESQUEMA: dict[str, Any] = json.loads(
    (CARPETA_ESQUEMA / "seguimiento.snapshot.v1.schema.json").read_text(encoding="utf-8")
)
DEFS: dict[str, Any] = ESQUEMA["$defs"]

CORRESPONDENCIA: list[tuple[type, dict[str, Any]]] = [
    (tipos.SeguimientoSnapshot, ESQUEMA),
    (tipos.Generado, DEFS["generado"]),
    (tipos.Campus, DEFS["campus"]),
    (tipos.Dictado, DEFS["dictado"]),
    (tipos.Escala, DEFS["escala"]),
    (tipos.Actividad, DEFS["actividad"]),
    (tipos.Docente, DEFS["docente"]),
    (tipos.Resultado, DEFS["resultado"]),
    (tipos.Alumno, DEFS["alumno"]),
    (tipos.Comision, DEFS["comision"]),
]


@pytest.mark.parametrize(
    ("tipo", "definicion"), CORRESPONDENCIA, ids=lambda x: getattr(x, "__name__", "")
)
def test_el_tipado_coincide_con_las_propiedades_del_esquema(
    tipo: type, definicion: dict[str, Any]
) -> None:
    propiedades = set(definicion["properties"])
    assert set(tipo.__annotations__) == propiedades
    assert set(tipo.__required_keys__) == set(definicion["required"])  # type: ignore[attr-defined]
    assert set(tipo.__optional_keys__) == propiedades - set(definicion["required"])  # type: ignore[attr-defined]


def test_cada_propiedad_con_enumeracion_declara_sus_valores() -> None:
    pares = [
        (tipos.Modo, DEFS["generado"]["properties"]["modo"]["enum"]),
        (tipos.Modulo, DEFS["actividad"]["properties"]["modulo"]["enum"]),
        (tipos.RolDocente, DEFS["docente"]["properties"]["rol"]["enum"]),
        (tipos.EstadoAcceso, DEFS["alumno"]["properties"]["acceso_materia"]["enum"]),
        (tipos.Entrega, DEFS["resultado"]["properties"]["entrega"]["enum"]),
        (tipos.Correccion, DEFS["resultado"]["properties"]["correccion"]["enum"]),
    ]
    for literal, valores in pares:
        assert set(literal.__args__) == set(valores)  # type: ignore[attr-defined]


def test_las_dos_propiedades_de_acceso_comparten_enumeracion() -> None:
    propiedades = DEFS["alumno"]["properties"]
    assert propiedades["acceso_materia"]["enum"] == propiedades["acceso_campus"]["enum"]
