"""Supabase: login, 401 con renovación, catálogo, RPC y reintentos (spec captura-y-subida)."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable
from pathlib import Path
from typing import Any, TypeVar

import httpx
import pytest

from conftest import contenido_env, sin_espera
from relevamiento.catalogo import (
    guardar_copia,
    interpretar,
    leer_copia,
)
from relevamiento.config import Configuracion, CredencialesSupabase
from relevamiento.errores import (
    ErrorConfiguracion,
    ErrorCredencialesSupabase,
    ErrorSupabase,
    ErrorUso,
)
from relevamiento.supabase import (
    FORMA_RPC_PARAMETROS,
    SupabaseClient,
    interpretar_respuesta_rpc,
)
from simulado import (
    CLAVE_ANON,
    CLAVE_SUPABASE,
    EMAIL,
    URL_SUPABASE,
    ServidorSupabase,
    dictado_chico,
    filas_de_catalogo,
    rechazo,
)

T = TypeVar("T")
SNAPSHOT = {"comisiones": [{"moodle_group_id": 7001}], "generado": {"hash": "a" * 64}}


def correr(corrutina: Awaitable[T]) -> T:
    return asyncio.run(corrutina)  # type: ignore[arg-type]


def cliente(servidor: ServidorSupabase, *, email: str = EMAIL, **kw: Any) -> SupabaseClient:
    credenciales = CredencialesSupabase(URL_SUPABASE, CLAVE_ANON, email, CLAVE_SUPABASE)
    return SupabaseClient(credenciales, transporte=servidor.transporte(), dormir=sin_espera, **kw)


def test_login_envia_apikey_y_conserva_el_jwt_en_memoria() -> None:
    servidor = ServidorSupabase([])

    async def caso() -> None:
        async with cliente(servidor) as c:
            await c.login()

    correr(caso())
    solicitud = servidor.solicitudes[0]
    assert solicitud.url.path == "/auth/v1/token"
    assert solicitud.url.params["grant_type"] == "password"
    assert solicitud.headers["apikey"] == CLAVE_ANON
    assert json.loads(solicitud.content) == {"email": EMAIL, "password": CLAVE_SUPABASE}


def test_credenciales_invalidas_no_se_imprimen() -> None:
    servidor = ServidorSupabase([])

    async def caso() -> None:
        async with cliente(servidor, email="otro@example.edu") as c:
            await c.login()

    with pytest.raises(ErrorCredencialesSupabase) as error:
        correr(caso())
    assert "otro@example.edu" not in str(error.value)
    assert CLAVE_SUPABASE not in str(error.value)
    assert error.value.codigo_salida == 1


def test_jwt_vencido_renueva_la_sesion_y_repite_una_vez() -> None:
    servidor = ServidorSupabase([dictado_chico()])

    async def caso() -> str | None:
        async with cliente(servidor) as c:
            await c.login()
            servidor.vencer_jwt()
            return await c.rol()

    assert correr(caso()) == "tutor"
    assert servidor.logins == 2


def test_la_clave_anon_es_la_unica_que_viaja() -> None:
    servidor = ServidorSupabase([dictado_chico()])

    async def caso() -> None:
        async with cliente(servidor) as c:
            await c.catalogo("tupad")

    correr(caso())
    for solicitud in servidor.solicitudes:
        assert solicitud.headers["apikey"] == CLAVE_ANON
        assert "service_role" not in str(solicitud.headers).lower()


def test_catalogo_por_postgrest_y_copia_local_sin_datos_personales(
    casa: Path,
) -> None:
    servidor = ServidorSupabase([dictado_chico()], rol="tutor")

    async def caso() -> Any:
        async with cliente(servidor) as c:
            return await c.catalogo("tupad")

    catalogo = correr(caso())
    consulta = next(s for s in servidor.solicitudes if s.url.path == "/rest/v1/dictado")
    assert consulta.url.params["campus.alias"] == "eq.tupad"
    assert "comision(" in consulta.url.params["select"]
    assert catalogo.rol == "tutor"
    dictado = catalogo.dictado("tupad", 9001)
    assert dictado is not None and dictado.materia_codigo == "PROGX"
    assert [c.group_id for c in dictado.comisiones] == [7001, 7002, 7003]
    ruta = casa / "catalogo.json"
    guardar_copia(ruta, catalogo)
    texto = ruta.read_text(encoding="utf-8")
    assert "@" not in texto
    assert leer_copia(ruta).dictado("tupad", 9001) is not None


def test_catalogo_sin_copia_local_falla_con_el_mensaje_pedido(tmp_path: Path) -> None:
    with pytest.raises(ErrorUso, match="sin catálogo local: ejecutá relevar una vez con conexión"):
        leer_copia(tmp_path / "no-existe.json")


def test_copia_danada_pide_relevar_de_nuevo(tmp_path: Path) -> None:
    ruta = tmp_path / "catalogo.json"
    ruta.write_text('{"version": 1, "dictados": [{"x": 1}]}', encoding="utf-8")
    with pytest.raises(ErrorConfiguracion):
        leer_copia(ruta)


def test_interpretar_ignora_dictados_cerrados_y_comisiones_cerradas() -> None:
    filas = filas_de_catalogo([dictado_chico()])
    filas[0]["comision"][0]["estado"] = "cerrada"
    catalogo = interpretar(
        filas + [{**filas[0], "estado": "cerrado", "moodle_course_id": 1}], "admin"
    )
    assert [d.course_id for d in catalogo.dictados] == [9001]
    assert [c.group_id for c in catalogo.dictados[0].comisiones] == [7002, 7003]


# -- RPC -----------------------------------------------------------------------------------------


def subir(servidor: ServidorSupabase, **kw: Any) -> Any:
    async def caso() -> Any:
        async with cliente(servidor, **kw) as c:
            return await c.ingestar(SNAPSHOT)

    return correr(caso())


def test_rpc_cabeceras_y_cuerpo() -> None:
    servidor = ServidorSupabase([])
    resultado = subir(servidor)
    assert resultado.estado == "nuevo" and resultado.snapshot_id == "snap-1"
    solicitud = [s for s in servidor.solicitudes if s.url.path.endswith("ingestar_snapshot")][0]
    assert solicitud.method == "POST"
    assert solicitud.headers["authorization"] == "Bearer jwt-simulado-1"
    assert solicitud.headers["apikey"] == CLAVE_ANON
    assert solicitud.headers["prefer"] == "params=single-object"
    assert json.loads(solicitud.content) == SNAPSHOT


def test_rpc_con_parametros_nombrados() -> None:
    servidor = ServidorSupabase([])
    subir(servidor, forma_rpc=FORMA_RPC_PARAMETROS)
    assert servidor.rpc[0] == {"p_snapshot": SNAPSHOT}
    assert "prefer" not in servidor.cabeceras_rpc[0]


def test_snapshot_repetido_es_duplicado() -> None:
    servidor = ServidorSupabase([])
    assert subir(servidor).estado == "nuevo"
    repetido = subir(servidor)
    assert repetido.estado == "duplicado" and repetido.aceptado


def test_rechazo_de_la_rpc_lleva_el_codigo_y_el_motivo() -> None:
    servidor = ServidorSupabase([])
    servidor.respuestas_rpc = [rechazo("SIN_ALCANCE", "sin alcance sobre la comisión")]
    resultado = subir(servidor)
    assert resultado.estado == "rechazado" and not resultado.aceptado
    assert resultado.motivo == "SIN_ALCANCE: sin alcance sobre la comisión"


def test_http_4xx_se_rechaza_sin_reintento() -> None:
    servidor = ServidorSupabase([])
    servidor.respuestas_rpc = [lambda: httpx.Response(403, json={"code": "42501"})]
    resultado = subir(servidor)
    assert resultado.estado == "rechazado" and "403" in (resultado.motivo or "")
    assert len(servidor.rpc) == 1


def test_502_transitorio_y_luego_200() -> None:
    servidor = ServidorSupabase([])
    servidor.respuestas_rpc = [lambda: httpx.Response(502)]
    assert subir(servidor).estado == "nuevo"
    assert len(servidor.rpc) == 2


def test_tres_503_dejan_el_archivo_pendiente() -> None:
    servidor = ServidorSupabase([])
    servidor.respuestas_rpc = [lambda: httpx.Response(503)] * 3
    with pytest.raises(ErrorSupabase):
        subir(servidor)
    assert len(servidor.rpc) == 3


def test_interpretacion_de_respuestas_de_la_rpc() -> None:
    assert (
        interpretar_respuesta_rpc({"ok": True, "duplicado": False, "snapshots": []}).estado
        == "nuevo"
    )
    assert (
        interpretar_respuesta_rpc({"estado": "duplicado", "snapshot_id": "x"}).estado == "duplicado"
    )
    assert interpretar_respuesta_rpc({"estado": "rechazado", "motivo": "m"}).motivo == "m"
    assert interpretar_respuesta_rpc([1]).estado == "rechazado"
    assert (
        interpretar_respuesta_rpc({"ok": False, "codigo": "FORMA_INVALIDA"}).motivo
        == "FORMA_INVALIDA"
    )


def test_configuracion_de_supabase_completa(casa: Path) -> None:
    assert Configuracion.cargar().supabase().url == URL_SUPABASE
    assert "SUPABASE_URL" in contenido_env()
