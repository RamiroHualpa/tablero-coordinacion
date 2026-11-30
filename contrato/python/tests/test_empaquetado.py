"""La rueda lleva una copia del esquema: `validar` anda sin la carpeta `contrato/` del repo."""

from __future__ import annotations

import subprocess
import sys
import zipfile
from pathlib import Path

from documentos import CARPETA_ESQUEMA, RAIZ_CONTRATO

PROYECTO = RAIZ_CONTRATO / "python"

PROGRAMA = """
import json, sys
sys.path.insert(0, sys.argv[1])
import contrato_tablero
from contrato_tablero import esquema, validar_texto
assert contrato_tablero.__file__.startswith(sys.argv[1]), contrato_tablero.__file__
carpeta, origen = esquema.carpeta_de_esquemas()
assert origen == "paquete", origen
assert str(carpeta).startswith(sys.argv[1]), carpeta
resultado = validar_texto(open(sys.argv[2], encoding="utf-8").read())
print(json.dumps({"valido": resultado.valido, "origen": origen}))
"""


def test_la_rueda_incluye_el_esquema_y_valida_sin_el_repositorio(tmp_path: Path) -> None:
    destino = tmp_path / "rueda"
    construccion = subprocess.run(
        [
            sys.executable,
            "-m",
            "pip",
            "wheel",
            "--no-deps",
            "--no-build-isolation",
            "-q",
            "-w",
            str(destino),
            str(PROYECTO),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert construccion.returncode == 0, construccion.stderr
    (rueda,) = destino.glob("contrato_tablero-*.whl")
    instalacion = tmp_path / "instalacion"
    with zipfile.ZipFile(rueda) as archivo:
        archivo.extractall(instalacion)

    copiado = instalacion / "contrato_tablero" / "_esquemas" / "seguimiento.snapshot.v1.schema.json"
    assert copiado.read_bytes() == (CARPETA_ESQUEMA / copiado.name).read_bytes()

    ejecucion = subprocess.run(
        [
            sys.executable,
            "-c",
            PROGRAMA,
            str(instalacion),
            str(RAIZ_CONTRATO / "ejemplos" / "validos" / "completo.json"),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert ejecucion.returncode == 0, ejecucion.stderr
    assert '"valido": true' in ejecucion.stdout
