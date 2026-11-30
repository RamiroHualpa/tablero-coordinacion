"""Armado de entornos de prueba completos (Moodle + Supabase simulados)."""

from __future__ import annotations

from conftest import entorno_de_prueba
from relevamiento.catalogo import DictadoCatalogo
from relevamiento.comandos.entorno import Entorno
from simulado import ServidorMoodle, ServidorSupabase, dictado_chico, servidor_curso_chico

APELLIDOS = ("Alumno", "Peña", "Catedra", "Docente Uno", "Tutor Tres")


def armar(
    rol: str = "tutor",
    dictados: list[DictadoCatalogo] | None = None,
    **cambios: object,
) -> tuple[Entorno, ServidorMoodle, ServidorSupabase]:
    moodle = servidor_curso_chico()
    supabase = ServidorSupabase(dictados if dictados is not None else [dictado_chico()], rol=rol)
    entorno = entorno_de_prueba(
        transporte_moodle=moodle.transporte(),
        transporte_supabase=supabase.transporte(),
        **cambios,
    )
    return entorno, moodle, supabase


def sin_apellidos(texto: str) -> bool:
    return not any(apellido in texto for apellido in APELLIDOS)
