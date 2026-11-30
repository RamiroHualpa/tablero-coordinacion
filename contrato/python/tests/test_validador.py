"""Escenarios de las specs esquema-del-snapshot, reglas-de-coherencia y versionado-del-contrato."""

from __future__ import annotations

import copy
import json
from typing import Any

import pytest

from contrato_tablero import ResultadoValidacion, calcular_hash, validar, validar_texto
from documentos import con_hash, documento_base, modificado, resultado

ALUMNO0 = "/comisiones/0/alumnos/0"
RESULTADO0 = f"{ALUMNO0}/resultados/0"


def _codigos(r: ResultadoValidacion) -> set[str]:
    return {e.codigo for e in r.errores}


def _rutas(r: ResultadoValidacion) -> set[str]:
    return {e.ruta for e in r.errores}


def _con(*cambios: tuple[str, Any]) -> ResultadoValidacion:
    return validar(modificado(documento_base(), *cambios))


def _sin(documento: dict[str, Any], *claves: str) -> dict[str, Any]:
    copia = copy.deepcopy(documento)
    destino: Any = copia
    for clave in claves[:-1]:
        destino = destino[int(clave)] if isinstance(destino, list) else destino[clave]
    del destino[claves[-1]]
    return con_hash(copia)


def test_el_documento_base_es_valido() -> None:
    r = validar(documento_base())
    assert r.valido
    assert r.errores == []


# --- esquema del snapshot ---


def test_documento_minimo_con_una_comision_sin_alumnos() -> None:
    documento = documento_base()
    documento["actividades"] = documento["actividades"][:1]
    documento["comisiones"][0]["alumnos"] = []
    assert validar(con_hash(documento)).valido


def test_otro_contrato() -> None:
    r = _con(("/contrato", "otro.contrato"))
    assert _codigos(r) == {"ESQUEMA"}
    assert "/contrato" in _rutas(r)


def test_modo_desconocido() -> None:
    assert "/generado/modo" in _rutas(_con(("/generado/modo", "administrador")))


def test_hash_de_63_caracteres() -> None:
    r = validar(
        {**documento_base(), "generado": {**documento_base()["generado"], "hash": "a" * 63}}
    )
    assert "/generado/hash" in _rutas(r)
    assert _codigos(r) == {"ESQUEMA"}


def test_hash_con_mayusculas_se_rechaza() -> None:
    documento = documento_base()
    documento["generado"]["hash"] = documento["generado"]["hash"].upper()
    assert "/generado/hash" in _rutas(validar(documento))


def test_fecha_sin_zona_y_desplazamiento_valido() -> None:
    assert "/fecha_corte" in _rutas(_con(("/fecha_corte", "2026-11-20T10:00:00")))
    assert validar(documento_base()).valido  # -03:00


@pytest.mark.parametrize(
    "fecha",
    ["2026-11-20T10:00:00Z", "2026-11-20T10:00:00.123456+05:30", "2026-11-20T10:00:00.1-03:00"],
)
def test_formas_de_fecha_aceptadas(fecha: str) -> None:
    assert validar(modificado(documento_base(), ("/actividades/0/vence", fecha))).valido


@pytest.mark.parametrize(
    "fecha",
    [
        "2026-11-20 10:00:00-03:00",
        "2026-11-20T10:00-03:00",
        "2026-11-20T10:00:00.1234567-03:00",
        "2026-11-20T10:00:00-0300",
        "2026-11-20T10:00:00-03:00\n",  # `$` de Python aceptaría el salto de línea final
        "٢٠٢٦-11-20T10:00:00-03:00",  # dígitos arábigos: `\d` de Python los aceptaría
    ],
)
def test_formas_de_fecha_rechazadas(fecha: str) -> None:
    r = _con(("/fecha_corte", fecha))
    assert _codigos(r) == {"ESQUEMA"}
    assert "/fecha_corte" in _rutas(r)


def test_alias_invalido_y_con_salto_de_linea() -> None:
    assert "/campus/alias" in _rutas(_con(("/campus/alias", "TUPaD Central")))
    assert "/campus/alias" in _rutas(_con(("/campus/alias", "sede-a\n")))


