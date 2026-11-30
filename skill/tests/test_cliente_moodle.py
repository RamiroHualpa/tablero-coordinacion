"""Cliente Moodle: token, aplanado, reintentos, concurrencia y lista cerrada."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable
from typing import Any, TypeVar

import httpx
import pytest

from conftest import sin_espera
from relevamiento.errores import ErrorDeRed, ErrorDeToken, FuncionNoPermitida, MoodleWSError
from relevamiento.moodle.cliente import FUNCIONES_DE_LECTURA, MoodleClient, aplanar
from simulado import CLAVE, USUARIO, ServidorMoodle, estado_http, excepcion

T = TypeVar("T")


def correr(corrutina: Awaitable[T]) -> T:
    return asyncio.run(corrutina)  # type: ignore[arg-type]


def cliente_para(
    servidor: ServidorMoodle, *, usuario: str = USUARIO, password: str = CLAVE, **kw: Any
) -> MoodleClient:
    return MoodleClient(
        "tupad",
        "https://campus.example.edu",
        usuario,
        password,
        transporte=servidor.transporte(),
        dormir=kw.pop("dormir", sin_espera),
        **kw,
    )


def servidor_basico() -> ServidorMoodle:
    servidor = ServidorMoodle()
    servidor.rutas["core_webservice_get_site_info"] = lambda p: {"userid": 7}
    servidor.rutas["core_enrol_get_users_courses"] = lambda p: [{"id": 1}]
    return servidor


def test_token_emitido_y_reutilizado() -> None:
    servidor = servidor_basico()

    async def caso() -> None:
        async with cliente_para(servidor) as cliente:
            await cliente.llamar("core_webservice_get_site_info")
            await cliente.llamar("core_webservice_get_site_info")

    correr(caso())
    assert servidor.tokens_emitidos == 1
    assert servidor.cuerpos_token[0]["service"] == "moodle_mobile_app"
    assert servidor.cuerpos_rest[0]["wstoken"] == "token-simulado-1"
    assert servidor.cuerpos_rest[0]["moodlewsrestformat"] == "json"


def test_credenciales_rechazadas_no_filtran_usuario_ni_password() -> None:
    servidor = servidor_basico()

    async def caso() -> None:
        async with cliente_para(servidor, usuario="otro-usuario", password="otra-clave") as c:
            await c.llamar("core_webservice_get_site_info")

    with pytest.raises(ErrorDeToken) as error:
        correr(caso())
    assert "Invalid login" in str(error.value)
    assert "otro-usuario" not in str(error.value)
    assert "otra-clave" not in str(error.value)


def test_aplanado_de_listas_y_opciones() -> None:
    planos = aplanar(
        {
            "courseids": [38],
            "options": [{"name": "groupid", "value": 7822}, {"name": "onlyactive", "value": 1}],
        }
    )
    assert planos == {
        "courseids[0]": "38",
        "options[0][name]": "groupid",
        "options[0][value]": "7822",
        "options[1][name]": "onlyactive",
        "options[1][value]": "1",
    }


def test_parametro_nulo_se_omite_y_booleano_es_uno_o_cero() -> None:
    assert aplanar({"a": None, "b": True, "c": False, "d": "x"}) == {"b": "1", "c": "0", "d": "x"}


def test_enviado_al_servidor_llega_aplanado() -> None:
    servidor = servidor_basico()
    servidor.rutas["core_enrol_get_enrolled_users"] = lambda p: []

    async def caso() -> None:
        async with cliente_para(servidor) as cliente:
            await cliente.llamar(
                "core_enrol_get_enrolled_users",
                {
                    "courseid": 9,
                    "options": [
                        {"name": "groupid", "value": 7822},
                        {"name": "onlyactive", "value": 1},
                    ],
                    "omitido": None,
                },
            )

    correr(caso())
    cuerpo = servidor.cuerpos_rest[0]
    assert cuerpo["options[0][value]"] == "7822"
    assert cuerpo["options[1][name]"] == "onlyactive"
    assert "omitido" not in cuerpo


def test_token_vencido_a_mitad_de_corrida_se_reemite_y_repite() -> None:
    servidor = servidor_basico()

    async def caso() -> Any:
        async with cliente_para(servidor) as cliente:
            await cliente.llamar("core_webservice_get_site_info")
            servidor.vencer_token()
            return await cliente.llamar("core_webservice_get_site_info")

    assert correr(caso()) == {"userid": 7}
    assert servidor.tokens_emitidos == 2


def test_seis_llamadas_con_token_vencido_emiten_un_solo_token() -> None:
    servidor = servidor_basico()

    async def caso() -> list[Any]:
        async with cliente_para(servidor) as cliente:
            await cliente.llamar("core_webservice_get_site_info")
            antes = servidor.tokens_emitidos
            servidor.vencer_token()
            resultados = await asyncio.gather(
                *(cliente.llamar("core_webservice_get_site_info") for _ in range(6))
            )
            assert servidor.tokens_emitidos == antes + 1
            return list(resultados)

    resultados = correr(caso())
    assert resultados == [{"userid": 7}] * 6


def test_falta_de_permiso_real_se_informa_tras_una_reemision() -> None:
    servidor = servidor_basico()
    servidor.rutas["core_group_get_course_groups"] = lambda p: []
    servidor.fallos["core_group_get_course_groups"] = [
        excepcion("accessexception", "sin permiso"),
        excepcion("accessexception", "sin permiso"),
    ]

    async def caso() -> None:
        async with cliente_para(servidor) as cliente:
            await cliente.llamar("core_group_get_course_groups", {"courseid": 1})

    with pytest.raises(MoodleWSError) as error:
        correr(caso())
    assert error.value.errorcode == "accessexception"
    assert servidor.tokens_emitidos == 2  # la emisión inicial y una sola reemisión


def test_503_seguido_de_200_devuelve_el_segundo() -> None:
    servidor = servidor_basico()
    servidor.fallos["core_webservice_get_site_info"] = [estado_http(503)]

    async def caso() -> Any:
        async with cliente_para(servidor) as cliente:
            return await cliente.llamar("core_webservice_get_site_info")

    assert correr(caso()) == {"userid": 7}


def test_reintentos_con_espera_creciente_y_tope() -> None:
    servidor = servidor_basico()
    servidor.fallos["core_webservice_get_site_info"] = [estado_http(502)] * 4
    esperas: list[float] = []

    async def dormir(segundos: float) -> None:
        esperas.append(segundos)

    async def caso() -> None:
        async with cliente_para(servidor, dormir=dormir, azar=lambda: 0.5) as cliente:
            await cliente.llamar("core_webservice_get_site_info")

    with pytest.raises(ErrorDeRed):
        correr(caso())
    assert esperas == [0.5, 1.0, 2.0]


def test_error_de_conexion_se_reintenta() -> None:
    servidor = servidor_basico()
    pendientes = {"n": 1}

    original = servidor.transporte()

    async def transporte(solicitud: httpx.Request) -> httpx.Response:
        if "server.php" in solicitud.url.path and pendientes["n"]:
            pendientes["n"] -= 1
            raise httpx.ConnectError("sin red")
        return await original.handle_async_request(solicitud)

    async def caso() -> Any:
        cliente = MoodleClient(
            "tupad",
            "https://campus.example.edu",
            USUARIO,
            CLAVE,
            transporte=httpx.MockTransport(transporte),
            dormir=sin_espera,
        )
        async with cliente:
            return await cliente.llamar("core_webservice_get_site_info")

    assert correr(caso()) == {"userid": 7}


def test_excepcion_de_negocio_no_se_reintenta() -> None:
    servidor = servidor_basico()
    servidor.fallos["gradereport_user_get_grade_items"] = [
        excepcion("nopermissiontoviewgrades", "sin permiso de notas")
    ]

    async def caso() -> None:
        async with cliente_para(servidor) as cliente:
            await cliente.llamar("gradereport_user_get_grade_items", {"courseid": 1})

    with pytest.raises(MoodleWSError) as error:
        correr(caso())
    assert error.value.errorcode == "nopermissiontoviewgrades"
    pedidas = [
        c for c in servidor.cuerpos_rest if c["wsfunction"] == "gradereport_user_get_grade_items"
    ]
    assert len(pedidas) == 1  # sin reintento


def test_tope_de_seis_solicitudes_en_vuelo() -> None:
    servidor = servidor_basico()
    servidor.latencia = 0.01

    async def caso() -> None:
        async with cliente_para(servidor) as cliente:
            await cliente.verificar_token()
            await asyncio.gather(
                *(cliente.llamar("core_webservice_get_site_info") for _ in range(20))
            )

    correr(caso())
    assert servidor.contar("core_webservice_get_site_info") == 20
    assert 1 < servidor.maximo_en_vuelo <= 6


def test_la_variable_de_entorno_solo_puede_bajar_el_tope(monkeypatch: pytest.MonkeyPatch) -> None:
    servidor = servidor_basico()
    servidor.latencia = 0.01
    monkeypatch.setenv("RELEVAMIENTO_CONCURRENCIA", "2")

    async def caso() -> None:
        async with cliente_para(servidor) as cliente:
            await cliente.verificar_token()
            await asyncio.gather(
                *(cliente.llamar("core_webservice_get_site_info") for _ in range(10))
            )

    correr(caso())
    assert servidor.maximo_en_vuelo <= 2
    monkeypatch.setenv("RELEVAMIENTO_CONCURRENCIA", "50")
    servidor.maximo_en_vuelo = 0
    correr(caso())
    assert servidor.maximo_en_vuelo <= 6


def test_funcion_de_escritura_no_sale_a_la_red() -> None:
    servidor = servidor_basico()

    async def caso() -> None:
        async with cliente_para(servidor) as cliente:
            await cliente.llamar("mod_assign_save_grade", {"assignmentid": 1})

    with pytest.raises(FuncionNoPermitida):
        correr(caso())
    assert servidor.cuerpos_rest == []
    assert servidor.cuerpos_token == []


def test_lista_cerrada_de_lectura() -> None:
    assert len(FUNCIONES_DE_LECTURA) == 10
    assert all(
        nombre.startswith(("core_", "mod_assign_get_", "gradereport_user_get_"))
        and "_get_" in nombre
        for nombre in FUNCIONES_DE_LECTURA
    )


def test_registro_sin_secretos(caplog: pytest.LogCaptureFixture) -> None:
    servidor = servidor_basico()

    async def caso() -> None:
        async with cliente_para(servidor) as cliente:
            await cliente.llamar("core_enrol_get_users_courses", {"userid": 4242})

    with caplog.at_level(logging.DEBUG, logger="relevamiento.moodle"):
        correr(caso())
    texto = "\n".join(r.getMessage() for r in caplog.records)
    assert "core_enrol_get_users_courses" in texto
    assert "200" in texto
    assert "token-simulado" not in texto
    assert CLAVE not in texto
    assert "4242" not in texto


def test_repr_oculta_credenciales() -> None:
    cliente = cliente_para(servidor_basico())
    texto = repr(cliente)
    assert USUARIO not in texto and CLAVE not in texto
    assert "***" in texto
    correr(cliente.cerrar())
