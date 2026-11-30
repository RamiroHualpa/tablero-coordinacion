"""Mapeo al contrato: un caso por escenario de la spec `mapeo-al-contrato`."""

from __future__ import annotations

import asyncio
import json
import unicodedata
from datetime import datetime
from typing import Any

import pytest

from conftest import AHORA, sin_espera
from relevamiento.avisos import Aviso
from relevamiento.catalogo import DictadoCatalogo
from relevamiento.lectura import ResultadoDictado, relevar_dictado
from relevamiento.mapeo import (
    ContextoDictado,
    DatosComision,
    ErrorPermisos,
    _Contadores,
    armar_snapshot,
    construir_actividades,
    resultado_de_actividad,
    resultado_de_tarea,
)
from relevamiento.moodle.calificador import Calificador, NotaItem
from relevamiento.moodle.cliente import MoodleClient
from relevamiento.moodle.entregas import Calificacion, Entrega
from relevamiento.moodle.estructura import ModuloCurso
from relevamiento.moodle.padron import AlumnoPadron, EleccionDeTutor, Padron
from relevamiento.util import a_iso
from relevamiento.validacion import validar_documento
from simulado import CLAVE, USUARIO, ServidorMoodle, dictado_chico, servidor_curso_chico


def relevar(
    modo: str = "materia",
    dictado: DictadoCatalogo | None = None,
    servidor: ServidorMoodle | None = None,
    solo: set[int] | None = None,
) -> ResultadoDictado:
    servidor = servidor or servidor_curso_chico()

    async def caso() -> ResultadoDictado:
        async with MoodleClient(
            "tupad",
            "https://tup.sied.utn.edu.ar",
            USUARIO,
            CLAVE,
            transporte=servidor.transporte(),
            dormir=sin_espera,
        ) as cliente:
            return await relevar_dictado(
                cliente,
                "https://tup.sied.utn.edu.ar",
                dictado or dictado_chico(),
                modo=modo,
                ahora=lambda: AHORA,
                solo_grupos=solo,
            )

    return asyncio.run(caso())


@pytest.fixture(scope="module")
def corrida() -> ResultadoDictado:
    return relevar()


def snapshot(corrida: ResultadoDictado, grupo: int) -> dict[str, Any]:
    return next(c for c in corrida.comisiones if c.group_id == grupo).snapshot.documento


def alumno(doc: dict[str, Any], uid: int) -> dict[str, Any]:
    return next(a for a in doc["comisiones"][0]["alumnos"] if a["moodle_user_id"] == uid)


def resultado(doc: dict[str, Any], uid: int, cmid: int) -> dict[str, Any]:
    return next(r for r in alumno(doc, uid)["resultados"] if r["cmid"] == cmid)


# -- un snapshot por comisión --------------------------------------------------------------------


def test_un_snapshot_por_comision_con_la_misma_fecha_de_corte(corrida: ResultadoDictado) -> None:
    assert [c.group_id for c in corrida.comisiones] == [7001, 7002, 7003]
    cortes = {c.snapshot.documento["fecha_corte"] for c in corrida.comisiones}
    assert cortes == {"2026-11-29T10:00:00-03:00"}
    assert all(len(c.snapshot.documento["comisiones"]) == 1 for c in corrida.comisiones)


def test_encabezado_de_generacion(corrida: ResultadoDictado) -> None:
    doc = snapshot(corrida, 7001)
    assert doc["generado"]["modo"] == "materia"
    assert doc["generado"]["herramienta"].startswith("relevamiento-seguimiento ")
    assert doc["generado"]["en"] == "2026-11-29T10:00:00-03:00"
    assert doc["contrato"] == "seguimiento.snapshot" and doc["version"] == "1.0.0"


def test_modo_segun_el_comando() -> None:
    assert snapshot(relevar("coordinacion"), 7001)["generado"]["modo"] == "coordinacion"
    assert snapshot(relevar("tutor", solo={7001}), 7001)["generado"]["modo"] == "tutor"