def test_url_con_esquema_no_http() -> None:
    assert "/campus/url" in _rutas(_con(("/campus/url", "ftp://campus-a.example.edu")))


def test_carrera_codigo_es_opcional_y_se_valida() -> None:
    assert validar(documento_base()).valido
    assert validar(modificado(documento_base(), ("/dictado/carrera_codigo", "TUP"))).valido
    assert "/dictado/carrera_codigo" in _rutas(_con(("/dictado/carrera_codigo", "tup")))


def test_actividad_sin_vencimiento_y_modulo_fuera_de_enumeracion() -> None:
    assert validar(documento_base()).valido  # la segunda actividad tiene vence nulo
    assert "/actividades/0/modulo" in _rutas(_con(("/actividades/0/modulo", "scorm")))


def test_limites_de_listas() -> None:
    assert "/comisiones" in _rutas(_con(("/comisiones", [])))
    documento = documento_base()
    documento["comisiones"][0]["alumnos"] = []
    assert validar(con_hash(documento)).valido


def test_acceso_omitido_y_propiedad_omitida() -> None:
    r = validar(_sin(documento_base(), "comisiones", "0", "alumnos", "0", "acceso_materia"))
    assert _rutas(r) == {ALUMNO0}
    r = validar(
        _sin(documento_base(), "comisiones", "0", "alumnos", "0", "resultados", "0", "nota_texto")
    )
    assert _rutas(r) == {RESULTADO0}


@pytest.mark.parametrize(
    ("estado", "fecha"),
    [("registrado", "2026-11-19T21:10:00-03:00"), ("nunca", None), ("sin_dato", None)],
)
def test_los_tres_estados_de_acceso_validos(estado: str, fecha: str | None) -> None:
    r = _con((f"{ALUMNO0}/acceso_materia", estado), (f"{ALUMNO0}/ultimo_acceso_materia", fecha))
    assert r.valido


def test_estado_de_acceso_fuera_de_enumeracion() -> None:
    assert f"{ALUMNO0}/acceso_campus" in _rutas(_con((f"{ALUMNO0}/acceso_campus", "desconocido")))


@pytest.mark.parametrize("propiedad", ["email", "dni", "telefono", "en_riesgo", "regular"])
def test_privacidad_por_construccion(propiedad: str) -> None:
    r = _con((f"{ALUMNO0}/{propiedad}", "x"))
    assert _codigos(r) == {"ESQUEMA"}
    assert _rutas(r) == {ALUMNO0}
    assert r.errores[0].keyword == "additionalProperties"


def test_propiedad_desconocida_en_el_encabezado() -> None:
    r = _con(("/notas_internas", "x"))
    assert not r.valido
    assert _rutas(r) == {""}


def test_extensiones_libres_y_con_valor_no_objeto() -> None:
    assert _con((f"{ALUMNO0}/extensiones", {"tutor_n4": {"a": [1, "x", None]}})).valido
    assert _con(("/extensiones", {"fuente_x": {}})).valido
    r = _con(("/extensiones", {"fuente_x": 5}))
    assert "/extensiones/fuente_x" in _rutas(r)
    assert not _con(("/extensiones", {"Mayuscula": {}})).valido


def test_los_booleanos_no_son_numeros_ni_enteros() -> None:
    assert not _con((f"{RESULTADO0}/nota", True)).valido
    assert not _con(("/dictado/moodle_course_id", True)).valido


def test_numeros_no_finitos_son_error_de_esquema() -> None:
    documento = documento_base()
    documento["comisiones"][0]["alumnos"][0]["resultados"][0]["nota"] = float("inf")
    r = validar(documento)
    assert _codigos(r) == {"ESQUEMA"}
    assert RESULTADO0 + "/nota" in _rutas(r)


def test_un_documento_que_no_es_objeto() -> None:
    assert _codigos(validar([])) == {"ESQUEMA"}
    assert _codigos(validar("texto")) == {"ESQUEMA"}


# --- fases y formato del resultado ---


