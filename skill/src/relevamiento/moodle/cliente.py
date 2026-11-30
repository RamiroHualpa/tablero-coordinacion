"""Cliente de la API REST de Moodle con el servicio `moodle_mobile_app`.

Adaptado de tup-campus-navigator (MIT, © 2026 Juan Ignacio Sarmiento). Ver THIRD_PARTY_NOTICES.md

Del original se conservan el aplanado de parámetros, la emisión del token por `login/token.php`
y el reintento ante los códigos de token vencido. Se reescribió para reutilizar la conexión,
reemitir el token una sola vez aunque fallen varias llamadas a la vez, reintentar fallas de red,
acotar la concurrencia y aceptar únicamente una lista cerrada de funciones de lectura.
"""

from __future__ import annotations

import asyncio
import logging
import os
import random
import time
from collections.abc import Awaitable, Callable, Mapping
from types import TracebackType
from typing import Any

import httpx

from relevamiento.errores import (
    ErrorDeRed,
    ErrorDeToken,
    ErrorMoodle,
    FuncionNoPermitida,
    MoodleWSError,
)

log = logging.getLogger("relevamiento.moodle")

SERVICIO_MOBILE = "moodle_mobile_app"
TOPE_CONCURRENCIA = 6
TIEMPO_MAXIMO_S = 60.0
ESPERAS_S = (0.5, 1.0, 2.0)
ESTADOS_REINTENTABLES = frozenset({429, 502, 503, 504})

# Errores REST que significan «el token ya no sirve»: se reemite y se repite una sola vez.
CODIGOS_DE_TOKEN = frozenset(
    {"invalidtoken", "accessexception", "servicerequireslogin", "webservicecannotusetoken"}
)

# La skill nunca escribe en Moodle: cualquier función fuera de esta lista se rechaza.
FUNCIONES_DE_LECTURA = frozenset(
    {
        "core_webservice_get_site_info",
        "core_enrol_get_users_courses",
        "core_enrol_get_enrolled_users",
        "core_group_get_course_groups",
        "core_group_get_course_user_groups",
        "core_course_get_contents",
        "mod_assign_get_assignments",
        "mod_assign_get_submissions",
        "mod_assign_get_grades",
        "gradereport_user_get_grade_items",
    }
)


def aplanar(parametros: Mapping[str, Any] | None) -> dict[str, str]:
    """Aplana listas y diccionarios al formato de Moodle: `courseids[0]`, `options[0][name]`.

    Un valor `None` se omite y un booleano se envía como 1 o 0.
    """
    salida: dict[str, str] = {}

    def recorrer(prefijo: str, valor: Any) -> None:
        if valor is None:
            return
        if isinstance(valor, Mapping):
            for clave, hijo in valor.items():
                recorrer(f"{prefijo}[{clave}]" if prefijo else str(clave), hijo)
        elif isinstance(valor, list | tuple):
            for posicion, hijo in enumerate(valor):
                recorrer(f"{prefijo}[{posicion}]", hijo)
        else:
            salida[prefijo] = str(int(valor)) if isinstance(valor, bool) else str(valor)

    for clave, valor in (parametros or {}).items():
        recorrer(str(clave), valor)
    return salida


def concurrencia_efectiva(pedida: int | None = None) -> int:
    """Nunca más de 6; `RELEVAMIENTO_CONCURRENCIA` puede bajarla."""
    if pedida is None:
        texto = os.environ.get("RELEVAMIENTO_CONCURRENCIA", "")
        pedida = int(texto) if texto.strip().isdigit() else TOPE_CONCURRENCIA
    return max(1, min(TOPE_CONCURRENCIA, pedida))


