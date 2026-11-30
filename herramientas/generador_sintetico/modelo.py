"""Modelo de la cohorte ficticia: personas, perfiles, trayectorias y accesos.

Todo se decide UNA vez y por entidad (con una subsemilla propia): la trayectoria de un alumno no
depende de los demás ni del corte. Un corte solo REVELA lo que ya ocurrió hasta su fecha;
por eso los cortes encadenados son coherentes por construcción: lo entregado no desaparece,
una nota pasa de pendiente a corregida cuando llega su `calificada_en` y los accesos solo avanzan.
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

from .actividades import ASSIGN, Actividad, construir_actividades
from .azar import Azar
from .configuracion import (
    BASE_ALUMNOS,
    BASE_CURSOS,
    BASE_DOCENTES,
    BASE_GRUPOS,
    Campus,
    Configuracion,
    Materia,
    clave_comision,
    indice_dictado,
    validar_configuracion,
)
from .nombres import APELLIDOS, NOMBRES
from .tiempo import DIA, a_iso, a_segundos

HORA = 3600

PERFILES: tuple[tuple[str, float], ...] = (
    ("al_dia", 0.55),
    ("atrasado", 0.20),
    ("en_riesgo", 0.15),
    ("abandono", 0.08),
    ("baja", 0.02),
)
P_NUNCA = {"abandono": 0.35, "baja": 0.5}
P_SIN_DATO_MATERIA = 0.05
P_SIN_DATO_CAMPUS = 0.04
P_GIRO = 0.5
HABILIDAD = {
    "al_dia": (62.0, 98.0),
    "atrasado": (50.0, 90.0),
    "en_riesgo": (25.0, 72.0),
    "abandono": (25.0, 65.0),
    "baja": (25.0, 65.0),
}
# (probabilidad de entrega tardía, adelanto máximo en días, atraso máximo en días)
TIEMPOS = {
    "al_dia": (0.12, 4.5, 1.5),
    "atrasado": (0.35, 4.0, 4.0),
    "en_riesgo": (0.5, 3.0, 5.0),
    "abandono": (0.3, 4.0, 2.0),
    "baja": (0.3, 4.0, 2.0),
}
# (probabilidad de cuestionario, de foro y de entrega adelantada de una actividad aún no vencida)
OPCIONALES = {
    "al_dia": (0.9, 0.75, 0.25),
    "atrasado": (0.7, 0.55, 0.1),
    "en_riesgo": (0.5, 0.35, 0.0),
    "abandono": (0.5, 0.3, 0.0),
    "baja": (0.5, 0.3, 0.0),
}


@dataclass(frozen=True)
class Persona:
    """Una persona de un campus; puede cursar dos materias vecinas (mismo `moodle_user_id`)."""

    campus: int
    clave: str
    cn: int
    materias: tuple[int, ...]
    moodle_user_id: int
    apellido: str
    nombres: str
    perfil: str
    giro: bool


@dataclass(frozen=True)
class Entrega:
    t: int
    t_calif: int | None
    nota: float | int | None


@dataclass
class Trayectoria:
    activo: bool
    nunca: bool
    sin_dato: bool
    accesos: list[int]
    entregas: dict[int, Entrega]
    borradores: frozenset[int]
    no_aplica: frozenset[int]
    primera_falta: int | None = None  # vencimiento de la primera obligatoria sin entregar
    ultimo_acceso: int | None = None


@dataclass
class AccesoCampus:
    nunca: bool
    sin_dato: bool
    sesiones: list[int] = field(default_factory=list)


class Mundo:
    """La carrera ficticia completa para una configuración y una semilla."""

    def __init__(self, cfg: Configuracion, semilla: int) -> None:
        validar_configuracion(cfg)
        self.cfg = cfg
        self.semilla = semilla
        self.corte_final = a_segundos(cfg.corte_final)
        self._campus = {c.indice: c for c in cfg.campus}
        self._materias = {m.indice: m for m in cfg.materias}
        self._dictados = {(d.campus, d.materia): d for d in cfg.dictados}
        self.actividades: dict[tuple[int, int], list[Actividad]] = {}
        for campus, materia in ((c.indice, m.indice) for c in cfg.campus for m in cfg.materias):
            self.actividades[(campus, materia)] = construir_actividades(
                cfg,
                self._materias[materia],
                self.corte_final,
                indice_dictado(self._campus[campus], self._materias[materia]),
            )
        self._personas: dict[tuple[int, str], Persona] = {}
        self._trayectorias: dict[tuple[int, str, int], Trayectoria] = {}
        self._campus_acceso: dict[tuple[int, str], AccesoCampus] = {}

    # --- estructura -------------------------------------------------------------------------

    def existe(self, campus: int, materia: int, numero: int) -> bool:
        """Si la comisión `numero` del dictado existe en la configuración."""
        dictado = self._dictados.get((campus, materia))
        return dictado is not None and numero <= dictado.comisiones

    def comisiones(self) -> Iterator[tuple[int, int, int]]:
        """(campus, materia, número de comisión) en orden estable."""
        for (campus, materia), dictado in sorted(self._dictados.items()):
            for numero in range(1, dictado.comisiones + 1):
                yield campus, materia, numero

    def clave(self, campus: int, materia: int, numero: int) -> str:
        return clave_comision(self._campus[campus], self._materias[materia], numero)

    def campus_de(self, indice: int) -> Campus:
        return self._campus[indice]

    def materia_de(self, indice: int) -> Materia:
        return self._materias[indice]

    def id_curso(self, campus: int, materia: int) -> int:
        return BASE_CURSOS + indice_dictado(self._campus[campus], self._materias[materia])

    def id_grupo(self, campus: int, materia: int, numero: int) -> int:
        indice = indice_dictado(self._campus[campus], self._materias[materia])
        return BASE_GRUPOS + indice * 100 + numero

    def id_docente(self, campus: int, materia: int, numero: int | None) -> int:
        """Id del tutor de la comisión `numero`, o del profesor del dictado si es `None`."""
        return (
            BASE_DOCENTES + campus * 10_000 + materia * 1000 + (500 if numero is None else numero)
        )

    def tamano(self, campus: int, materia: int, numero: int) -> int:
        azar = Azar(self.semilla, f"tamano/{campus}/{materia}/{numero}")
        dictado = self._dictados.get((campus, materia))
        rango = dictado.alumnos if dictado is not None else None
        minimo, maximo = (
            rango if rango is not None else (self.cfg.alumnos_min, self.cfg.alumnos_max)
        )
        return azar.entero(minimo, maximo)

    def _compartidos(self, campus: int, par: int, numero: int) -> int:
        """Alumnos que cursan a la vez las materias `par` y `par + 1` en la comisión `numero`."""
        menor = min(self.tamano(campus, par, numero), self.tamano(campus, par + 1, numero))
        return int(self.cfg.fraccion_compartida * menor + 0.5)

    def _persona(self, campus: int, tipo: str, a: int, numero: int, k: int) -> Persona:
        clave = f"{tipo}{a}-{numero}-{k}"
        existente = self._personas.get((campus, clave))
        if existente is not None:
            return existente
        azar = Azar(self.semilla, f"persona/{campus}/{clave}")
        apellido = azar.elegir(APELLIDOS)
        nombres = azar.elegir(NOMBRES)
        if azar.probabilidad(0.35):
            nombres = f"{nombres} {azar.elegir(NOMBRES)}"
        sorteo = azar.azar()
        # Pesos del dictado de la primera materia de la persona, o los por defecto.
        dictado = self._dictados.get((campus, a))
        pesos = (
            dictado.perfiles if dictado is not None and dictado.perfiles is not None else PERFILES
        )
        perfil = pesos[-1][0]
        acumulado = 0.0
        for nombre, peso in pesos:
            acumulado += peso
            if sorteo < acumulado:
                perfil = nombre
                break
        giro = perfil == "en_riesgo" and azar.probabilidad(P_GIRO)
        desplazamiento = ((a * 100 + numero - 1) * 100 + k) + (0 if tipo == "x" else 50_000)
        persona = Persona(
            campus=campus,
            clave=clave,
            cn=numero,
            materias=(a,) if tipo == "x" else (a, a + 1),
            moodle_user_id=BASE_ALUMNOS + campus * 100_000 + desplazamiento,
            apellido=apellido,
            nombres=nombres,
            perfil=perfil,
            giro=giro,
        )
        self._personas[(campus, clave)] = persona
        return persona

    def roster(self, campus: int, materia: int, numero: int) -> list[Persona]:
        """Alumnos de una comisión, ordenados como los listaría Moodle (apellido, nombres, id)."""
        total = self.tamano(campus, materia, numero)
        previos = self._compartidos(campus, materia - 1, numero) if materia >= 1 else 0
        siguientes = (
            self._compartidos(campus, materia, numero) if materia + 1 in self._materias else 0
        )
        personas = [self._persona(campus, "c", materia - 1, numero, t) for t in range(previos)]
        personas += [self._persona(campus, "c", materia, numero, t) for t in range(siguientes)]
        personas += [
            self._persona(campus, "x", materia, numero, j)
            for j in range(total - previos - siguientes)
        ]
        return sorted(personas, key=lambda p: (p.apellido, p.nombres, p.moodle_user_id))

    def docentes(self, campus: int, materia: int, numero: int) -> list[dict[str, Any]]:
        tutor = Azar(self.semilla, f"docente/{campus}/{materia}/{numero}")
        profesor = Azar(self.semilla, f"docente/{campus}/{materia}/profesor")
        return [
            {
                "moodle_user_id": self.id_docente(campus, materia, numero),
                "nombre": f"{tutor.elegir(APELLIDOS)}, {tutor.elegir(NOMBRES)}",
                "rol": "tutor",
            },
            {
                "moodle_user_id": self.id_docente(campus, materia, None),
                "nombre": f"{profesor.elegir(APELLIDOS)}, {profesor.elegir(NOMBRES)}",
                "rol": "profesor",
            },
        ]

    # --- trayectorias -----------------------------------------------------------------------

    def trayectoria(self, persona: Persona, materia: int) -> Trayectoria:
        clave = (persona.campus, persona.clave, materia)
        if clave not in self._trayectorias:
            self._trayectorias[clave] = self._construir_trayectoria(persona, materia)
        return self._trayectorias[clave]

    def _demora_correccion(self, campus: int, materia: int, numero: int) -> int:
        azar = Azar(self.semilla, f"demora/{campus}/{materia}/{numero}")
        return self.cfg.demoras[azar.entero(0, len(self.cfg.demoras) - 1)]

    def _hora_entrega(
        self, azar: Azar, a: Actividad, tarde: float, adelanto: float, atraso: float
    ) -> int:
        if azar.probabilidad(tarde):
            t = a.vence + int(azar.uniforme(0.1, atraso) * DIA)
        else:
            t = a.vence - int(azar.uniforme(0.05, adelanto) * DIA)
        return min(t, self.corte_final - 2 * HORA)

    def _sesiones(
        self, azar: Azar, fin: int, inicio: int, gap_min: float, gap_max: float
    ) -> list[int]:
        """Sesiones hacia atrás desde `fin`, con saltos de `gap_min` a `gap_max` días."""
        sesiones = [fin]
        t = fin
        while True:
            t -= int(azar.uniforme(gap_min, gap_max) * DIA)
            if t <= inicio:
                return sesiones
            sesiones.append(t)

    def _nota(self, azar: Azar, a: Actividad, habilidad: float) -> float | int | None:
        if a.modulo == "forum":
            return None
        base = min(100.0, max(0.0, habilidad + azar.uniforme(-12.0, 12.0)))
        if a.escala is not None:
            return 1 if base < 55 else (2 if base < 85 else 3)
        if a.modulo == "quiz":
            valor = round(base / 10 * 2) / 2
            return int(valor) if valor.is_integer() else valor
        return int(base)

    def _faltantes(self, p: Persona, azar: Azar, vob: list[Actividad]) -> set[int]:
        """Obligatorias vencidas que el alumno no entrega, según su perfil."""
        m = len(vob)
        faltan: set[int] = set()
        if p.perfil == "atrasado":
            faltan.add(vob[azar.entero(0, m - 1)].indice)
        elif p.perfil == "en_riesgo":
            if p.giro:
                k = azar.entero(2, min(3, m - 1))
                faltan.update(a.indice for a in vob[m - k :])
            else:
                for posicion, a in enumerate(vob):
                    if azar.probabilidad(0.2 + 0.6 * posicion / (m - 1)):
                        faltan.add(a.indice)
                for a in reversed(vob):
                    if len(faltan) >= 2:
                        break
                    faltan.add(a.indice)
        return faltan

    def _construir_trayectoria(self, p: Persona, materia: int) -> Trayectoria:
        F = self.corte_final
        acts = self.actividades[(p.campus, materia)]
        azar = Azar(self.semilla, f"trayectoria/{p.campus}/{p.clave}/{materia}")
        inicio = acts[0].vence - 21 * DIA
        perfil = p.perfil
        activo = perfil != "baja"
        if perfil in P_NUNCA and azar.probabilidad(P_NUNCA[perfil]):
            return Trayectoria(activo, True, False, [], {}, frozenset(), frozenset())

        vob = [a for a in acts if a.obligatoria and a.vence <= F]
        faltan = self._faltantes(p, azar, vob)
        corte_prefijo = len(acts)  # abandono y baja solo actúan antes de este índice
        if perfil in ("abandono", "baja"):
            limite = F - int(24.5 * DIA)
            corte_prefijo = azar.entero(0, sum(1 for a in acts if a.vence <= limite))

        tarde, adelanto, atraso = TIEMPOS[perfil]
        if p.giro:
            tarde = 0.0
        p_cuestionario, p_foro, p_adelantada = OPCIONALES[perfil]

        horas: dict[int, int] = {}
        no_aplica: set[int] = set()
        for a in acts:
            if a.tipo == "recuperatorio" and perfil == "al_dia":
                no_aplica.add(a.indice)
                continue
            if a.indice >= corte_prefijo:
                continue
            sorteo = azar.azar()
            if a.vence > F:
                entrega = sorteo < p_adelantada
            elif a.obligatoria:
                entrega = a.indice not in faltan and (
                    perfil not in ("abandono", "baja") or sorteo < 0.85
                )
            elif a.tipo == "cuestionario":
                entrega = sorteo < p_cuestionario
            elif a.tipo == "foro":
                entrega = sorteo < p_foro
            else:  # recuperatorio
                entrega = sorteo < 0.3
            if entrega and a.vence <= F:
                horas[a.indice] = self._hora_entrega(azar, a, tarde, adelanto, atraso)
            elif entrega:  # entrega adelantada de una actividad que todavía no venció
                t = a.vence - int(azar.uniforme(0.05, adelanto) * DIA)
                if t <= F - 2 * HORA:
                    horas[a.indice] = t

        # Acceso final a la materia: sin haber entrado no se puede haber entregado nada.
        ultima_entrega = max(horas.values(), default=inicio)
        if perfil == "al_dia":
            fin = max(F - int(azar.uniforme(0.15, 6.5) * DIA), ultima_entrega + 600)
            saltos = (1.0, 5.5)
        elif perfil == "atrasado":
            fin = max(F - int(azar.uniforme(1.0, 13.0) * DIA), ultima_entrega + 600)
            saltos = (1.5, 7.0)
        elif perfil == "en_riesgo":
            fin = F - int(azar.uniforme(8.2, 20.5) * DIA)
            for indice in [i for i, t in horas.items() if t > fin - 600]:
                del horas[indice]
            saltos = (1.0, 5.5) if p.giro else (2.0, 9.0)
        else:
            if horas:
                fin = min(ultima_entrega + int(azar.uniforme(0.0, 1.0) * DIA), F - 22 * DIA)
            else:
                fin = F - int(azar.uniforme(22.5, 50.0) * DIA)
            saltos = (3.0, 10.0)
        fin = max(fin, inicio + HORA)
        sesiones = self._sesiones(azar, fin, inicio, saltos[0], saltos[1])
        sesiones.extend(t - int(azar.uniforme(300, HORA)) for t in horas.values())
        accesos = sorted({s for s in sesiones if s > inicio})

        habilidad = azar.uniforme(*HABILIDAD[perfil])
        demora = self._demora_correccion(p.campus, materia, p.cn)
        entregas: dict[int, Entrega] = {}
        for a in acts:
            if a.indice not in horas:
                continue
            t = horas[a.indice]
            nota = self._nota(azar, a, habilidad)
            if a.modulo == "forum":
                t_calif = None
            elif a.modulo == "quiz":
                t_calif = t + int(azar.uniforme(60, 1800))
            else:
                t_calif = t + int(azar.uniforme(0.5, 1.5) * demora * DIA)
            entregas[a.indice] = Entrega(t, t_calif, nota)

        borradores = frozenset(
            a.indice
            for a in acts
            if a.tipo in ASSIGN
            and a.indice not in entregas
            and a.indice not in no_aplica
            and a.vence - 3 * DIA <= F
            and azar.probabilidad(0.07)
        )
        sin_dato = perfil != "al_dia" and azar.probabilidad(P_SIN_DATO_MATERIA)
        faltantes = [a.vence for a in vob if a.indice not in entregas]
        return Trayectoria(
            activo=activo,
            nunca=False,
            sin_dato=sin_dato,
            accesos=accesos,
            entregas=entregas,
            borradores=borradores,
            no_aplica=frozenset(no_aplica),
            primera_falta=min(faltantes) if faltantes else None,
            ultimo_acceso=accesos[-1],
        )

    def _acceso_campus(self, p: Persona) -> AccesoCampus:
        existente = self._campus_acceso.get((p.campus, p.clave))
        if existente is not None:
            return existente
        F = self.corte_final
        azar = Azar(self.semilla, f"campus/{p.campus}/{p.clave}")
        ultimos = [
            ultimo
            for m in p.materias
            if (ultimo := self.trayectoria(p, m).ultimo_acceso) is not None
        ]
        inicio = min(self.actividades[(p.campus, m)][0].vence for m in p.materias) - 21 * DIA
        sin_dato = azar.probabilidad(P_SIN_DATO_CAMPUS)
        resultado: AccesoCampus
        if not ultimos:
            if azar.probabilidad(0.6):
                resultado = AccesoCampus(True, False)
                self._campus_acceso[(p.campus, p.clave)] = resultado
                return resultado
            fin = F - int(azar.uniforme(25.0, 70.0) * DIA)
        else:
            ultimo = max(ultimos)
            fin = {
                "al_dia": F - int(azar.uniforme(0.05, 3.0) * DIA),
                "atrasado": F - int(azar.uniforme(0.5, 12.0) * DIA),
                "en_riesgo": F - int(azar.uniforme(4.0, 20.5) * DIA),
                "abandono": min(F - 15 * DIA, ultimo + int(azar.uniforme(0.0, 10.0) * DIA)),
                "baja": min(F - 15 * DIA, ultimo + int(azar.uniforme(0.0, 3.0) * DIA)),
            }[p.perfil]
        fin = max(fin, inicio + HORA)
        sesiones = [s for s in self._sesiones(azar, fin, inicio, 3.0, 12.0) if s > inicio]
        resultado = AccesoCampus(False, sin_dato, sorted(sesiones))
        self._campus_acceso[(p.campus, p.clave)] = resultado
        return resultado

    # --- lo observable en un corte -------------------------------------------------------------

    def acceso_materia(self, p: Persona, materia: int, corte: int) -> tuple[str, str | None]:
        tray = self.trayectoria(p, materia)
        if tray.sin_dato:
            return "sin_dato", None
        visibles = [s for s in tray.accesos if s <= corte]
        if not visibles:
            return "nunca", None
        return "registrado", a_iso(visibles[-1])

    def acceso_campus(self, p: Persona, corte: int) -> tuple[str, str | None]:
        extra = self._acceso_campus(p)
        if extra.nunca:
            return "nunca", None
        if extra.sin_dato:
            return "sin_dato", None
        visibles = [s for s in extra.sesiones if s <= corte]
        for m in p.materias:
            visibles.extend(s for s in self.trayectoria(p, m).accesos if s <= corte)
        if not visibles:
            return "nunca", None
        return "registrado", a_iso(max(visibles))

    def al_dia_hasta(self, p: Persona) -> int | None:
        """Hasta cuándo se comporta como `al_dia` un alumno `en_riesgo` con giro (si lo tiene)."""
        if not p.giro:
            return None
        limites = []
        for m in p.materias:
            tray = self.trayectoria(p, m)
            if tray.primera_falta is not None and tray.ultimo_acceso is not None:
                limites.append(min(tray.primera_falta, tray.ultimo_acceso))
        return min(limites) if limites else None

    def resultado(self, a: Actividad, tray: Trayectoria, corte: int) -> dict[str, Any]:
        """El resultado de un alumno en una actividad, tal como se vería en el corte."""
        resultado: dict[str, Any] = {
            "cmid": a.cmid,
            "entrega": "sin_entrega",
            "entregada_en": None,
            "correccion": "no_aplica" if a.modulo == "forum" else "pendiente",
            "nota": None,
            "nota_texto": None,
            "calificada_en": None,
        }
        if a.indice in tray.no_aplica:
            resultado["entrega"] = "no_aplica"
            resultado["correccion"] = "no_aplica"
            return resultado
        entrega = tray.entregas.get(a.indice)
        if entrega is None or entrega.t > corte:
            if a.indice in tray.borradores and corte >= a.vence - 3 * DIA:
                resultado["entrega"] = "borrador"
            return resultado
        resultado["entrega"] = "entregada"
        resultado["entregada_en"] = a_iso(entrega.t)
        if entrega.t_calif is not None and entrega.t_calif <= corte and entrega.nota is not None:
            resultado["correccion"] = "corregida"
            resultado["nota"] = entrega.nota
            resultado["calificada_en"] = a_iso(entrega.t_calif)
            if a.escala is not None:
                resultado["nota_texto"] = a.escala["valores"][int(entrega.nota) - 1]
            else:
                resultado["nota_texto"] = f"{entrega.nota:.2f}".replace(".", ",")
        return resultado