def test_un_error_de_esquema_oculta_los_de_coherencia() -> None:
    documento = modificado(
        documento_base(), (f"{RESULTADO0}/nota", 120), ("/campus/alias", "MAL ALIAS")
    )
    r = validar(documento)
    assert _codigos(r) == {"ESQUEMA"}


def test_varios_errores_de_coherencia_se_reportan_juntos() -> None:
    r = _con((f"{RESULTADO0}/nota", 120), (f"{ALUMNO0}/ultimo_acceso_materia", None))
    assert _codigos(r) == {"NOTA_FUERA_DE_RANGO", "ACCESO_INCOHERENTE"}


def test_los_errores_tienen_codigo_ruta_y_mensaje() -> None:
    r = _con((f"{RESULTADO0}/nota", 120))
    for error in r.errores:
        assert set(error.como_dict()) >= {"codigo", "ruta", "mensaje"}
        assert error.mensaje


# --- unicidad ---


def test_cmid_repetido_apunta_a_la_segunda_ocurrencia() -> None:
    documento = documento_base()
    documento["actividades"].append(copy.deepcopy(documento["actividades"][0]))
    r = validar(con_hash(documento))
    assert _codigos(r) == {"ACTIVIDAD_DUPLICADA"}
    assert _rutas(r) == {"/actividades/2"}


def test_unicidad_de_comisiones_alumnos_y_docentes() -> None:
    documento = documento_base()
    comision = documento["comisiones"][0]
    comision["docentes"].append(copy.deepcopy(comision["docentes"][0]))
    comision["alumnos"].append(copy.deepcopy(comision["alumnos"][0]))
    documento["comisiones"].append(copy.deepcopy(comision))
    r = validar(con_hash(documento))
    assert _codigos(r) == {"DOCENTE_DUPLICADO", "ALUMNO_DUPLICADO", "COMISION_DUPLICADA"}
    assert "/comisiones/0/docentes/1" in _rutas(r)
    assert "/comisiones/0/alumnos/2" in _rutas(r)
    assert "/comisiones/1" in _rutas(r)


def test_el_mismo_alumno_en_dos_comisiones_no_es_error() -> None:
    documento = documento_base()
    otra = copy.deepcopy(documento["comisiones"][0])
    otra["moodle_group_id"] = 9102
    documento["comisiones"].append(otra)
    assert validar(con_hash(documento)).valido


# --- matriz de resultados ---


def test_matriz_incompleta() -> None:
    documento = documento_base()
    documento["comisiones"][0]["alumnos"][0]["resultados"].pop()
    r = validar(con_hash(documento))
    assert _codigos(r) == {"MATRIZ_INCOMPLETA"}
    assert _rutas(r) == {ALUMNO0}


def test_resultado_duplicado_e_inexistente() -> None:
    documento = documento_base()
    resultados = documento["comisiones"][0]["alumnos"][0]["resultados"]
    resultados.append(copy.deepcopy(resultados[0]))
    resultados.append(resultado(99999))
    r = validar(con_hash(documento))
    assert _codigos(r) == {"RESULTADO_DUPLICADO", "RESULTADO_ACTIVIDAD_INEXISTENTE"}
    assert f"{ALUMNO0}/resultados/2" in _rutas(r)
    assert f"{ALUMNO0}/resultados/3" in _rutas(r)


def test_un_resultado_inexistente_que_reemplaza_a_uno_real_deja_la_matriz_incompleta() -> None:
    documento = documento_base()
    documento["comisiones"][0]["alumnos"][0]["resultados"][1]["cmid"] = 99999
    assert _codigos(validar(con_hash(documento))) == {
        "RESULTADO_ACTIVIDAD_INEXISTENTE",
        "MATRIZ_INCOMPLETA",
    }


def test_actividad_no_aplicable_se_informa_con_no_aplica() -> None:
    assert validar(documento_base()).valido  # el segundo alumno tiene no_aplica en la actividad 2


# --- coherencia de un resultado ---


def test_nota_sin_correccion_es_incoherente() -> None:
    r = _con((f"{RESULTADO0}/correccion", "pendiente"))
    assert _codigos(r) == {"RESULTADO_INCOHERENTE"}
    assert _rutas(r) == {RESULTADO0}