def test_campus_y_dictado_salen_de_la_configuracion_y_del_catalogo(
    corrida: ResultadoDictado,
) -> None:
    doc = snapshot(corrida, 7001)
    assert doc["campus"] == {"alias": "tupad", "url": "https://tup.sied.utn.edu.ar"}
    assert doc["dictado"] == {
        "moodle_course_id": 9001,
        "nombre_curso": "Curso Sintético de Prueba",
        "materia_codigo": "PROGX",
        "periodo": "2026-2C",
        "carrera_codigo": "TUPX",
    }


def test_los_tres_snapshots_validan_contra_el_contrato(corrida: ResultadoDictado) -> None:
    for comision in corrida.comisiones:
        assert validar_documento(comision.snapshot.documento) == []


def test_hash_estable_entre_dos_armados_y_declarado() -> None:
    uno, otro = relevar(), relevar()
    for a, b in zip(uno.comisiones, otro.comisiones, strict=True):
        assert a.snapshot.documento == b.snapshot.documento
        assert a.snapshot.documento["generado"]["hash"] == b.snapshot.documento["generado"]["hash"]


def test_el_hash_ignora_el_bloque_generado(corrida: ResultadoDictado) -> None:
    from contrato_tablero import calcular_hash

    doc = json.loads(json.dumps(snapshot(corrida, 7001)))
    doc["generado"]["en"] = "2026-11-30T09:00:00-03:00"
    assert calcular_hash(doc) == doc["generado"]["hash"]


# -- actividades ---------------------------------------------------------------------------------


def test_actividades_del_curso_en_orden_de_aparicion(corrida: ResultadoDictado) -> None:
    doc = snapshot(corrida, 7001)
    assert [a["cmid"] for a in doc["actividades"]] == [1101, 1102, 1103, 1201, 1202, 1203]
    por_cmid = {a["cmid"]: a for a in doc["actividades"]}
    assert por_cmid[1101]["modulo"] == "assign" and por_cmid[1102]["modulo"] == "forum"
    assert por_cmid[1102]["titulo"] == "Foro calificado"  # sin etiquetas HTML
    assert por_cmid[1101]["seccion"] == "Unidad 1"
    assert 1104 not in por_cmid  # hvp sin columna de nota
    assert 1105 not in por_cmid  # label


def test_actividad_oculta_y_totales_del_curso(corrida: ResultadoDictado) -> None:
    doc = snapshot(corrida, 7001)
    por_cmid = {a["cmid"]: a for a in doc["actividades"]}
    assert por_cmid[1201]["visible"] is False and por_cmid[1101]["visible"] is True
    assert len(doc["actividades"]) == 6  # el total del curso no es una actividad


def test_fechas_de_vencimiento(corrida: ResultadoDictado) -> None:
    por_cmid = {a["cmid"]: a for a in snapshot(corrida, 7001)["actividades"]}
    assert por_cmid[1101]["vence"] == a_iso(1790000000)
    assert por_cmid[1101]["vence"].endswith("-03:00")
    assert por_cmid[1103]["vence"] == a_iso(1790000000)  # timeclose del cuestionario
    assert por_cmid[1201]["vence"] is None  # duedate 0: sin fecha, no «1970»


def test_tipo_de_nota_numerica_y_escala_por_texto(corrida: ResultadoDictado) -> None:
    por_cmid = {a["cmid"]: a for a in snapshot(corrida, 7001)["actividades"]}
    assert (por_cmid[1101]["nota_max"], por_cmid[1101]["escala"]) == (100, None)
    assert por_cmid[1102]["nota_max"] == 10  # grademax del calificador, columna 0
    assert por_cmid[1201]["nota_max"] == 2
    assert por_cmid[1201]["escala"] == {
        "nombre": "escala-5",
        "valores": ["Aprobado", "Desaprobado"],
    }


