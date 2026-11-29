import sys
from pathlib import Path

if __package__ in (None, ""):
    # Permite `python herramientas/guardia_datos` sin instalar el paquete (hook pre-commit).
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from guardia_datos.cli import principal  # noqa: E402

if __name__ == "__main__":
    sys.exit(principal())
