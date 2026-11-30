"""`SKILL.md`: activación, flujo por perfil y prohibiciones (spec comandos-y-modos)."""

from __future__ import annotations

from pathlib import Path

SKILL_MD = Path(__file__).resolve().parents[1] / "SKILL.md"
COMANDOS = ("configurar", "descubrir", "relevar", "validar", "subir", "estado")


def texto() -> str:
    return SKILL_MD.read_text(encoding="utf-8")


def test_cabecera_y_descripcion_de_activacion() -> None:
    lineas = texto().splitlines()
    assert lineas[0] == "---"
    assert lineas[1] == "name: relevamiento-seguimiento"
    descripcion = lineas[2]
    assert descripcion.startswith("description: ")
    for frase in (
        "relevar el campus",
        "actualizar el tablero",
        "subir el seguimiento",
        "estado de las cargas",
    ):
        assert frase in descripcion


def test_flujo_por_perfil_y_orden_de_los_pasos() -> None:
    cuerpo = texto()
    for perfil in ("Tutor", "Profesor", "Coordinación de carrera"):
        assert perfil in cuerpo
    posiciones = [cuerpo.index(f"**`{paso}`") for paso in ("estado", "relevar", "validar")]
    assert posiciones == sorted(posiciones)
    assert "preguntale si sube" in cuerpo
    assert cuerpo.index("Revisar el informe") < cuerpo.index(
        "`subir`", cuerpo.index("Revisar el informe")
    )


def test_primer_uso_no_pide_contrasenas_en_la_conversacion() -> None:
    cuerpo = texto()
    assert "python -m relevamiento configurar" in cuerpo
    assert "en su propia terminal" in cuerpo
    assert "No le pidas contraseñas en la conversación" in cuerpo


def test_prohibiciones_expresas() -> None:
    cuerpo = texto()
    assert "No leer ni mostrar el contenido del `.env`" in cuerpo
    assert "No pegar nombres de alumnos" in cuerpo
    assert "No escribir en Moodle" in cuerpo
    assert "No subir un snapshot que no pasó `validar`" in cuerpo


def test_indica_donde_se_ejecutan_los_comandos() -> None:
    cuerpo = texto()
    assert "python -m relevamiento" in cuerpo and "carpeta `skill/`" in cuerpo
    assert "C:\\Python Scripts" in cuerpo
    for comando in COMANDOS:
        assert f"`{comando}" in cuerpo


def test_no_contiene_secretos_ni_datos_reales() -> None:
    cuerpo = texto()
    assert "@" not in cuerpo
    assert "wstoken" not in cuerpo