def test_actividad_nueva_sin_catalogar_da_no_aplica_y_aviso(corrida: ResultadoDictado) -> None:
    doc = snapshot(corrida, 7001)
    for a in doc["comisiones"][0]["alumnos"]:
        fila = next(r for r in a["resultados"] if r["cmid"] == 1203)
        assert (fila["entrega"], fila["correccion"], fila["nota"]) == (
            "no_aplica",
            "no_aplica",
            None,
        )
    avisos = [a for a in corrida.avisos if a.codigo == "actividad_sin_catalogar"]
    assert [a.cmid for a in avisos] == [1203]
    assert "sin catalogar: sin resultados hasta que coordinación la incluya" in avisos[0].mensaje


def test_actividad_catalogada_que_ya_no_existe_se_avisa(corrida: ResultadoDictado) -> None:
    assert [a.cmid for a in corrida.avisos if a.codigo == "actividad_catalogada_inexistente"] == [
        1999
    ]


def test_catalogo_sin_actividades_incluidas() -> None:
    dictado = dictado_chico(incluir_todo=False)
    dictado.actividades.pop(1999)
    corrida = relevar(dictado=dictado)
    doc = snapshot(corrida, 7001)
    assert all(
        r["entrega"] == "no_aplica" and r["correccion"] == "no_aplica"
        for a in doc["comisiones"][0]["alumnos"]
        for r in a["resultados"]
    )
    assert any(a.codigo == "catalogo_sin_actividades" for a in corrida.avisos)
    assert validar_documento(doc) == []


def test_foro_con_dos_columnas_usa_la_cero_y_avisa(corrida: ResultadoDictado) -> None:
    doc = snapshot(corrida, 7001)
    assert resultado(doc, 9001, 1102)["nota"] == 7  # no la 3 de la columna 1
    avisos = [
        a
        for c in corrida.comisiones
        for a in c.snapshot.avisos
        if a.codigo == "columna_de_nota_doble"
    ]
    assert (1102, 7001) in [(a.cmid, a.group_id) for a in avisos]


# -- resultados ----------------------------------------------------------------------------------


def test_tarea_corregida_con_nota(corrida: ResultadoDictado) -> None:
    fila = resultado(snapshot(corrida, 7001), 9001, 1101)
    assert (fila["entrega"], fila["correccion"], fila["nota"], fila["nota_texto"]) == (
        "entregada",
        "corregida",
        80,
        "80,00",
    )
    assert fila["entregada_en"] == a_iso(1795000000)
    assert fila["calificada_en"] == a_iso(1795100000)


def test_abrio_pero_no_entrego_es_sin_entrega(corrida: ResultadoDictado) -> None:
    fila = resultado(snapshot(corrida, 7001), 9002, 1101)
    assert fila == {
        "cmid": 1101,
        "entrega": "sin_entrega",
        "entregada_en": None,
        "correccion": "no_aplica",
        "nota": None,
        "nota_texto": None,
        "calificada_en": None,
    }


def test_borrador(corrida: ResultadoDictado) -> None:
    fila = resultado(snapshot(corrida, 7001), 9004, 1101)
    assert fila["entrega"] == "borrador" and fila["correccion"] == "no_aplica"


def test_pendiente_con_registro_de_nota_en_menos_uno(corrida: ResultadoDictado) -> None:
    fila = resultado(snapshot(corrida, 7001), 9002, 1201)
    assert (fila["entrega"], fila["correccion"], fila["nota"], fila["calificada_en"]) == (
        "entregada",
        "pendiente",
        None,
        None,
    )


def test_estado_de_correccion_ausente_es_pendiente_con_aviso(corrida: ResultadoDictado) -> None:
    fila = resultado(snapshot(corrida, 7001), 9003, 1101)
    assert (fila["entrega"], fila["correccion"]) == ("entregada", "pendiente")
    codigos = [(a.codigo, a.cmid) for a in corrida.comisiones[0].snapshot.avisos]
    assert ("gradingstatus_ausente", 1101) in codigos


