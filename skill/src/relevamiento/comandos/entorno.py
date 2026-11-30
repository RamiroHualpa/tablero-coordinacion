"""Dependencias de ejecución de los comandos, inyectables para las pruebas.

En producción todo apunta a la red real y al reloj del sistema; las pruebas reemplazan los
transportes HTTP por `httpx.MockTransport`, el reloj y la espera.
"""

from __future__ import annotations

import asyncio
import getpass
import json
import sys
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

import httpx

from relevamiento.config import Configuracion
from relevamiento.moodle.cliente import MoodleClient
from relevamiento.supabase import FORMA_RPC_UNICO_OBJETO, SupabaseClient
from relevamiento.util import ahora as ahora_real


def _es_terminal() -> bool:
    return sys.stdin.isatty()


@dataclass
class Entorno:
    transporte_moodle: httpx.AsyncBaseTransport | None = None
    transporte_supabase: httpx.AsyncBaseTransport | None = None
    ahora: Callable[[], datetime] = ahora_real
    dormir: Callable[[float], Awaitable[None]] = asyncio.sleep
    pedir_secreto: Callable[[str], str] = getpass.getpass
    es_terminal: Callable[[], bool] = _es_terminal
    forma_rpc: str = FORMA_RPC_UNICO_OBJETO
    extras: dict[str, Any] = field(default_factory=dict)

    def cliente_moodle(self, config: Configuracion, alias: str) -> MoodleClient:
        credenciales = config.moodle(alias)
        return MoodleClient(
            alias,
            credenciales.url,
            credenciales.usuario,
            credenciales.password,
            transporte=self.transporte_moodle,
            dormir=self.dormir,
        )

    def cliente_supabase(self, config: Configuracion) -> SupabaseClient:
        return SupabaseClient(
            config.supabase(),
            transporte=self.transporte_supabase,
            dormir=self.dormir,
            forma_rpc=self.forma_rpc,
        )


def imprimir_json(datos: object) -> None:
    print(json.dumps(datos, ensure_ascii=False, indent=2))
