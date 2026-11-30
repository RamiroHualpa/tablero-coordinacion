"""Configuración de la carrera ficticia: campus, materias, dictados, comisiones y presets."""

from __future__ import annotations

from dataclasses import dataclass

from .tiempo import a_segundos

# Ids reservados: nunca coinciden con ids reales de Moodle por error de copiado.
BASE_ALUMNOS = 500_000
BASE_DOCENTES = 900_000
BASE_CURSOS = 9_000
BASE_GRUPOS = 90_000
BASE_CMID = 700_000

MAX_CAMPUS = 4
MAX_MATERIAS = 5
MAX_COMISIONES = 99
MAX_ALUMNOS = 99
MIN_ACTIVIDADES = 12
MIN_VENCIDAS = 8


@dataclass(frozen=True)
class Campus:
    indice: int
    alias: str
    url: str
    nombre: str


@dataclass(frozen=True)
class Materia:
    indice: int
    codigo: str
    nombre: str
    temas: tuple[str, ...]


PERFILES_VALIDOS = ("al_dia", "atrasado", "en_riesgo", "abandono", "baja")


@dataclass(frozen=True)
class Dictado:
    """Cantidad de comisiones de una materia en un campus (numeradas desde 1).

    `alumnos` (mínimo, máximo) y `perfiles` ((perfil, peso), …) son opcionales: si faltan rigen
    los de la configuración y los pesos por defecto del modelo. Sirven para calibrar un conjunto
    con cifras agregadas reales (tamaño de comisión y abandono distintos por materia) sin cambiar
    los conjuntos existentes.
    """

    campus: int
    materia: int
    comisiones: int
    alumnos: tuple[int, int] | None = None
    perfiles: tuple[tuple[str, float], ...] | None = None


@dataclass(frozen=True)
class Configuracion:
    nombre: str
    campus: tuple[Campus, ...]
    materias: tuple[Materia, ...]
    dictados: tuple[Dictado, ...]
    alumnos_min: int
    alumnos_max: int
    actividades: int
    vencidas: int
    carrera_codigo: str = "TUP"
    carrera_nombre: str = "Tecnicatura Universitaria en Programación (carrera ficticia)"
    periodo: str = "2026-2C"
    corte_final: str = "2026-11-20T10:00:00-03:00"
    # Fracción de la comisión que cursa también la materia vecina (misma numeración de comisión).
    fraccion_compartida: float = 0.34
    # Comisión (clave) cuya serie de cortes se escribe aparte en `serie/`, y su cantidad de cortes.
    serie_comision: str | None = None
    serie_cortes: int = 4
    # Días entre la entrega y la nota; cada comisión sortea uno de estos valores.
    demoras: tuple[int, ...] = (2, 4, 7)


def clave_comision(campus: Campus, materia: Materia, numero: int) -> str:
    return f"{campus.alias}-{materia.codigo.lower()}-c{numero}"


def indice_dictado(campus: Campus, materia: Materia) -> int:
    return campus.indice * 10 + materia.indice