@pytest.mark.parametrize(
    "cambios",
    [
        [("entrega", "sin_entrega")],  # sin entrega pero con entregada_en
        [
            ("entrega", "no_aplica"),
            ("correccion", "pendiente"),
            ("nota", None),
            ("nota_texto", None),
            ("calificada_en", None),
            ("entregada_en", None),
        ],
        [
            ("correccion", "pendiente"),
            ("nota", None),
            ("nota_texto", None),
        ],  # pendiente con calificada_en
        [("nota", None), ("nota_texto", None)],  # corregida sin nota
        [("nota", None)],  # texto sin nota
    ],
)
def test_reglas_de_resultado_incoherente(cambios: list[tuple[str, Any]]) -> None:
    r = _con(*[(f"{RESULTADO0}/{clave}", valor) for clave, valor in cambios])
    assert _codigos(r) == {"RESULTADO_INCOHERENTE"}


def test_corregida_con_nota_no_tiene_errores() -> None:
    r = _con((f"{RESULTADO0}/nota", 80), (f"{RESULTADO0}/nota_texto", "80,00"))
    assert r.valido


# --- accesos ---


def test_acceso_registrado_sin_fecha() -> None:
    r = _con((f"{ALUMNO0}/ultimo_acceso_materia", None))
    assert _codigos(r) == {"ACCESO_INCOHERENTE"}
    assert _rutas(r) == {ALUMNO0}


def test_acceso_nunca_con_fecha() -> None:
    r = _con((f"{ALUMNO0}/acceso_campus", "nunca"))
    assert _codigos(r) == {"ACCESO_INCOHERENTE"}


def test_acceso_sin_dato_sin_fecha_es_valido() -> None:
    assert _con(
        (f"{ALUMNO0}/acceso_materia", "sin_dato"), (f"{ALUMNO0}/ultimo_acceso_materia", None)
    ).valido


# --- notas y escalas ---


def test_nota_mayor_al_maximo_y_negativa() -> None:
    assert _codigos(_con((f"{RESULTADO0}/nota", 120))) == {"NOTA_FUERA_DE_RANGO"}
    assert _codigos(_con((f"{RESULTADO0}/nota", -1))) == {"NOTA_FUERA_DE_RANGO"}
    assert _con((f"{RESULTADO0}/nota", 100)).valido


def test_actividad_sin_nota_max_solo_rechaza_negativas() -> None:
    assert _con(("/actividades/0/nota_max", None), (f"{RESULTADO0}/nota", 120)).valido


def test_escala_de_tres_valores() -> None:
    assert validar(documento_base()).valido  # nota 2 en una escala de 3
    r = _con((f"{ALUMNO0}/resultados/1/nota", 4))
    assert _codigos(r) == {"NOTA_FUERA_DE_RANGO"}
    assert _codigos(_con((f"{ALUMNO0}/resultados/1/nota", 0))) == {"NOTA_FUERA_DE_RANGO"}
    assert _codigos(_con((f"{ALUMNO0}/resultados/1/nota", 2.5))) == {"NOTA_FUERA_DE_RANGO"}


def test_nota_max_distinto_de_la_cantidad_de_valores() -> None:
    r = _con(("/actividades/1/nota_max", 4))
    assert _codigos(r) == {"ESCALA_INCOHERENTE"}
    assert _rutas(r) == {"/actividades/1"}


# --- fechas ---


@pytest.mark.parametrize(
    "fecha",
    [
        "2026-02-31T10:00:00-03:00",
        "2026-13-01T10:00:00-03:00",
        "2026-04-31T10:00:00-03:00",
        "2026-11-20T25:00:00-03:00",
        "2026-11-20T10:60:00-03:00",
        "2026-11-20T10:00:60-03:00",
        "2026-11-20T10:00:00+24:00",
        "2026-11-20T10:00:00+05:60",
        "2026-00-10T10:00:00Z",
        "2026-11-00T10:00:00Z",
        "2025-02-29T10:00:00Z",
        "0000-01-01T00:00:00Z",
    ],
)
def test_fechas_inexistentes(fecha: str) -> None:
    r = _con((f"{RESULTADO0}/entregada_en", fecha))
    assert _codigos(r) == {"FECHA_INVALIDA"}


