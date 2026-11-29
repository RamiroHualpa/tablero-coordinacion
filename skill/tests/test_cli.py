import subprocess
import sys
import tomllib
from pathlib import Path

import pytest

from relevamiento import __version__
from relevamiento.cli import SUBCOMANDOS_RESERVADOS, main

RAIZ_PROYECTO = Path(__file__).resolve().parents[1]


def test_version_coincide_con_pyproject(capsys: pytest.CaptureFixture[str]) -> None:
    pyproject = tomllib.loads((RAIZ_PROYECTO / "pyproject.toml").read_text(encoding="utf-8"))
    assert pyproject["project"]["version"] == __version__
    assert main(["--version"]) == 0
    assert capsys.readouterr().out.strip() == f"relevamiento {__version__}"


@pytest.mark.parametrize("nombre", sorted(SUBCOMANDOS_RESERVADOS))
def test_subcomando_reservado_termina_con_2(
    nombre: str, capsys: pytest.CaptureFixture[str]
) -> None:
    assert main([nombre]) == 2
    assert "skill-de-relevamiento" in capsys.readouterr().err


def test_subcomando_inexistente_lista_los_validos(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["inventado"]) == 2
    error = capsys.readouterr().err
    for nombre in SUBCOMANDOS_RESERVADOS:
        assert nombre in error


def test_ejecucion_como_modulo() -> None:
    resultado = subprocess.run(
        [sys.executable, "-m", "relevamiento", "--version"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert resultado.returncode == 0
    assert resultado.stdout.strip() == f"relevamiento {__version__}"


def test_sin_dependencias_de_ejecucion() -> None:
    pyproject = tomllib.loads((RAIZ_PROYECTO / "pyproject.toml").read_text(encoding="utf-8"))
    assert pyproject["project"]["dependencies"] == []