def test_corregida_pero_sin_calificacion_es_pendiente_y_se_cuenta(
    corrida: ResultadoDictado,
) -> None:
    fila = resultado(snapshot(corrida, 7001), 9002, 1202)
    assert (fila["entrega"], fila["correccion"], fila["nota"]) == ("entregada", "pendiente", None)
    assert corrida.comisiones[0].snapshot.resumen.calificadas_sin_nota == 1


def test_nota_sin_entrega(corrida: ResultadoDictado) -> None:
    fila = resultado(snapshot(corrida, 7001), 9003, 1202)
    assert (fila["entrega"], fila["correccion"], fila["nota"]) == ("sin_entrega", "corregida", 70)


def test_escala_invertida_se_informa_por_texto(corrida: ResultadoDictado) -> None:
    fila = resultado(snapshot(corrida, 7001), 9001, 1201)
    assert (fila["nota"], fila["nota_texto"]) == (1, "Aprobado")  # posición 1 = Aprobado
    desaprobado = resultado(snapshot(corrida, 7002), 9005, 1201)
    assert (desaprobado["nota"], desaprobado["nota_texto"]) == (2, "Desaprobado")


def test_cuestionario_con_nota_cero_es_corregido(corrida: ResultadoDictado) -> None:
    fila = resultado(snapshot(corrida, 7001), 9001, 1103)
    assert (fila["entrega"], fila["correccion"], fila["nota"], fila["nota_texto"]) == (
        "entregada",
        "corregida",
        0,
        "0,00",
    )
    assert fila["entregada_en"] is None


def test_actividad_sin_nota_es_sin_entrega_no_aplica(corrida: ResultadoDictado) -> None:
    fila = resultado(snapshot(corrida, 7001), 9002, 1103)
    assert (fila["entrega"], fila["correccion"], fila["nota"]) == ("sin_entrega", "no_aplica", None)


def test_nota_con_decimales_de_mas_se_redondea(corrida: ResultadoDictado) -> None:
    assert resultado(snapshot(corrida, 7002), 9005, 1103)["nota"] == 8.3333


def test_matriz_completa_para_cada_alumno(corrida: ResultadoDictado) -> None:
    doc = snapshot(corrida, 7001)
    cmids = [a["cmid"] for a in doc["actividades"]]
    for a in doc["comisiones"][0]["alumnos"]:
        assert [r["cmid"] for r in a["resultados"]] == sorted(cmids)


# -- personas y accesos --------------------------------------------------------------------------


def test_alumnos_sin_datos_personales_de_mas(corrida: ResultadoDictado) -> None:
    texto = json.dumps(snapshot(corrida, 7001), ensure_ascii=False)
    assert "example.edu" not in texto and "Ciudad Ficticia" not in texto
    assert set(alumno(snapshot(corrida, 7001), 9001)) == {
        "moodle_user_id",
        "apellido",
        "nombres",
        "activo_en_moodle",
        "acceso_materia",
        "ultimo_acceso_materia",
        "acceso_campus",
        "ultimo_acceso_campus",
        "resultados",
    }


def test_apellido_descompuesto_sale_en_nfc(corrida: ResultadoDictado) -> None:
    apellido = alumno(snapshot(corrida, 7001), 9004)["apellido"]
    assert apellido == "Peña Cuatro"
    assert unicodedata.is_normalized("NFC", apellido)


