"""Errores de la skill y su código de salida."""

from __future__ import annotations

CODIGO_OK = 0
CODIGO_USO = 1
CODIGO_RED = 2
CODIGO_INVALIDO = 3
CODIGO_RECHAZOS = 4


class ErrorRelevamiento(Exception):
    """Base de los errores que el comando traduce a un mensaje y un código de salida."""

    codigo_salida = CODIGO_USO


class ErrorUso(ErrorRelevamiento):
    """Combinación de opciones inválida o pedido fuera de alcance."""


class ErrorConfiguracion(ErrorRelevamiento):
    """Falta o no se puede usar la configuración local (`.env`, catálogo)."""


class ErrorMoodle(ErrorRelevamiento):
    """Fallo hablando con Moodle (red, token, excepción del servicio)."""

    codigo_salida = CODIGO_RED


class ErrorDeToken(ErrorMoodle):
    """Moodle no emitió el token. El mensaje es el motivo de Moodle, sin credenciales."""


class ErrorDeRed(ErrorMoodle):
    """Error de conexión o respuesta HTTP no recuperable tras los reintentos."""


class FuncionNoPermitida(ErrorMoodle):
    """Se pidió una función de Moodle fuera de la lista cerrada de lectura."""


class MoodleWSError(ErrorMoodle):
    """Excepción de negocio de un web service de Moodle."""

    def __init__(self, funcion: str, errorcode: str | None, mensaje: str | None) -> None:
        self.funcion = funcion
        self.errorcode = errorcode
        self.mensaje = mensaje or ""
        super().__init__(f"{funcion}: {errorcode} - {self.mensaje}")


class ErrorSupabase(ErrorRelevamiento):
    """Fallo de red o de servicio hablando con Supabase."""

    codigo_salida = CODIGO_RED


class ErrorCredencialesSupabase(ErrorRelevamiento):
    """El login de Supabase fue rechazado."""

    codigo_salida = CODIGO_USO