class MoodleClient:
    """Un cliente por campus. El token vive solo en memoria."""

    def __init__(
        self,
        alias: str,
        url_base: str,
        usuario: str,
        password: str,
        *,
        transporte: httpx.AsyncBaseTransport | None = None,
        concurrencia: int | None = None,
        dormir: Callable[[float], Awaitable[None]] = asyncio.sleep,
        azar: Callable[[], float] = random.random,
    ) -> None:
        self.alias = alias
        self._base = url_base.rstrip("/")
        self._usuario = usuario
        self._password = password
        maximo = concurrencia_efectiva(concurrencia)
        self._semaforo = asyncio.Semaphore(maximo)
        self._http = httpx.AsyncClient(
            transport=transporte,
            timeout=TIEMPO_MAXIMO_S,
            limits=httpx.Limits(max_connections=maximo, max_keepalive_connections=maximo),
        )
        self._dormir = dormir
        self._azar = azar
        self._token: str | None = None
        self._generacion = 0
        self._cerrojo = asyncio.Lock()
        self._userid: int | None = None
        self.llamadas = 0

    def __repr__(self) -> str:
        return f"MoodleClient(alias={self.alias!r}, usuario='***', password='***', token='***')"

    async def __aenter__(self) -> MoodleClient:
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

    # -- red ---------------------------------------------------------------------------------

    async def _esperar(self, intento: int) -> None:
        base = ESPERAS_S[min(intento, len(ESPERAS_S) - 1)]
        await self._dormir(base * (1 + 0.25 * (2 * self._azar() - 1)))

    async def _enviar(self, url: str, datos: Mapping[str, str], acotar: bool) -> httpx.Response:
        if acotar:
            async with self._semaforo:
                return await self._http.post(url, data=dict(datos))
        return await self._http.post(url, data=dict(datos))

    async def _publicar(
        self, url: str, datos: Mapping[str, str], etiqueta: str, *, acotar: bool
    ) -> Any:
        """POST con reintentos de red; devuelve el JSON. `acotar` aplica el semáforo."""
        for intento in range(len(ESPERAS_S) + 1):
            inicio = time.monotonic()
            respuesta: httpx.Response | None
            try:
                respuesta = await self._enviar(url, datos, acotar)
            except httpx.TransportError:
                respuesta = None
            self.llamadas += 1
            log.debug(
                "%s %s %s %dms",
                self.alias,
                etiqueta,
                "sin conexión" if respuesta is None else respuesta.status_code,
                int((time.monotonic() - inicio) * 1000),
            )
            if respuesta is not None and respuesta.status_code not in ESTADOS_REINTENTABLES:
                if respuesta.status_code >= 400:
                    raise ErrorDeRed(f"{etiqueta}: HTTP {respuesta.status_code}")
                try:
                    return respuesta.json()
                except ValueError as error:
                    raise ErrorDeRed(f"{etiqueta}: la respuesta no es JSON") from error
            if intento == len(ESPERAS_S):
                motivo = "sin conexión" if respuesta is None else f"HTTP {respuesta.status_code}"
                raise ErrorDeRed(f"{etiqueta}: {motivo} tras {len(ESPERAS_S)} reintentos")
            await self._esperar(intento)
        raise ErrorDeRed(etiqueta)  # pragma: no cover

    # -- token -------------------------------------------------------------------------------

    async def _emitir_token(self) -> None:
        carga = await self._publicar(
            f"{self._base}/login/token.php",
            {"username": self._usuario, "password": self._password, "service": SERVICIO_MOBILE},
            "login/token.php",
            acotar=False,
        )
        token = carga.get("token") if isinstance(carga, dict) else None
        if not token:
            motivo = carga.get("error") if isinstance(carga, dict) else None
            raise ErrorDeToken(f"No se pudo emitir el token de Moodle: {motivo or 'sin motivo'}")
        self._token = str(token)
        self._generacion += 1
        self._userid = None

    async def _token_vigente(self) -> tuple[str, int]:
        if self._token is None:
            async with self._cerrojo:
                if self._token is None:
                    await self._emitir_token()
        assert self._token is not None
        return self._token, self._generacion

    async def _reemitir(self, generacion_usada: int) -> None:
        """Emite un token nuevo solo si nadie lo hizo después de la generación que falló."""
        async with self._cerrojo:
            if self._generacion == generacion_usada:
                await self._emitir_token()

    async def verificar_token(self) -> None:
        """Emite el token si falta (lo usa `configurar --verificar`)."""
        await self._token_vigente()

    # -- llamadas ----------------------------------------------------------------------------

    async def llamar(self, funcion: str, parametros: Mapping[str, Any] | None = None) -> Any:
        """Invoca una función de lectura. Repite una sola vez ante un token vencido."""
        if funcion not in FUNCIONES_DE_LECTURA:
            raise FuncionNoPermitida(f"La función {funcion} no está en la lista de lectura.")
        planos = aplanar(parametros)
        reemitido = False
        while True:
            token, generacion = await self._token_vigente()
            datos = {
                "wstoken": token,
                "wsfunction": funcion,
                "moodlewsrestformat": "json",
                **planos,
            }
            carga = await self._publicar(
                f"{self._base}/webservice/rest/server.php", datos, funcion, acotar=True
            )
            if isinstance(carga, dict) and carga.get("exception"):
                codigo = carga.get("errorcode")
                if codigo in CODIGOS_DE_TOKEN and not reemitido:
                    reemitido = True
                    await self._reemitir(generacion)
                    continue
                raise MoodleWSError(funcion, codigo, carga.get("message"))
            return carga

    async def userid(self) -> int:
        if self._userid is None:
            info = await self.llamar("core_webservice_get_site_info")
            if not isinstance(info, dict) or not isinstance(info.get("userid"), int):
                raise ErrorMoodle("core_webservice_get_site_info: sin userid")
            self._userid = info["userid"]
        return self._userid