def test_estados_de_acceso(corrida: ResultadoDictado) -> None:
    doc = snapshot(corrida, 7001)
    con = alumno(doc, 9001)
    assert con["acceso_materia"] == "registrado"
    assert con["ultimo_acceso_materia"] == a_iso(1794900000)
    assert con["ultimo_acceso_campus"] == a_iso(1795050000)
    nunca = alumno(doc, 9004)
    assert (nunca["acceso_materia"], nunca["ultimo_acceso_materia"]) == ("nunca", None)
    sin_dato = alumno(doc, 9003)
    assert (sin_dato["acceso_materia"], sin_dato["ultimo_acceso_materia"]) == ("sin_dato", None)
    assert sin_dato["acceso_campus"] == "registrado"
    codigos = [a.codigo for a in corrida.comisiones[0].snapshot.avisos]
    assert "acceso_materia_sin_dato" in codigos


def test_suspendido_con_activo_en_moodle_falso(corrida: ResultadoDictado) -> None:
    assert alumno(snapshot(corrida, 7002), 9006)["activo_en_moodle"] is False


def test_docentes_con_rol_y_formato_de_nombre(corrida: ResultadoDictado) -> None:
    docentes = snapshot(corrida, 7001)["comisiones"][0]["docentes"]
    assert docentes == [
        {"moodle_user_id": 501, "nombre": "Docente Uno, Ana", "rol": "tutor"},
        {"moodle_user_id": 502, "nombre": "Catedra Dos, Luis", "rol": "profesor"},
    ]
    assert [d["rol"] for d in snapshot(corrida, 7002)["comisiones"][0]["docentes"]] == [
        "profesor",
        "tutor",
    ]


def test_comision_sin_docente_se_informa(corrida: ResultadoDictado) -> None:
    assert corrida.sin_docente == [7003]
    assert snapshot(corrida, 7003)["comisiones"][0]["docentes"] == []


def test_modo_tutor_marca_solo_al_propio_usuario() -> None:
    corrida = relevar("tutor", solo={7001})
    assert [c.group_id for c in corrida.comisiones] == [7001]
    docentes = snapshot(corrida, 7001)["comisiones"][0]["docentes"]
    assert {d["moodle_user_id"]: d["rol"] for d in docentes} == {501: "tutor", 502: "otro"}


# -- reglas puras --------------------------------------------------------------------------------


def item(crudo: float | None, texto: str = "", cmid: int = 1) -> NotaItem:
    return NotaItem(1, cmid, 0, crudo, texto, 100.0, None)


def test_resultado_de_tarea_pendiente_con_nota_sin_corregir() -> None:
    cont = _Contadores()
    entrega = Entrega("submitted", 1790000000, "notgraded")
    fila = resultado_de_tarea(1, None, entrega, Calificacion(None, None), item(55.0, "55,00"), cont)
    assert (fila["correccion"], fila["nota"]) == ("pendiente", None)


def test_resultado_de_tarea_released_es_corregida() -> None:
    cont = _Contadores()
    entrega = Entrega("submitted", 1790000000, "released")
    fila = resultado_de_tarea(1, None, entrega, None, item(90.0, "90,00"), cont)
    assert (fila["correccion"], fila["nota"]) == ("corregida", 90)


def test_resultado_de_tarea_reopened_cuenta_como_sin_entrega() -> None:
    fila = resultado_de_tarea(1, None, Entrega("reopened", None, None), None, None, _Contadores())
    assert fila["entrega"] == "sin_entrega"


def test_escala_con_texto_vacio_lleva_nota_y_aviso() -> None:
    cont = _Contadores()
    escala = {"nombre": "escala-5", "valores": ["Aprobado", "Desaprobado"]}
    entrega = Entrega("submitted", 1790000000, "graded")
    fila = resultado_de_tarea(7, escala, entrega, None, item(2.0, ""), cont)
    assert (fila["nota"], fila["nota_texto"]) == (2, None)
    assert dict(cont.escala_sin_texto) == {7: 1}


def test_resultado_de_actividad_nota_83_con_decimales() -> None:
    fila = resultado_de_actividad(3, item(83.333333, "83,33"), _Contadores())
    assert fila["nota"] == 83.3333


