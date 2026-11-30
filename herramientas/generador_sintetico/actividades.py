"""Plan de actividades de un dictado: tipos, títulos, vencimientos semanales y escalas."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .configuracion import BASE_CMID, Configuracion, Materia
from .tiempo import DIA, a_iso, ultimo_jueves_antes


@dataclass(frozen=True)
class Actividad:
    indice: int
    cmid: int
    tipo: str  # tp, parcial, recuperatorio, tpi, cuestionario, foro
    modulo: str  # assign, quiz, forum
    titulo: str
    seccion: str
    vence: int
    nota_max: int | None
    escala: dict[str, Any] | None
    obligatoria: bool

    def como_documento(self) -> dict[str, Any]:
        """La actividad tal como va en el snapshot."""
        return {
            "cmid": self.cmid,
            "modulo": self.modulo,
            "titulo": self.titulo,
            "seccion": self.seccion,
            "vence": a_iso(self.vence),
            "nota_max": self.nota_max,
            "escala": None
            if self.escala is None
            else {"nombre": self.escala["nombre"], "valores": list(self.escala["valores"])},
            "visible": True,
        }


ESCALA_INTEGRADOR = {"nombre": "Concepto", "valores": ["Desaprobado", "Aprobado", "Destacado"]}
OBLIGATORIAS = ("tp", "parcial", "tpi")
ASSIGN = ("tp", "parcial", "recuperatorio", "tpi")


def plan_tipos(cantidad: int) -> list[str]:
    """Tipo de cada actividad: ciclo TP, cuestionario, TP, foro con evaluaciones intercaladas."""
    tipos = [("tp", "cuestionario", "tp", "foro")[i % 4] for i in range(cantidad)]
    parcial_1 = int(0.36 * cantidad + 0.5)
    parcial_2 = int(0.72 * cantidad + 0.5)
    tipos[parcial_1] = "parcial"
    tipos[parcial_2] = "parcial"
    tipos[parcial_2 + 1] = "recuperatorio"
    tipos[parcial_2 + 2] = "tpi"
    return tipos


def construir_actividades(
    cfg: Configuracion, materia: Materia, corte_final: int, indice_dictado: int
) -> list[Actividad]:
    """Actividades con vencimientos los jueves a las 23:59 (`vencidas` vencen antes del corte)."""
    ultimo = ultimo_jueves_antes(corte_final)
    contadores = {"tp": 0, "cuestionario": 0, "foro": 0, "parcial": 0}
    actividades: list[Actividad] = []
    for indice, tipo in enumerate(plan_tipos(cfg.actividades)):
        seccion = f"Unidad {1 + indice * 8 // cfg.actividades}"
        nota_max: int | None = 100
        escala: dict[str, Any] | None = None
        modulo = "assign"
        if tipo == "tp":
            contadores["tp"] += 1
            numero = contadores["tp"]
            titulo = f"TP {numero}: {materia.temas[(numero - 1) % len(materia.temas)]}"
        elif tipo == "cuestionario":
            contadores["cuestionario"] += 1
            titulo, modulo, nota_max = f"Cuestionario {contadores['cuestionario']}", "quiz", 10
        elif tipo == "foro":
            contadores["foro"] += 1
            titulo, modulo, nota_max = f"Foro de consultas {contadores['foro']}", "forum", None
        elif tipo == "parcial":
            contadores["parcial"] += 1
            titulo, seccion = f"Parcial {contadores['parcial']}", "Evaluaciones"
        elif tipo == "recuperatorio":
            titulo, seccion = "Recuperatorio", "Evaluaciones"
        else:
            titulo, seccion = "Trabajo integrador", "Evaluaciones"
            escala, nota_max = ESCALA_INTEGRADOR, len(ESCALA_INTEGRADOR["valores"])
        actividades.append(
            Actividad(
                indice=indice,
                cmid=BASE_CMID + indice_dictado * 1000 + indice,
                tipo=tipo,
                modulo=modulo,
                titulo=titulo,
                seccion=seccion,
                vence=ultimo - 7 * DIA * (cfg.vencidas - 1 - indice),
                nota_max=nota_max,
                escala=escala,
                obligatoria=tipo in OBLIGATORIAS,
            )
        )
    return actividades
