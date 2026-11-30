"""Cliente de Supabase: login con la clave anon, catálogo por PostgREST y llamada a la RPC.

Solo existe la clave `anon`: la `service_role` no entra a esta skill. El JWT vive en memoria.
La RPC `ingestar_snapshot` responde siempre HTTP 200 con un objeto (ver el change
`ingesta-de-snapshots`): `ok` verdadero con `duplicado`, o `ok` falso con `codigo` y `mensaje`.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from types import TracebackType
from typing import Any

import httpx

from relevamiento.catalogo import SELECCION_DICTADOS, Catalogo, interpretar
from relevamiento.config import CredencialesSupabase
from relevamiento.errores import ErrorCredencialesSupabase, ErrorSupabase
from relevamiento.util import a_entero

log = logging.getLogger("relevamiento.supabase")

INTENTOS = 3
ESPERAS_S = (0.5, 1.0)
TIEMPO_MAXIMO_S = 60.0

# Cómo se pasa el snapshot a la RPC. `single-object`: el cuerpo es el snapshot entero y la cabecera
# `Prefer: params=single-object` lo entrega como único parámetro (lo que fija el change 5).
# `parametros`: cuerpo `{"p_snapshot": ...}`, la firma `ingestar_snapshot(p_snapshot, p_opciones)`
# del change 4. Ver «Supuestos» de `skill-de-relevamiento/design.md`.
FORMA_RPC_UNICO_OBJETO = "single-object"
FORMA_RPC_PARAMETROS = "parametros"


@dataclass(frozen=True)
class ResultadoSubida:
    estado: str  # nuevo | duplicado | rechazado
    motivo: str | None = None
    snapshot_id: str | None = None

    @property
    def aceptado(self) -> bool:
        return self.estado in ("nuevo", "duplicado")


def interpretar_respuesta_rpc(carga: object) -> ResultadoSubida:
    """Traduce la respuesta de la RPC sin leer mensajes: solo campos estables."""
    if not isinstance(carga, Mapping):
        return ResultadoSubida("rechazado", "respuesta inesperada de la RPC")
    if carga.get("ok") is True:
        snapshots = carga.get("snapshots")
        primero = snapshots[0] if isinstance(snapshots, list) and snapshots else {}
        identificador = primero.get("snapshot_id") if isinstance(primero, Mapping) else None
        return ResultadoSubida(
            "duplicado" if carga.get("duplicado") else "nuevo",
            snapshot_id=str(identificador) if identificador else None,
        )
    if carga.get("ok") is False:
        codigo = str(carga.get("codigo") or "ERROR")
        mensaje = str(carga.get("mensaje") or "")
        return ResultadoSubida("rechazado", f"{codigo}: {mensaje}" if mensaje else codigo)
    estado = carga.get("estado")  # forma alternativa supuesta en el diseño de este change
    if estado in ("nuevo", "duplicado", "rechazado"):
        motivo = carga.get("motivo")
        identificador = carga.get("snapshot_id")
        return ResultadoSubida(
            str(estado),
            str(motivo) if motivo else None,
            str(identificador) if identificador else None,
        )
    return ResultadoSubida("rechazado", "respuesta inesperada de la RPC")


class SupabaseClient:
    def __init__(
        self,
        credenciales: CredencialesSupabase,
        *,
        transporte: httpx.AsyncBaseTransport | None = None,
        dormir: Callable[[float], Awaitable[None]] = asyncio.sleep,
        forma_rpc: str = FORMA_RPC_UNICO_OBJETO,
    ) -> None:
        self._credenciales = credenciales
        self._http = httpx.AsyncClient(transport=transporte, timeout=TIEMPO_MAXIMO_S)
        self._dormir = dormir
        self._forma_rpc = forma_rpc
        self._jwt: str | None = None
        self.sesiones = 0

    def __repr__(self) -> str:
        return "SupabaseClient(url=..., jwt='***')"

    async def __aenter__(self) -> SupabaseClient:
        return self

    async def __aexit__(
        self,
        tipo: type[BaseException] | None,
        error: BaseException | None,
        traza: TracebackType | None,
    ) -> None:
        await self.cerrar()

    async def cerrar(self) -> None:
        await self._http.aclose()

    # -- sesión ------------------------------------------------------------------------------

    def _url(self, ruta: str) -> str:
        return f"{self._credenciales.url}{ruta}"

    async def login(self) -> None:
        """Login por contraseña. Un rechazo no imprime el correo ni la contraseña."""
        try:
            respuesta = await self._http.post(
                self._url("/auth/v1/token"),
                params={"grant_type": "password"},
                headers={"apikey": self._credenciales.anon_key},
                json={"email": self._credenciales.email, "password": self._credenciales.password},
            )
        except httpx.TransportError as error:
            raise ErrorSupabase("Supabase: no se pudo conectar para iniciar sesión") from error
        if respuesta.status_code in (400, 401, 403, 422):
            raise ErrorCredencialesSupabase(
                "Supabase rechazó las credenciales (invalid_credentials): revisá el archivo "
                "de credenciales."
            )
        if respuesta.status_code >= 400:
            raise ErrorSupabase(f"Supabase: el login respondió HTTP {respuesta.status_code}")
        token = respuesta.json().get("access_token") if respuesta.content else None
        if not token:
            raise ErrorSupabase("Supabase: el login no devolvió una sesión")
        self._jwt = str(token)
        self.sesiones += 1

    async def _enviar(
        self,
        metodo: str,
        ruta: str,
        *,
        json: Any = None,
        params: Mapping[str, str] | None = None,
        cabeceras: Mapping[str, str] | None = None,
    ) -> httpx.Response:
        """Una llamada autenticada: 401 renueva la sesión una vez; red y 5xx se reintentan."""
        renovada = False
        for intento in range(INTENTOS):
            if self._jwt is None:
                await self.login()
            encabezados = {
                "apikey": self._credenciales.anon_key,
                "Authorization": f"Bearer {self._jwt}",
                **(cabeceras or {}),
            }
            try:
                respuesta: httpx.Response | None = await self._http.request(
                    metodo, self._url(ruta), json=json, params=params, headers=encabezados
                )
            except httpx.TransportError:
                respuesta = None
            if respuesta is not None and respuesta.status_code == 401:
                if renovada:
                    raise ErrorSupabase("Supabase rechazó la sesión renovada (HTTP 401)")
                renovada = True
                await self.login()
                continue
            transitorio = respuesta is None or respuesta.status_code >= 500
            if respuesta is not None and respuesta.status_code == 429:
                transitorio = True
            if not transitorio:
                assert respuesta is not None
                return respuesta
            if intento < INTENTOS - 1:
                await self._dormir(ESPERAS_S[min(intento, len(ESPERAS_S) - 1)])
        raise ErrorSupabase("Supabase: sin respuesta válida tras reintentar")

    # -- lectura -----------------------------------------------------------------------------

    async def rol(self) -> str | None:
        """Rol del perfil propio (la RLS de `perfil` deja ver solo la fila propia)."""
        respuesta = await self._enviar("GET", "/rest/v1/perfil", params={"select": "rol,activo"})
        if respuesta.status_code >= 400:
            raise ErrorSupabase(
                f"Supabase: no se pudo leer el perfil (HTTP {respuesta.status_code})"
            )
        filas = respuesta.json()
        if isinstance(filas, list) and filas and isinstance(filas[0], Mapping):
            if filas[0].get("activo") is False:
                return None
            rol = filas[0].get("rol")
            return str(rol) if rol else None
        return None

    async def catalogo(self, campus_alias: str | None = None) -> Catalogo:
        parametros = {"select": SELECCION_DICTADOS, "estado": "eq.activo"}
        if campus_alias:
            parametros["campus.alias"] = f"eq.{campus_alias}"
        respuesta = await self._enviar("GET", "/rest/v1/dictado", params=parametros)
        if respuesta.status_code >= 400:
            raise ErrorSupabase(
                f"Supabase: no se pudo leer el catálogo (HTTP {respuesta.status_code})"
            )
        return interpretar(respuesta.json(), await self.rol())

    async def ultimas_cargas(self) -> dict[tuple[str, int, int], str]:
        """`fecha_corte` del último snapshot aplicado por (campus, curso, grupo)."""
        respuesta = await self._enviar(
            "GET",
            "/rest/v1/snapshot",
            params={
                "select": (
                    "fecha_corte,comision(moodle_group_id,dictado(moodle_course_id,campus(alias)))"
                ),
                "estado": "eq.aplicado",
                "order": "fecha_corte.desc",
                "limit": "5000",
            },
        )
        if respuesta.status_code >= 400:
            raise ErrorSupabase(
                f"Supabase: no se pudo leer snapshot (HTTP {respuesta.status_code})"
            )
        ultimas: dict[tuple[str, int, int], str] = {}
        for fila in respuesta.json():
            comision = fila.get("comision") or {}
            dictado = comision.get("dictado") or {}
            campus = (dictado.get("campus") or {}).get("alias")
            curso = a_entero(dictado.get("moodle_course_id"))
            grupo = a_entero(comision.get("moodle_group_id"))
            if campus and curso is not None and grupo is not None:
                ultimas.setdefault((str(campus), curso, grupo), str(fila["fecha_corte"]))
        return ultimas

    # -- ingesta -----------------------------------------------------------------------------

    async def ingestar(self, snapshot: Mapping[str, Any]) -> ResultadoSubida:
        """Una llamada a la RPC. Un 4xx distinto de 401 y 429 es un rechazo, sin reintento."""
        if self._forma_rpc == FORMA_RPC_PARAMETROS:
            cuerpo: Any = {"p_snapshot": snapshot}
            cabeceras: dict[str, str] = {}
        else:
            cuerpo = snapshot
            cabeceras = {"Prefer": "params=single-object"}
        respuesta = await self._enviar(
            "POST", "/rest/v1/rpc/ingestar_snapshot", json=cuerpo, cabeceras=cabeceras
        )
        if respuesta.status_code >= 400:
            codigo = ""
            try:
                detalle = respuesta.json()
                if isinstance(detalle, Mapping):
                    codigo = str(detalle.get("code") or "")
            except ValueError:
                pass
            sufijo = f" ({codigo})" if codigo else ""
            return ResultadoSubida("rechazado", f"HTTP {respuesta.status_code}{sufijo}")
        try:
            return interpretar_respuesta_rpc(respuesta.json())
        except ValueError:
            return ResultadoSubida("rechazado", "respuesta de la RPC ilegible")
