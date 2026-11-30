"""Conjuntos generados una sola vez por sesión de pruebas."""

from __future__ import annotations

import pytest
from ayuda_generador import SEMILLA, Conjunto

from generador_sintetico.configuracion import CHICO, VOLUMEN
from generador_sintetico.snapshots import construir


@pytest.fixture(scope="session")
def chico() -> Conjunto:
    """El conjunto `chico` por defecto: un corte de todas las comisiones y una serie de 4."""
    return Conjunto(construir(CHICO, SEMILLA, 1))


@pytest.fixture(scope="session")
def volumen() -> Conjunto:
    """El perfil `volumen` con 4 cortes semanales (también sirve para las series)."""
    return Conjunto(construir(VOLUMEN, SEMILLA, 4))