@pytest.mark.parametrize(
    "fecha", ["2024-02-29T10:00:00Z", "2000-02-29T10:00:00Z", "2026-12-31T23:59:59-03:00"]
)
def test_fechas_existentes_en_el_borde(fecha: str) -> None:
    assert _con(("/actividades/0/vence", fecha)).valido


def test_entrega_posterior_al_corte() -> None:
    r = _con((f"{RESULTADO0}/entregada_en", "2026-11-21T10:00:00-03:00"))
    assert _codigos(r) == {"FECHA_POSTERIOR_AL_CORTE"}
    assert _rutas(r) == {f"{RESULTADO0}/entregada_en"}


def test_calificacion_y_acceso_posteriores_al_corte() -> None:
    r = _con(
        (f"{RESULTADO0}/calificada_en", "2026-11-25T10:00:00-03:00"),
        (f"{ALUMNO0}/ultimo_acceso_campus", "2026-11-25T10:00:00-03:00"),
    )
    assert _codigos(r) == {"FECHA_POSTERIOR_AL_CORTE"}
    assert len(r.errores) == 2


def test_tolerancia_de_300_segundos() -> None:
    assert _con((f"{RESULTADO0}/entregada_en", "2026-11-20T10:05:00-03:00")).valido
    assert _con((f"{RESULTADO0}/entregada_en", "2026-11-20T10:05:00.000001-03:00")).errores[
        0
    ].codigo == ("FECHA_POSTERIOR_AL_CORTE")


def test_corte_posterior_a_la_generacion() -> None:
    documento = documento_base()
    documento["generado"]["en"] = "2026-11-19T10:00:00-03:00"
    r = validar(con_hash(documento))
    assert _codigos(r) == {"FECHA_POSTERIOR_AL_CORTE"}
    assert _rutas(r) == {"/fecha_corte"}


# --- números y textos ---


def test_cinco_decimales_y_numeros_enormes() -> None:
    r = _con((f"{RESULTADO0}/nota", 80.12345))
    assert _codigos(r) == {"NUMERO_NO_SOPORTADO"}
    assert _rutas(r) == {RESULTADO0 + "/nota"}
    assert _con((f"{RESULTADO0}/nota", 80.1234)).valido
    assert _codigos(_con(("/extensiones", {"fuente_x": {"n": 1_000_000_001}}))) == {
        "NUMERO_NO_SOPORTADO"
    }
    assert _con(("/extensiones", {"fuente_x": {"n": 1_000_000_000, "m": -0.5}})).valido


def test_nombre_descompuesto() -> None:
    r = _con((f"{ALUMNO0}/apellido", "José"))
    assert _codigos(r) == {"TEXTO_NO_NORMALIZADO"}
    assert _rutas(r) == {f"{ALUMNO0}/apellido"}
    assert _con((f"{ALUMNO0}/apellido", "José")).valido


def test_caracteres_de_control_y_sustitutos_sueltos() -> None:
    assert _codigos(_con((f"{ALUMNO0}/nombres", "Ana\x07"))) == {"TEXTO_NO_NORMALIZADO"}
    assert _codigos(_con((f"{ALUMNO0}/nombres", "Ana\x85"))) == {"TEXTO_NO_NORMALIZADO"}
    assert _codigos(_con((f"{ALUMNO0}/nombres", "Ana\ud800"))) == {"TEXTO_NO_NORMALIZADO"}
    assert _con((f"{ALUMNO0}/nombres", "Ana 😀")).valido


def test_tabulacion_y_salto_de_linea_solo_en_el_titulo_de_una_actividad() -> None:
    assert _con(("/actividades/0/titulo", "linea 1\n\tlinea 2")).valido
    assert _codigos(_con((f"{ALUMNO0}/nombres", "Ana\nMaría"))) == {"TEXTO_NO_NORMALIZADO"}
    assert _codigos(_con(("/actividades/0/seccion", "a\tb"))) == {"TEXTO_NO_NORMALIZADO"}


