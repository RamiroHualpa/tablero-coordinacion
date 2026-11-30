"""Avisos de una corrida: hallazgos que el informe muestra y que nunca se descartan en silencio."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Aviso:
    """Un hallazgo. Lleva solo códigos, ids de actividad o grupo y texto sin datos personales."""

    codigo: str
    mensaje: str
    cmid: int | None = None
    group_id: int | None = None

    def como_dict(self) -> dict[str, object]:
        salida: dict[str, object] = {"codigo": self.codigo, "mensaje": self.mensaje}
        if self.cmid is not None:
            salida["cmid"] = self.cmid
        if self.group_id is not None:
            salida["group_id"] = self.group_id
        return salida