def modulo(
    cmid: int, modname: str, grade: object = None, assign_id: int | None = None
) -> ModuloCurso:
    return ModuloCurso(cmid, modname, f"Actividad {cmid}", None, True, None, assign_id, grade)


def contexto(**cambios: Any) -> ContextoDictado:
    base: dict[str, Any] = {
        "campus_alias": "tupad",
        "campus_url": "https://tup.sied.utn.edu.ar",
        "course_id": 1,
        "nombre_curso": "Curso",
        "materia_codigo": "PROGX",
        "periodo": "2026-2C",
        "carrera_codigo": None,
        "modo": "materia",
        "herramienta": "relevamiento-seguimiento 0",
        "fecha_corte": AHORA,
        "incluidas": frozenset({1, 2}),
        "catalogadas": frozenset({1, 2}),
    }
    base.update(cambios)
    return ContextoDictado(**base)


def test_tipo_de_nota_ilegible_da_nulos_y_aviso() -> None:
    resultado_ = construir_actividades(contexto(), [modulo(1, "assign", "")], [], {})
    actividad = resultado_.actividades[0]
    assert (actividad["nota_max"], actividad["escala"]) == (None, None)
    assert [a.codigo for a in resultado_.avisos if a.cmid == 1] == ["tipo_de_nota_ilegible"]


def test_escala_de_dos_valores_con_grademax_dos() -> None:
    calificador = Calificador(1, {10: {2: NotaItem(1, 2, 0, 1.0, "Aprobado", 2.0, None)}}, {2: 2.0})
    resultado_ = construir_actividades(contexto(), [modulo(2, "assign", -5, 22)], [calificador], {})
    actividad = resultado_.actividades[0]
    assert actividad["nota_max"] == 2
    assert actividad["escala"] == {"nombre": "escala-5", "valores": ["Aprobado", "Valor 2"]}
    assert [a.codigo for a in resultado_.avisos if a.cmid == 2] == ["escala_incompleta"]


def test_posicion_no_observada_se_completa_con_el_cache() -> None:
    calificador = Calificador(1, {}, {2: 3.0})
    cache = {"5": {"3": "Destacado", "1": "Aprobado"}}
    resultado_ = construir_actividades(
        contexto(), [modulo(2, "assign", -5, 22)], [calificador], cache
    )
    assert resultado_.actividades[0]["escala"]["valores"] == ["Aprobado", "Valor 2", "Destacado"]


def padron_con_acceso(acceso: int | None) -> Padron:
    return Padron(1, [AlumnoPadron(10, "A", "B", True, acceso, None)], [])


def datos_vacios(padron: Padron) -> DatosComision:
    return DatosComision(
        1, "A26 C1-01", padron, EleccionDeTutor(None, {}, []), Calificador(1), {}, {}
    )


def test_comision_sin_lastcourseaccess_para_nadie_no_se_emite() -> None:
    actividades = construir_actividades(contexto(), [modulo(1, "quiz")], [], {})
    with pytest.raises(ErrorPermisos):
        armar_snapshot(contexto(), actividades, datos_vacios(padron_con_acceso(None)), AHORA)
    armado = armar_snapshot(contexto(), actividades, datos_vacios(padron_con_acceso(0)), AHORA)
    assert armado.documento["comisiones"][0]["alumnos"][0]["acceso_materia"] == "nunca"


def test_fechas_con_zona_de_buenos_aires() -> None:
    assert a_iso(1788000000) == (
        datetime.fromtimestamp(1788000000, tz=AHORA.tzinfo).isoformat(timespec="seconds")
    )
    assert a_iso(1788000000).endswith("-03:00")  # type: ignore[union-attr]
    assert a_iso(0) is None and a_iso(-5) is None and a_iso(None) is None


def test_aviso_como_dict() -> None:
    assert Aviso("x", "y", cmid=3).como_dict() == {"codigo": "x", "mensaje": "y", "cmid": 3}
