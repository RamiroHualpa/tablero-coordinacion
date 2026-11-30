"""El ejemplo mínimo del README es el archivo `ejemplos/validos/minimo.json` y es válido."""

from __future__ import annotations

import json
import re

from contrato_tablero import validar_texto
from documentos import CARPETA_EJEMPLOS, RAIZ_CONTRATO


def test_el_ejemplo_minimo_del_readme_es_valido_y_es_el_archivo_de_ejemplos() -> None:
    readme = (RAIZ_CONTRATO / "README.md").read_text(encoding="utf-8")
    bloque = re.search(
        r"<!-- ejemplo-minimo:inicio -->\s*```json\n(.*?)```\s*<!-- ejemplo-minimo:fin -->",
        readme,
        re.DOTALL,
    )
    assert bloque is not None
    resultado = validar_texto(bloque.group(1))
    assert resultado.valido, resultado.errores
    archivo = json.loads((CARPETA_EJEMPLOS / "validos" / "minimo.json").read_text(encoding="utf-8"))
    assert json.loads(bloque.group(1)) == archivo
