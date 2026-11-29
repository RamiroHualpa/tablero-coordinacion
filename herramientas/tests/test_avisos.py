"""El aviso de código portado de tup-campus-navigator no puede perderse."""

from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]


def test_third_party_notices_conserva_el_aviso_de_tup_campus_navigator() -> None:
    texto = (RAIZ / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
    assert "## Código portado" in texto
    assert "tup-campus-navigator" in texto
    assert "Juan Ignacio Sarmiento" in texto
    assert "MIT" in texto
    assert "## Dependencias directas" in texto


def test_licencia_mit_con_el_titular() -> None:
    texto = (RAIZ / "LICENSE").read_text(encoding="utf-8")
    assert texto.startswith("MIT License")
    assert "Ramiro Hualpa" in texto