def test_textos_y_claves_dentro_de_extensiones() -> None:
    assert _codigos(_con(("/extensiones", {"fuente_x": {"nota": "José"}}))) == {
        "TEXTO_NO_NORMALIZADO"
    }
    assert _codigos(_con(("/extensiones", {"fuente_x": {"José": 1}}))) == {"TEXTO_NO_NORMALIZADO"}


# --- hash y tamaños ---


def test_documento_alterado_despues_de_calcular_el_hash() -> None:
    documento = documento_base()
    documento["comisiones"][0]["alumnos"][0]["resultados"][0]["nota"] = 81
    r = validar(documento)
    assert _codigos(r) == {"HASH_NO_COINCIDE"}
    assert _rutas(r) == {"/generado/hash"}


def test_el_hash_no_depende_del_bloque_generado() -> None:
    documento = documento_base()
    documento["generado"]["herramienta"] = "otra herramienta"
    assert validar(documento).valido


def test_extensiones_desmedidas() -> None:
    r = _con(("/extensiones", {"fuente_x": {"relleno": "x" * 300 * 1024}}))
    assert _codigos(r) == {"EXTENSIONES_DEMASIADO_GRANDES"}
    assert _con(("/extensiones", {"fuente_x": {"relleno": "x" * 200 * 1024}})).valido


def test_las_extensiones_suman_entre_la_raiz_y_los_alumnos() -> None:
    mitad = {"fuente_x": {"relleno": "x" * 140 * 1024}}
    r = _con(
        ("/extensiones", mitad),
        (f"{ALUMNO0}/extensiones", mitad),
        ("/comisiones/0/alumnos/1/extensiones", mitad),
    )
    assert _codigos(r) == {"EXTENSIONES_DEMASIADO_GRANDES"}


# --- versionado ---


@pytest.mark.parametrize(
    "version", ["2.0.0", "0.9.0", "1.0", "1", "1.0.0-beta", "01.0.0", "x", "1.1.0", "1.2.5"]
)
def test_versiones_no_soportadas(version: str) -> None:
    r = _con(("/version", version))
    assert _codigos(r) == {"VERSION_NO_SOPORTADA"}
    assert _rutas(r) == {"/version"}
    assert "1.0.x" in r.errores[0].mensaje  # el mensaje lista las versiones soportadas


@pytest.mark.parametrize("version", ["1.0.0", "1.0.1", "1.0.17"])
def test_versiones_soportadas(version: str) -> None:
    assert _con(("/version", version)).valido


def test_version_ausente_o_de_otro_tipo() -> None:
    documento = documento_base()
    del documento["version"]
    assert _codigos(validar(documento)) == {"VERSION_NO_SOPORTADA"}
    assert _codigos(_con(("/version", 1))) == {"VERSION_NO_SOPORTADA"}


# --- entrada de texto ---


def test_json_mal_formado() -> None:
    r = validar_texto("{no es json")
    assert [e.codigo for e in r.errores] == ["JSON_INVALIDO"]
    assert r.errores[0].ruta == ""


@pytest.mark.parametrize("texto", ["", "NaN", "[Infinity]", '{"a": -Infinity}', "{'a': 1}"])
def test_textos_que_no_son_json(texto: str) -> None:
    assert _codigos(validar_texto(texto)) == {"JSON_INVALIDO"}


def test_validar_texto_equivale_a_validar() -> None:
    documento = documento_base()
    assert validar_texto(json.dumps(documento)).valido
    assert validar_texto(json.dumps(documento, ensure_ascii=False, indent=2)).valido


def test_un_numero_desbordado_se_rechaza_en_el_esquema() -> None:
    texto = json.dumps(documento_base()).replace('"nota": 80', '"nota": 1e999', 1)
    r = validar_texto(texto)
    assert _codigos(r) == {"ESQUEMA"}


def test_calcular_hash_no_modifica_el_documento() -> None:
    documento = documento_base()
    antes = copy.deepcopy(documento)
    calcular_hash(documento)
    validar(documento)
    assert documento == antes
