"""Resultado de una validación: errores con código estable, ruta (JSON Pointer) y mensaje."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class ErrorValidacion:
    codigo: str
    ruta: str
    mensaje: str
    keyword: str | None = None

    def como_dict(self) -> dict[str, str]:
        base = {"codigo": self.codigo, "ruta": self.ruta, "mensaje": self.mensaje}
        if self.keyword is not None:
            base["keyword"] = self.keyword
        return base


@dataclass(frozen=True)
class ResultadoValidacion:
    errores: list[ErrorValidacion] = field(default_factory=list)

    @property
    def valido(self) -> bool:
        return not self.errores

    @property
    def codigos(self) -> set[str]:
        return {error.codigo for error in self.errores}


def puntero(*partes: object) -> str:
    """JSON Pointer (RFC 6901) de una lista de claves e índices; vacío para la raíz."""
    return "".join("/" + str(parte).replace("~", "~0").replace("/", "~1") for parte in partes)
