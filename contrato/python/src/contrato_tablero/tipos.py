"""Tipos del snapshot `seguimiento.snapshot` v1, escritos a mano.

Una prueba (`tests/test_tipos.py`) compara sus claves y sus claves obligatorias con las del JSON
Schema, de modo que una propiedad nueva en el esquema que no figure acá hace fallar la prueba.
"""

from typing import Any, Literal, NotRequired, TypedDict

Extensiones = dict[str, dict[str, Any]]
Modo = Literal["tutor", "materia", "coordinacion"]
Modulo = Literal["assign", "quiz", "forum", "lesson", "workshop", "otro"]
RolDocente = Literal["tutor", "profesor", "coordinador", "otro"]
EstadoAcceso = Literal["registrado", "nunca", "sin_dato"]
Entrega = Literal["entregada", "borrador", "sin_entrega", "no_aplica"]
Correccion = Literal["corregida", "pendiente", "no_aplica"]


class Generado(TypedDict):
    en: str
    herramienta: str
    modo: Modo
    hash: str


class Campus(TypedDict):
    alias: str
    url: str


class Dictado(TypedDict):
    moodle_course_id: int
    nombre_curso: str
    materia_codigo: str
    periodo: str
    carrera_codigo: NotRequired[str]


class Escala(TypedDict):
    nombre: str
    valores: list[str]


class Actividad(TypedDict):
    cmid: int
    modulo: Modulo
    titulo: str
    seccion: str | None
    vence: str | None
    nota_max: float | None
    escala: Escala | None
    visible: bool


class Docente(TypedDict):
    moodle_user_id: int
    nombre: str
    rol: RolDocente


class Resultado(TypedDict):
    cmid: int
    entrega: Entrega
    entregada_en: str | None
    correccion: Correccion
    nota: float | None
    nota_texto: str | None
    calificada_en: str | None


class Alumno(TypedDict):
    moodle_user_id: int
    apellido: str
    nombres: str
    activo_en_moodle: bool
    acceso_materia: EstadoAcceso
    ultimo_acceso_materia: str | None
    acceso_campus: EstadoAcceso
    ultimo_acceso_campus: str | None
    resultados: list[Resultado]
    extensiones: NotRequired[Extensiones]


class Comision(TypedDict):
    moodle_group_id: int
    nombre: str
    docentes: list[Docente]
    alumnos: list[Alumno]


class SeguimientoSnapshot(TypedDict):
    contrato: Literal["seguimiento.snapshot"]
    version: str
    generado: Generado
    fecha_corte: str
    campus: Campus
    dictado: Dictado
    actividades: list[Actividad]
    comisiones: list[Comision]
    extensiones: NotRequired[Extensiones]