def validar_configuracion(cfg: Configuracion) -> None:
    """Falla si la configuración rompe los rangos de ids reservados o las reglas del generador."""
    problemas: list[str] = []
    if not 1 <= len(cfg.campus) <= MAX_CAMPUS or [c.indice for c in cfg.campus] != list(
        range(len(cfg.campus))
    ):
        problemas.append(f"campus: hasta {MAX_CAMPUS}, con índices 0, 1, 2…")
    if not 2 <= len(cfg.materias) <= MAX_MATERIAS or [m.indice for m in cfg.materias] != list(
        range(len(cfg.materias))
    ):
        problemas.append(f"materias: de 2 a {MAX_MATERIAS}, con índices 0, 1, 2…")
    if not 1 <= cfg.alumnos_min <= cfg.alumnos_max <= MAX_ALUMNOS:
        problemas.append(f"alumnos: 1 <= min <= max <= {MAX_ALUMNOS}")
    if not cfg.actividades >= MIN_ACTIVIDADES or not MIN_VENCIDAS <= cfg.vencidas < cfg.actividades:
        problemas.append(
            f"actividades >= {MIN_ACTIVIDADES} y {MIN_VENCIDAS} <= vencidas < actividades"
        )
    if not 0.0 <= cfg.fraccion_compartida <= 0.45:
        problemas.append("fraccion_compartida entre 0 y 0.45")
    vistos: set[tuple[int, int]] = set()
    for dictado in cfg.dictados:
        if (dictado.campus, dictado.materia) in vistos:
            problemas.append(f"dictado repetido: {dictado}")
        vistos.add((dictado.campus, dictado.materia))
        if dictado.campus >= len(cfg.campus) or dictado.materia >= len(cfg.materias):
            problemas.append(f"dictado con campus o materia inexistente: {dictado}")
        if not 1 <= dictado.comisiones <= MAX_COMISIONES:
            problemas.append(f"comisiones del dictado fuera de rango: {dictado}")
        if (
            dictado.alumnos is not None
            and not 1 <= dictado.alumnos[0] <= dictado.alumnos[1] <= MAX_ALUMNOS
        ):
            problemas.append(f"alumnos del dictado: 1 <= min <= max <= {MAX_ALUMNOS}: {dictado}")
        if dictado.perfiles is not None and (
            any(nombre not in PERFILES_VALIDOS or peso < 0 for nombre, peso in dictado.perfiles)
            or abs(sum(peso for _, peso in dictado.perfiles) - 1.0) > 1e-9
        ):
            problemas.append(
                f"perfiles del dictado: nombres de {PERFILES_VALIDOS} y pesos que sumen 1: "
                f"{dictado}"
            )
    if not cfg.demoras or any(not 0 <= d <= 30 for d in cfg.demoras):
        problemas.append("demoras: al menos un valor, cada uno entre 0 y 30 días")
    try:
        a_segundos(cfg.corte_final)
    except ValueError:
        problemas.append("corte_final no es una fecha ISO 8601 con zona")
    if problemas:
        raise ValueError("Configuración inválida: " + "; ".join(problemas))


_CAMPUS = (
    Campus(0, "sede-a", "https://campus-a.example.edu", "Sede A"),
    Campus(1, "sede-b", "https://campus-b.example.edu", "Sede B"),
)

_MATERIAS = (
    Materia(
        0,
        "PROG1",
        "Programación I",
        (
            "Variables y tipos",
            "Condicionales",
            "Ciclos",
            "Funciones",
            "Listas",
            "Cadenas",
            "Archivos",
        ),
    ),
    Materia(
        1,
        "PROG2",
        "Programación II",
        (
            "Clases y objetos",
            "Encapsulamiento",
            "Herencia",
            "Colecciones",
            "Excepciones",
            "Genéricos",
        ),
    ),
    Materia(
        2,
        "PROG3",
        "Programación III",
        (
            "API REST",
            "Modelos y validación",
            "Persistencia",
            "Relaciones",
            "Autenticación",
            "Pruebas",
        ),
    ),
    Materia(
        3,
        "PROG4",
        "Programación IV",
        ("Componentes", "Estado", "Formularios", "Rutas", "Consumo de API", "Despliegue"),
    ),
)


def _dictados(cantidades: tuple[tuple[int, ...], ...]) -> tuple[Dictado, ...]:
    return tuple(
        Dictado(campus, materia, cantidad)
        for campus, fila in enumerate(cantidades)
        for materia, cantidad in enumerate(fila)
    )


# Conjunto por defecto (`chico`): 2 campus, 4 materias, de 2 a 3 comisiones, 12 a 16 alumnos y
# 14 actividades semanales (10 vencidas al corte): cabe en menos de 2 MiB.
CHICO = Configuracion(
    nombre="chico",
    campus=_CAMPUS,
    materias=_MATERIAS,
    dictados=_dictados(((3, 2, 3, 2), (2, 2, 2, 3))),
    alumnos_min=12,
    alumnos_max=16,
    actividades=14,
    vencidas=10,
    serie_comision="sede-a-prog1-c1",
    serie_cortes=4,
)

# Perfil `volumen`: 20 comisiones de 25 alumnos y 30 actividades (21 vencidas). No se versiona.
VOLUMEN = Configuracion(
    nombre="volumen",
    campus=_CAMPUS,
    materias=_MATERIAS,
    dictados=_dictados(((3, 3, 2, 2), (3, 3, 2, 2))),
    alumnos_min=25,
    alumnos_max=25,
    actividades=30,
    vencidas=21,
)

PRESETS: dict[str, Configuracion] = {CHICO.nombre: CHICO, VOLUMEN.nombre: VOLUMEN}
