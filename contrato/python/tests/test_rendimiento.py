"""Desempeño de la validación (spec validadores-y-casos).

Se mide el mejor de tres intentos y después de un intento de calentamiento: el primer `validar`
compila el esquema y no representa el costo de validar un snapshot.
"""

from __future__ import annotations

import time

from contrato_tablero import validar
from documentos import documento_base, volumen


def _mejor_tiempo(documento: dict[str, object], intentos: int = 3) -> float:
    mejores: list[float] = []
    for _ in range(intentos):
        inicio = time.perf_counter()
        validar(documento)
        mejores.append(time.perf_counter() - inicio)
    return min(mejores)


def test_una_comision_de_30_alumnos_y_30_actividades_en_menos_de_200_ms() -> None:
    validar(documento_base())
    documento = volumen(30, 30)
    assert validar(documento).valido
    tiempo = _mejor_tiempo(documento)
    print(f"\n30 x 30: {tiempo * 1000:.0f} ms")
    assert tiempo < 0.2


def test_1500_alumnos_y_100_actividades_en_menos_de_5_s() -> None:
    validar(documento_base())
    documento = volumen(1500, 100)
    resultado = validar(documento)
    # Con 150 000 resultados el JSON canónico supera 5 MiB: se rechaza sin recorrerlo entero.
    assert resultado.codigos == {"SNAPSHOT_DEMASIADO_GRANDE"}
    tiempo = _mejor_tiempo(documento, intentos=1)
    print(f"\n1500 x 100: {tiempo * 1000:.0f} ms")
    assert tiempo < 5


def test_un_documento_valido_cerca_del_tope_de_tamano_se_valida_en_pocos_segundos() -> None:
    documento = volumen(250, 100)  # 25 000 resultados: unos 4,4 MiB canónicos
    resultado = validar(documento)
    assert resultado.valido, resultado.errores[:3]
    tiempo = _mejor_tiempo(documento, intentos=1)
    print(f"\n250 x 100 (cerca del tope): {tiempo * 1000:.0f} ms")
    assert tiempo < 10
