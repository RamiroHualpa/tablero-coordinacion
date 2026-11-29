"""Verificación de Python: ruff, mypy y pytest en cada proyecto Python del repositorio.

Se ejecuta desde la raíz del repositorio (dentro de `C:\\Python Scripts` en la PC del autor):

    python herramientas/verificar.py

Es lo mismo que corre la CI, para que local y remoto no diverjan.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PROYECTOS = ("skill", "herramientas", "contrato/python")

COMANDOS: tuple[tuple[str, ...], ...] = (
    ("ruff", "check", "."),
    ("ruff", "format", "--check", "."),
    ("mypy",),
    ("pytest", "-q"),
)


def ejecutar(proyecto: Path, comando: tuple[str, ...]) -> bool:
    herramienta, *argumentos = comando
    completo = [sys.executable, "-m", herramienta, *argumentos]
    print(f"$ ({proyecto.relative_to(RAIZ).as_posix()}) {' '.join(comando)}", flush=True)
    return subprocess.run(completo, cwd=proyecto, check=False).returncode == 0


def main() -> int:
    fallidos: list[str] = []
    for nombre in PROYECTOS:
        proyecto = RAIZ / nombre
        if not (proyecto / "pyproject.toml").is_file():
            print(f"(se omite {nombre}: todavía no existe)")
            continue
        for comando in COMANDOS:
            if not ejecutar(proyecto, comando):
                fallidos.append(f"{nombre}: {' '.join(comando)}")
    if fallidos:
        print("\nFallaron:", *fallidos, sep="\n  - ")
        return 1
    print("\nVerificación de Python: todo en verde.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
