"""Pruebas de punta a punta de la guardia sobre repositorios temporales creados al vuelo."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from guardia_datos.archivos import enumerar
from guardia_datos.cli import main
from guardia_datos.permitidos import ConfiguracionInvalida, cargar

EMAIL_REAL = "persona" + "@" + "dominio-real" + ".org"
TIENE_GIT = shutil.which("git") is not None
requiere_git = pytest.mark.skipif(not TIENE_GIT, reason="git no está disponible")


def git(raiz: Path, *args: str) -> None:
    subprocess.run(["git", "-C", str(raiz), *args], check=True, capture_output=True)


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    raiz = tmp_path / "repo"
    raiz.mkdir()
    if TIENE_GIT:
        git(raiz, "init", "-q")
    (raiz / ".gitignore").write_text("salidas/\n.env\n", encoding="utf-8")
    return raiz


def escribir(raiz: Path, ruta: str, texto: str) -> None:
    destino = raiz / ruta
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(texto, encoding="utf-8")


def sin_permitidos(raiz: Path) -> list[str]:
    archivo = raiz / "vacio.json"
    archivo.write_text(json.dumps({"permitidos": []}), encoding="utf-8")
    return ["--raiz", str(raiz), "--permitidos", str(archivo)]


@requiere_git
def test_repositorio_limpio_devuelve_0(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    escribir(repo, "a.md", "contacto: ana.perez@example.edu\n")
    assert main(sin_permitidos(repo)) == 0
    assert "sin infracciones" in capsys.readouterr().out


@requiere_git
def test_email_real_devuelve_1_con_ruta_y_linea(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    escribir(repo, "docs/a.md", f"linea uno\ncontacto: {EMAIL_REAL}\n")
    assert main(sin_permitidos(repo)) == 1
    salida = capsys.readouterr().out
    assert "docs/a.md:2: [email]" in salida
    assert EMAIL_REAL not in salida


@requiere_git
def test_archivo_ignorado_no_se_analiza(repo: Path) -> None:
    escribir(repo, "salidas/2026-12-01/x.json", f'{{"email": "{EMAIL_REAL}"}}')
    assert main(sin_permitidos(repo)) == 0


@requiere_git
def test_archivo_nuevo_sin_agregar_se_analiza(repo: Path) -> None:
    escribir(repo, "nuevo.md", EMAIL_REAL)
    assert main(sin_permitidos(repo)) == 1


@requiere_git
def test_env_forzado_con_git_add_se_detecta_aunque_este_ignorado(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    escribir(repo, ".env", "X=1\n")
    git(repo, "add", "-f", ".env")
    assert main(sin_permitidos(repo)) == 1
    assert ".env:0: [archivo-prohibido]" in capsys.readouterr().out


@requiere_git
def test_binarios_se_ignoran(repo: Path) -> None:
    (repo / "imagen.bin").write_bytes(b"\x00\x01" + EMAIL_REAL.encode())
    assert main(sin_permitidos(repo)) == 0


@requiere_git
def test_lista_de_permitidos_exime_archivo_y_regla(repo: Path) -> None:
    escribir(repo, "AVISOS.md", f"autor: {EMAIL_REAL}\n")
    permitidos = repo / "permitidos.json"
    permitidos.write_text(
        json.dumps(
            {"permitidos": [{"ruta": "AVISOS.md", "regla": "email", "motivo": "atribución"}]}
        ),
        encoding="utf-8",
    )
    assert main(["--raiz", str(repo), "--permitidos", str(permitidos)]) == 0


def test_enumeracion_de_respaldo_sin_git(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    raiz = tmp_path / "zip"
    raiz.mkdir()
    (raiz / ".gitignore").write_text("salidas/\nnode_modules/\n", encoding="utf-8")
    escribir(raiz, "a.md", "hola")
    escribir(raiz, "salidas/x.json", "{}")
    escribir(raiz, "node_modules/p/i.js", "x")
    monkeypatch.setattr("guardia_datos.archivos._git", lambda *_a: None)
    resultado = enumerar(raiz)
    assert ".gitignore" in resultado.rutas
    assert "a.md" in resultado.rutas
    assert "salidas/x.json" not in resultado.rutas
    assert resultado.avisos


# --- configuración inválida (código 2) --------------------------------------------------------


def test_permitido_sin_motivo_devuelve_2(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    escribir(repo, "AVISOS.md", "texto")
    permitidos = repo / "permitidos.json"
    permitidos.write_text(
        json.dumps({"permitidos": [{"ruta": "AVISOS.md", "regla": "email", "motivo": " "}]}),
        encoding="utf-8",
    )
    assert main(["--raiz", str(repo), "--permitidos", str(permitidos)]) == 2
    assert "motivo" in capsys.readouterr().err


def test_permitido_con_ruta_inexistente_devuelve_2(repo: Path) -> None:
    permitidos = repo / "permitidos.json"
    permitidos.write_text(
        json.dumps({"permitidos": [{"ruta": "no-existe.md", "regla": "email", "motivo": "x"}]}),
        encoding="utf-8",
    )
    assert main(["--raiz", str(repo), "--permitidos", str(permitidos)]) == 2


def test_permitido_con_regla_desconocida_o_json_roto(repo: Path) -> None:
    escribir(repo, "AVISOS.md", "texto")
    permitidos = repo / "permitidos.json"
    permitidos.write_text(
        json.dumps({"permitidos": [{"ruta": "AVISOS.md", "regla": "inventada", "motivo": "x"}]}),
        encoding="utf-8",
    )
    with pytest.raises(ConfiguracionInvalida):
        cargar(permitidos, repo)
    permitidos.write_text("{no es json", encoding="utf-8")
    with pytest.raises(ConfiguracionInvalida):
        cargar(permitidos, repo)
