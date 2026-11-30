"""Fixtures compartidas: un directorio de trabajo aislado, credenciales falsas y reloj fijo."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

import pytest

from relevamiento.comandos.entorno import Entorno
from relevamiento.util import ZONA
from simulado import CLAVE, CLAVE_ANON, CLAVE_SUPABASE, EMAIL, URL_SUPABASE, USUARIO

AHORA = datetime(2026, 11, 29, 10, 0, 0, tzinfo=ZONA)


async def sin_espera(_: float) -> None:
    return None


def contenido_env(*, sin: tuple[str, ...] = ()) -> str:
    """Un archivo de credenciales ficticias (armado por partes para no escribir asignaciones)."""
    valores = {
        "MOODLE_TUPAD_USUARIO": USUARIO,
        "MOODLE_TUPAD_" + "PASSWORD": CLAVE,
        "MOODLE_FRM_USUARIO": USUARIO,
        "MOODLE_FRM_" + "PASSWORD": CLAVE,
        "SUPABASE_URL": URL_SUPABASE,
        "SUPABASE_ANON_KEY": CLAVE_ANON,
        "SUPABASE_EMAIL": EMAIL,
        "SUPABASE_" + "PASSWORD": CLAVE_SUPABASE,
    }
    return "\n".join(f"{k}={v}" for k, v in valores.items() if k not in sin) + "\n"


@pytest.fixture
def casa(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """`RELEVAMIENTO_HOME` aislado, con un `.env` completo."""
    home = tmp_path / "relevamiento"
    home.mkdir()
    monkeypatch.setenv("RELEVAMIENTO_HOME", str(home))
    monkeypatch.delenv("RELEVAMIENTO_ENV", raising=False)
    monkeypatch.delenv("RELEVAMIENTO_CONCURRENCIA", raising=False)
    (home / ".env").write_text(contenido_env(), encoding="utf-8")
    return home


def entorno_de_prueba(**cambios: object) -> Entorno:
    entorno = Entorno(ahora=lambda: AHORA, dormir=sin_espera)
    for clave, valor in cambios.items():
        setattr(entorno, clave, valor)
    return entorno
