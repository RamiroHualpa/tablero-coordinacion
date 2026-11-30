import subprocess
import sys
import tomllib
from pathlib import Path

import pytest

from relevamiento import __version__
from relevamiento.cli import main

RAIZ_PROYECTO = Path(__file__).resolve().parents[1]
COMANDOS = ("configurar", "descubrir", "relevar", "validar", "subir", "estado")


def test_version_coincide_con_pyproject(capsys: pytest.CaptureFixture[str]) -> None:
    pyproject = tomllib.loads((RAIZ_PROYECTO / "pyproject.toml").read_text(encoding="utf-8"))
    assert pyproject["project"]["version"] == __version__
    assert main(["--version"]) == 0
    assert capsys.readouterr().out.strip() == f"relevamiento {__version__}"


def test_ayuda_lista_los_seis_comandos(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["--help"]) == 0
    salida = capsys.readouterr().out
    lineas = [linea.strip() for linea in salida.splitlines()]
    for comando in COMANDOS:
        i = next(i for i, linea in enumerate(lineas) if linea.split()[:1] == [comando])
        # Cada comando lleva su descripción: en la misma línea o, en Python 3.11 (argparse
        # alinea distinto los subcomandos), en la siguiente.
        descripcion = lineas[i].split(maxsplit=1)[1:] or lineas[i + 1 : i + 2]
        assert descripcion and descripcion[0]


def test_sin_comando_muestra_la_ayuda_con_codigo_1(capsys: pytest.CaptureFixture[str]) -> None:
    assert main([]) == 1
    assert "relevar" in capsys.readouterr().err


def test_comando_inexistente_termina_con_1(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["inventado"]) == 1
    assert "relevar" in capsys.readouterr().err


def test_opcion_desconocida_muestra_la_ayuda_del_comando(
    capsys: pytest.CaptureFixture[str],
) -> None:
    assert main(["relevar", "--rapido"]) == 1
    error = capsys.readouterr().err
    assert "--comision" in error and "--todo" in error


@pytest.mark.parametrize("comando", COMANDOS)
def test_todos_aceptan_campus_y_json(comando: str, capsys: pytest.CaptureFixture[str]) -> None:
    assert main([comando, "--help"]) == 0
    ayuda = capsys.readouterr().out
    assert "--campus" in ayuda and "--json" in ayuda


def test_banderas_excluyentes(capsys: pytest.CaptureFixture[str], casa: Path) -> None:
    assert main(["relevar", "--curso", "57", "--todo"]) == 1
    assert "excluyentes" in capsys.readouterr().out


def test_ejecucion_como_modulo() -> None:
    resultado = subprocess.run(
        [sys.executable, "-m", "relevamiento", "--version"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert resultado.returncode == 0
    assert resultado.stdout.strip() == f"relevamiento {__version__}"


def test_dependencias_de_ejecucion_declaradas() -> None:
    pyproject = tomllib.loads((RAIZ_PROYECTO / "pyproject.toml").read_text(encoding="utf-8"))
    nombres = {
        d.split(">")[0].split("=")[0].split("<")[0].strip()
        for d in pyproject["project"]["dependencies"]
    }
    assert nombres == {"contrato-tablero", "httpx", "tzdata"}
