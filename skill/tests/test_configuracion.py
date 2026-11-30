"""Configuración, secretos y comando `configurar` (spec captura-y-subida, primera parte)."""

from __future__ import annotations

import stat
from pathlib import Path

import pytest

from conftest import contenido_env, entorno_de_prueba
from relevamiento.cli import main
from relevamiento.config import (
    CAMPUS,
    Configuracion,
    clave_password,
    dentro_de_un_repositorio,
    leer_env,
)
from relevamiento.errores import ErrorConfiguracion
from simulado import (
    CLAVE,
    CLAVE_ANON,
    CLAVE_SUPABASE,
    EMAIL,
    USUARIO,
    ServidorMoodle,
    ServidorSupabase,
)

SECRETOS = (CLAVE, CLAVE_SUPABASE, CLAVE_ANON, EMAIL, USUARIO)


def test_campus_conocidos() -> None:
    assert CAMPUS == {
        "tupad": "https://tup.sied.utn.edu.ar",
        "frm": "https://campustest.frm.utn.edu.ar",
    }


def test_lectura_del_env_con_comillas_y_comentarios() -> None:
    assert leer_env("# nota\nA=1\nB=\"dos\"\n\nC='tres'\nsin igual\n") == {
        "A": "1",
        "B": "dos",
        "C": "tres",
    }


def test_env_dentro_de_un_repositorio_se_rechaza(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / ".git").mkdir()
    ruta = tmp_path / "subcarpeta" / ".env"
    ruta.parent.mkdir()
    ruta.write_text(contenido_env(), encoding="utf-8")
    monkeypatch.setenv("RELEVAMIENTO_ENV", str(ruta))
    assert dentro_de_un_repositorio(ruta)
    with pytest.raises(ErrorConfiguracion, match="dentro de un repositorio"):
        Configuracion.cargar()


def test_env_fuera_del_repositorio_se_acepta(casa: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    config = Configuracion.cargar()
    assert config.campus_configurados() == ["tupad", "frm"]
    assert config.supabase().email == EMAIL
    assert config.moodle("tupad").url == CAMPUS["tupad"]


def test_ruta_alternativa_por_variable_de_entorno(
    casa: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    otra = tmp_path / "otro" / "credenciales"
    otra.parent.mkdir()
    otra.write_text(contenido_env(sin=("MOODLE_FRM_USUARIO",)), encoding="utf-8")
    monkeypatch.setenv("RELEVAMIENTO_ENV", str(otra))
    assert Configuracion.cargar().campus_configurados() == ["tupad"]


def test_falta_una_clave_la_nombra_sin_mostrar_las_demas(casa: Path) -> None:
    (casa / ".env").write_text(contenido_env(sin=("SUPABASE_EMAIL",)), encoding="utf-8")
    config = Configuracion.cargar()
    with pytest.raises(ErrorConfiguracion) as error:
        config.supabase()
    assert "SUPABASE_EMAIL" in str(error.value)
    assert not any(secreto in str(error.value) for secreto in SECRETOS)


def test_falta_el_archivo_indica_configurar(casa: Path) -> None:
    (casa / ".env").unlink()
    with pytest.raises(ErrorConfiguracion, match="configurar"):
        Configuracion.cargar()


def test_repr_no_muestra_secretos(casa: Path) -> None:
    config = Configuracion.cargar()
    textos = [
        repr(config),
        repr(config.moodle("tupad")),
        repr(config.supabase()),
        str(config.moodle("frm")),
    ]
    for texto in textos:
        assert "***" in texto
        assert not any(secreto in texto for secreto in SECRETOS)


def test_clave_de_password_por_campus() -> None:
    assert clave_password("tupad") == "MOODLE_TUPAD_PASSWORD"


# -- configurar ----------------------------------------------------------------------------------


def test_configurar_sin_terminal_se_niega_y_no_lee_secretos(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    (casa / ".env").unlink()
    consultas: list[str] = []

    def pedir(texto: str) -> str:
        consultas.append(texto)
        return "x"

    entorno = entorno_de_prueba(es_terminal=lambda: False, pedir_secreto=pedir)
    assert main(["configurar"], entorno) == 1
    salida = capsys.readouterr().out
    assert "terminal" in salida and "SUPABASE_URL" in salida
    assert consultas == []
    assert not (casa / ".env").exists()


def test_configurar_con_terminal_escribe_el_env_de_solo_lectura(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    (casa / ".env").unlink()
    respuestas = {
        "MOODLE_TUPAD_USUARIO": USUARIO,
        "MOODLE_TUPAD_PASSWORD": CLAVE,
        "SUPABASE_URL": "https://proyecto.example.edu",
        "SUPABASE_ANON_KEY": CLAVE_ANON,
        "SUPABASE_EMAIL": EMAIL,
        "SUPABASE_PASSWORD": CLAVE_SUPABASE,
    }

    def pedir(texto: str) -> str:
        return respuestas.get(texto.split(" ")[0].rstrip(":"), "")

    entorno = entorno_de_prueba(es_terminal=lambda: True, pedir_secreto=pedir)
    assert main(["configurar"], entorno) == 0
    salida = capsys.readouterr().out
    assert not any(secreto in salida for secreto in SECRETOS)
    ruta = casa / ".env"
    assert ruta.is_file()
    assert not ruta.stat().st_mode & stat.S_IWRITE  # solo lectura
    config = Configuracion.cargar()
    assert config.campus_configurados() == ["tupad"]
    assert config.supabase().password == CLAVE_SUPABASE


def test_configurar_verificar_informa_ok_sin_mostrar_secretos(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    moodle = ServidorMoodle()
    supabase = ServidorSupabase([])
    entorno = entorno_de_prueba(
        es_terminal=lambda: False,
        transporte_moodle=moodle.transporte(),
        transporte_supabase=supabase.transporte(),
    )
    assert main(["configurar", "--verificar"], entorno) == 0
    salida = capsys.readouterr().out
    for linea in ("tupad: token OK", "frm: token OK", "supabase: login OK"):
        assert linea in salida
    assert not any(secreto in salida for secreto in SECRETOS)
    assert "token-simulado" not in salida


def test_configurar_verificar_con_credenciales_malas(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    (casa / ".env").write_text(
        contenido_env().replace(CLAVE_SUPABASE, "otra-clave-distinta"), encoding="utf-8"
    )
    entorno = entorno_de_prueba(
        es_terminal=lambda: False,
        transporte_moodle=ServidorMoodle().transporte(),
        transporte_supabase=ServidorSupabase([]).transporte(),
    )
    codigo = main(["configurar", "--verificar"], entorno)
    salida = capsys.readouterr().out
    assert codigo == 1
    assert "supabase: login FALLÓ" in salida
    assert EMAIL not in salida and "otra-clave-distinta" not in salida
