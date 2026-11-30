"""Series semanales encadenadas y perfil `volumen`."""

from __future__ import annotations

import dataclasses
from datetime import timedelta

from ayuda_generador import SEMILLA, Conjunto, Documento, cumple_perfil, instante

from generador_sintetico.configuracion import CHICO, Configuracion, Dictado
from generador_sintetico.snapshots import construir

ENTREGAS_QUE_NO_VUELVEN_ATRAS = ("entregada",)


def _pequena() -> Configuracion:
    return dataclasses.replace(
        CHICO,
        campus=CHICO.campus[:1],
        dictados=tuple(Dictado(0, m, 2) for m in range(4)),
        serie_comision=None,
    )


def _por_comision(conjunto: Conjunto, carpeta: str = "cortes") -> dict[str, list[Documento]]:
    """Snapshots de cada comisión ordenados por fecha de corte."""
    agrupados: dict[str, list[tuple[str, Documento]]] = {}
    for ruta, doc in conjunto.snapshots.items():
        partes = ruta.split("/")
        if partes[0] == carpeta:
            agrupados.setdefault(partes[2].removesuffix(".json"), []).append((partes[1], doc))
    return {c: [d for _, d in sorted(v, key=lambda x: x[0])] for c, v in agrupados.items()}


def _comprobar_evolucion(cortes: list[Documento]) -> tuple[int, int]:
    """Verifica que cada corte parte del anterior; devuelve (pendiente->corregida, altas)."""
    pasaron_a_corregida = 0
    for anterior, siguiente in zip(cortes, cortes[1:], strict=False):
        assert instante(siguiente["fecha_corte"]) - instante(anterior["fecha_corte"]) == timedelta(
            days=7
        )
        assert siguiente["actividades"] == anterior["actividades"]
        antes = {a["moodle_user_id"]: a for a in anterior["comisiones"][0]["alumnos"]}
        despues = {a["moodle_user_id"]: a for a in siguiente["comisiones"][0]["alumnos"]}
        assert antes.keys() == despues.keys()
        for identificador, alumno in antes.items():
            nuevo = despues[identificador]
            for campo in ("ultimo_acceso_materia", "ultimo_acceso_campus"):
                if alumno[campo] is not None:
                    assert nuevo[campo] is not None
                    assert instante(nuevo[campo]) >= instante(alumno[campo])
            for r_antes, r_despues in zip(alumno["resultados"], nuevo["resultados"], strict=True):
                assert r_antes["cmid"] == r_despues["cmid"]
                if r_antes["entrega"] == "entregada":
                    # Una entrega hecha no desaparece ni cambia de fecha.
                    assert r_despues["entrega"] == "entregada"
                    assert r_despues["entregada_en"] == r_antes["entregada_en"]
                if r_antes["correccion"] == "corregida":
                    assert r_despues == r_antes
                if r_antes["correccion"] == "pendiente" and r_despues["correccion"] == "corregida":
                    pasaron_a_corregida += 1
    return pasaron_a_corregida, len(cortes)


def test_ninguna_entrega_desaparece_entre_cortes(volumen: Conjunto) -> None:
    corregidas = 0
    for cortes in _por_comision(volumen).values():
        assert len(cortes) == 4
        pasaron, _ = _comprobar_evolucion(cortes)
        corregidas += pasaron
    assert corregidas > 0, "alguna nota debe pasar de pendiente a corregida"


def test_ninguna_entrega_anterior_al_primer_corte_vuelve_a_sin_entrega(volumen: Conjunto) -> None:
    for cortes in _por_comision(volumen).values():
        primero = cortes[0]
        corte_1 = instante(primero["fecha_corte"])
        entregadas = {
            (a["moodle_user_id"], r["cmid"])
            for a in primero["comisiones"][0]["alumnos"]
            for r in a["resultados"]
            if r["entregada_en"] is not None and instante(r["entregada_en"]) < corte_1
        }
        assert entregadas
        for posterior in cortes[1:]:
            for alumno in posterior["comisiones"][0]["alumnos"]:
                for r in alumno["resultados"]:
                    if (alumno["moodle_user_id"], r["cmid"]) in entregadas:
                        assert r["entrega"] == "entregada"


def test_la_serie_del_conjunto_chico_es_coherente(chico: Conjunto) -> None:
    series = _por_comision(chico, "serie")
    assert list(series) == ["sede-a-prog1-c1"]
    cortes = series["sede-a-prog1-c1"]
    assert len(cortes) == 4
    _comprobar_evolucion(cortes)
    # El último corte de la serie es el corte del conjunto.
    ruta_final = f"cortes/{chico.fechas[-1]}/sede-a-prog1-c1.json"
    assert chico.snapshots[ruta_final] == cortes[-1]


def test_un_alumno_puede_pasar_de_al_dia_a_en_riesgo(volumen: Conjunto) -> None:
    primero, ultimo = volumen.fechas[0], volumen.fechas[-1]
    iniciales = {
        (d["campus"]["alias"], a["moodle_user_id"]): (d, a)
        for d, a in volumen.alumnos_del_corte(primero)
    }
    transiciones = 0
    for doc, alumno in volumen.alumnos_del_corte(ultimo):
        clave = (doc["campus"]["alias"], alumno["moodle_user_id"])
        if volumen.perfil_de[clave] != "en_riesgo":
            continue
        doc_antes, alumno_antes = iniciales[clave]
        if cumple_perfil(volumen, "al_dia", doc_antes, alumno_antes) and cumple_perfil(
            volumen, "en_riesgo", doc, alumno
        ):
            transiciones += 1
    assert transiciones > 0


def test_reproducibilidad_de_la_serie_de_cuatro_cortes() -> None:
    cfg = _pequena()
    primera = construir(cfg, SEMILLA, 4)
    segunda = construir(cfg, SEMILLA, 4)
    assert primera == segunda
    fechas = {ruta.split("/")[1] for ruta in primera if ruta.startswith("cortes/")}
    assert len(fechas) == 4


def test_cada_corte_parte_de_la_misma_cohorte_aunque_cambie_la_cantidad() -> None:
    """Pedir más cortes agrega los anteriores; el corte final no cambia."""
    cfg = _pequena()
    uno = construir(cfg, SEMILLA, 1)
    cuatro = construir(cfg, SEMILLA, 4)
    finales = {r: t for r, t in uno.items() if r.startswith("cortes/")}
    assert finales
    for ruta, texto in finales.items():
        assert cuatro[ruta] == texto


def test_perfil_volumen_tiene_las_cantidades_pedidas(volumen: Conjunto) -> None:
    assert len(volumen.catalogo["comisiones"]) == 20
    assert len(volumen.fechas) == 4
    for _, doc in volumen.ultimo_corte():
        assert len(doc["comisiones"][0]["alumnos"]) == 25
        assert len(doc["actividades"]) == 30
    assert volumen.manifiesto["perfil"] == "volumen"
    assert volumen.manifiesto["totales"]["snapshots"] == 80
