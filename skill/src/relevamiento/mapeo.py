"""Mapeo de lo leído de Moodle al contrato `seguimiento.snapshot` v1.

Todo este módulo es puro: recibe las respuestas ya leídas (padrón, estructura, entregas, notas) y
devuelve el snapshot y los avisos. Así cada regla del campus se prueba sin transporte.

Reglas que no deben perderse (heredadas de tup-campus-navigator):
- Solo `status == "submitted"` es una entrega; `new` es «abrió y no entregó».
- La corrección se decide por `gradingstatus`, no por la existencia de una fila de nota.
- El `-1` es «sin calificar», nunca una nota.
- Las escalas se leen por texto y la posición se informa tal cual (pueden estar invertidas).
- `lastcourseaccess` (materia) y `lastaccess` (campus) son relojes distintos, con tres estados.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from contrato_tablero import calcular_hash

from relevamiento.avisos import Aviso
from relevamiento.errores import ErrorMoodle
from relevamiento.moodle.calificador import Calificador, NotaItem
from relevamiento.moodle.entregas import Calificacion, Entrega
from relevamiento.moodle.escalas import armar as armar_escala
from relevamiento.moodle.estructura import ModuloCurso
from relevamiento.moodle.padron import AlumnoPadron, DocentePadron, EleccionDeTutor, Padron
from relevamiento.util import a_entero, a_iso, iso, limpiar_texto, recortar, redondear_nota

VERSION_CONTRATO = "1.0.0"
ESTADOS_CORREGIDA = frozenset({"graded", "released"})


class ErrorPermisos(ErrorMoodle):
    """El campo `lastcourseaccess` falta en toda la comisión: permisos insuficientes."""


@dataclass(frozen=True)
class ContextoDictado:
    campus_alias: str
    campus_url: str
    course_id: int
    nombre_curso: str
    materia_codigo: str
    periodo: str
    carrera_codigo: str | None
    modo: str
    herramienta: str
    fecha_corte: datetime
    incluidas: frozenset[int]  # cmids con datos reales (catálogo: incluida = true)
    catalogadas: frozenset[int]  # cmids que el catálogo conoce


@dataclass
class ActividadesDelDictado:
    actividades: list[dict[str, Any]]
    por_cmid: dict[int, ModuloCurso]
    escala_por_cmid: dict[int, dict[str, Any] | None]
    avisos: list[Aviso] = field(default_factory=list)
    observadas: dict[int, dict[int, str]] = field(default_factory=dict)  # scaleid -> {pos: texto}


@dataclass
class DatosComision:
    group_id: int
    nombre: str
    padron: Padron
    eleccion: EleccionDeTutor
    calificador: Calificador
    entregas: Mapping[int, Mapping[int, Entrega]]
    calificaciones: Mapping[int, Mapping[int, Calificacion]]


@dataclass
class ResumenComision:
    alumnos: int = 0
    docentes: int = 0
    actividades_incluidas: int = 0
    entregadas: int = 0
    pendientes_de_correccion: int = 0
    calificadas_sin_nota: int = 0

    def como_dict(self) -> dict[str, int]:
        return dict(self.__dict__)


@dataclass
class SnapshotArmado:
    documento: dict[str, Any]
    avisos: list[Aviso]
    resumen: ResumenComision


# -- actividades -----------------------------------------------------------------------------


def _titulo(modulo: ModuloCurso) -> str:
    return recortar(modulo.titulo, 300) or f"Actividad {modulo.cmid}"


def construir_actividades(
    contexto: ContextoDictado,
    modulos: Sequence[ModuloCurso],
    calificadores: Sequence[Calificador],
    escalas_guardadas: Mapping[str, Mapping[str, str]],
) -> ActividadesDelDictado:
    """Actividades del curso (iguales para todas las comisiones de la corrida)."""
    cmids_con_nota: set[int] = set()
    maximos: dict[int, float] = {}
    for calificador in calificadores:
        cmids_con_nota |= calificador.cmids
        for cmid, maximo in calificador.maximos.items():
            if maximo is not None and maximo > 0 and cmid not in maximos:
                maximos[cmid] = maximo
    vistos: set[int] = set()
    elegidos: list[ModuloCurso] = []
    for modulo in modulos:
        if modulo.cmid in vistos:
            continue
        if modulo.es_tarea or modulo.cmid in cmids_con_nota:
            vistos.add(modulo.cmid)
            elegidos.append(modulo)
    resultado = ActividadesDelDictado([], {m.cmid: m for m in elegidos}, {})
    avisos = resultado.avisos

    # Parejas (posición, texto) observadas en cualquier alumno, por escala.
    observadas = resultado.observadas
    scaleid_de: dict[int, int] = {}
    for modulo in elegidos:
        grado = a_entero(modulo.grade) if modulo.es_tarea else None
        if grado is not None and grado < 0:
            scaleid_de[modulo.cmid] = -grado
    for calificador in calificadores:
        for notas in calificador.por_usuario.values():
            for cmid, nota in notas.items():
                scaleid = scaleid_de.get(cmid)
                if scaleid is None or nota.crudo is None or not nota.texto:
                    continue
                if float(nota.crudo).is_integer():
                    observadas.setdefault(scaleid, {}).setdefault(
                        int(nota.crudo), recortar(nota.texto, 100)
                    )

    for modulo in elegidos:
        nota_max: int | float | None = None
        escala: dict[str, Any] | None = None
        if modulo.es_tarea:
            grado = a_entero(modulo.grade)
            if grado is None:
                avisos.append(
                    Aviso(
                        "tipo_de_nota_ilegible",
                        "no se pudo leer el tipo de nota de la tarea: nota_max y escala quedan "
                        "vacíos",
                        cmid=modulo.cmid,
                    )
                )
            elif grado > 0:
                nota_max = grado
            elif grado < 0:
                scaleid = -grado
                maximo = maximos.get(modulo.cmid)
                armada = armar_escala(
                    scaleid,
                    int(maximo) if maximo else None,
                    observadas.get(scaleid, {}),
                    escalas_guardadas.get(str(scaleid), {}),
                )
                nota_max = len(armada.valores)
                escala = {"nombre": armada.nombre, "valores": armada.valores}
                if armada.faltantes:
                    avisos.append(
                        Aviso(
                            "escala_incompleta",
                            f"la escala {scaleid} no tiene texto observado para las posiciones "
                            f"{', '.join(str(p) for p in armada.faltantes)}: figuran "
                            "como «Valor N»",
                            cmid=modulo.cmid,
                        )
                    )
        elif modulo.cmid in maximos:
            nota_max = redondear_nota(maximos[modulo.cmid])
        resultado.escala_por_cmid[modulo.cmid] = escala
        resultado.actividades.append(
            {
                "cmid": modulo.cmid,
                "modulo": modulo.modulo_contrato,
                "titulo": _titulo(modulo),
                "seccion": recortar(modulo.seccion, 200) if modulo.seccion else None,
                "vence": a_iso(modulo.vence),
                "nota_max": nota_max,
                "escala": escala,
                "visible": modulo.visible,
            }
        )
    for modulo in elegidos:
        if modulo.cmid not in contexto.catalogadas:
            avisos.append(
                Aviso(
                    "actividad_sin_catalogar",
                    f"sin catalogar: sin resultados hasta que coordinación la incluya "
                    f"({_titulo(modulo)})",
                    cmid=modulo.cmid,
                )
            )
    for cmid in sorted(contexto.incluidas - resultado.por_cmid.keys()):
        avisos.append(
            Aviso(
                "actividad_catalogada_inexistente",
                "el catálogo incluye una actividad que el curso ya no tiene: se omite",
                cmid=cmid,
            )
        )
    if not contexto.incluidas:
        avisos.append(
            Aviso(
                "catalogo_sin_actividades",
                "el catálogo no incluye actividades: clasificalas en el tablero",
            )
        )
    return resultado


# -- resultados ------------------------------------------------------------------------------

_NO_APLICA: dict[str, Any] = {
    "entrega": "no_aplica",
    "entregada_en": None,
    "correccion": "no_aplica",
    "nota": None,
    "nota_texto": None,
    "calificada_en": None,
}


@dataclass
class _Contadores:
    sin_gradingstatus: dict[int, int] = field(default_factory=lambda: defaultdict(int))
    escala_sin_texto: dict[int, int] = field(default_factory=lambda: defaultdict(int))
    nota_de_escala_ilegible: dict[int, int] = field(default_factory=lambda: defaultdict(int))
    calificadas_sin_nota: int = 0
    entregadas: int = 0
    pendientes: int = 0


def _nota(
    item: NotaItem | None, escala: Mapping[str, Any] | None, cmid: int, cont: _Contadores
) -> tuple[int | float | None, str | None]:
    """(nota, texto) de una columna del calificador; la posición de una escala va tal cual."""
    if item is None or item.crudo is None:
        return None, None
    if escala is not None:
        if not float(item.crudo).is_integer():
            cont.nota_de_escala_ilegible[cmid] += 1
            return None, None
        texto = recortar(item.texto, 100) if item.texto else None
        if texto is None:
            cont.escala_sin_texto[cmid] += 1
        return int(item.crudo), texto
    texto = recortar(item.texto, 100) if item.texto else None
    return redondear_nota(item.crudo), texto


def _instante_de_calificacion(
    item: NotaItem | None, calificacion: Calificacion | None
) -> str | None:
    marcas = [
        m
        for m in (
            calificacion.modificada if calificacion else None,
            item.calificada if item else None,
        )
        if m
    ]
    return a_iso(max(marcas)) if marcas else None


def resultado_de_tarea(
    cmid: int,
    escala: Mapping[str, Any] | None,
    entrega: Entrega | None,
    calificacion: Calificacion | None,
    item: NotaItem | None,
    cont: _Contadores,
) -> dict[str, Any]:
    nota, texto = _nota(item, escala, cmid, cont)
    estado = entrega.estado if entrega else ""
    if estado == "submitted":
        tipo_entrega = "entregada"
    elif estado == "draft":
        tipo_entrega = "borrador"
    else:
        tipo_entrega = "sin_entrega"  # new, reopened o sin registro
    fila: dict[str, Any] = {"cmid": cmid, **_NO_APLICA}
    fila["entrega"] = tipo_entrega
    if tipo_entrega == "entregada":
        cont.entregadas += 1
        assert entrega is not None
        fila["entregada_en"] = a_iso(entrega.modificada)
        situacion = entrega.estado_de_calificacion
        if situacion is None:
            cont.sin_gradingstatus[cmid] += 1
            fila["correccion"] = "pendiente"
        elif situacion in ESTADOS_CORREGIDA:
            if nota is None:
                cont.calificadas_sin_nota += 1
                fila["correccion"] = "pendiente"
            else:
                fila.update(
                    correccion="corregida",
                    nota=nota,
                    nota_texto=texto,
                    calificada_en=_instante_de_calificacion(item, calificacion),
                )
        else:
            fila["correccion"] = "pendiente"
        if fila["correccion"] == "pendiente":
            cont.pendientes += 1
    elif nota is not None:
        # Nota sin entrega (o con borrador): el docente calificó igual.
        fila.update(
            correccion="corregida",
            nota=nota,
            nota_texto=texto,
            calificada_en=_instante_de_calificacion(item, calificacion),
        )
    return fila


def resultado_de_actividad(cmid: int, item: NotaItem | None, cont: _Contadores) -> dict[str, Any]:
    """Actividad que no es tarea: con nota (incluido el 0) es entregada y corregida."""
    nota, texto = _nota(item, None, cmid, cont)
    fila: dict[str, Any] = {"cmid": cmid, **_NO_APLICA}
    if nota is not None:
        fila.update(
            entrega="entregada",
            correccion="corregida",
            nota=nota,
            nota_texto=texto,
            calificada_en=a_iso(item.calificada) if item else None,
        )
    else:
        fila["entrega"] = "sin_entrega"
    return fila


# -- snapshot --------------------------------------------------------------------------------


def _acceso(marca: int | None) -> tuple[str, str | None]:
    if marca is None:
        return "sin_dato", None
    if marca <= 0:
        return "nunca", None
    return "registrado", a_iso(marca)


def _nombre_persona(valor: str, respaldo: str) -> str:
    return recortar(limpiar_texto(valor), 120) or respaldo


def _alumno(
    alumno: AlumnoPadron,
    actividades: ActividadesDelDictado,
    incluidas: frozenset[int],
    datos: DatosComision,
    cont: _Contadores,
) -> dict[str, Any]:
    estado_materia, fecha_materia = _acceso(alumno.acceso_materia)
    estado_campus, fecha_campus = _acceso(alumno.acceso_campus)
    notas = datos.calificador.por_usuario.get(alumno.moodle_user_id, {})
    resultados: list[dict[str, Any]] = []
    for cmid in sorted(actividades.por_cmid):
        if cmid not in incluidas:
            resultados.append({"cmid": cmid, **_NO_APLICA})
            continue
        modulo = actividades.por_cmid[cmid]
        item = notas.get(cmid)
        if modulo.es_tarea and modulo.assign_id is not None:
            escala = actividades.escala_por_cmid.get(cmid)
            resultados.append(
                resultado_de_tarea(
                    cmid,
                    escala,
                    datos.entregas.get(modulo.assign_id, {}).get(alumno.moodle_user_id),
                    datos.calificaciones.get(modulo.assign_id, {}).get(alumno.moodle_user_id),
                    item,
                    cont,
                )
            )
        else:
            resultados.append(resultado_de_actividad(cmid, item, cont))
    return {
        "moodle_user_id": alumno.moodle_user_id,
        "apellido": _nombre_persona(alumno.apellido, "(sin apellido)"),
        "nombres": _nombre_persona(alumno.nombres, "(sin nombre)"),
        "activo_en_moodle": alumno.activo,
        "acceso_materia": estado_materia,
        "ultimo_acceso_materia": fecha_materia,
        "acceso_campus": estado_campus,
        "ultimo_acceso_campus": fecha_campus,
        "resultados": resultados,
    }


def _docentes(docentes: Sequence[DocentePadron], eleccion: EleccionDeTutor) -> list[dict[str, Any]]:
    salida = []
    for docente in sorted(docentes, key=lambda d: d.moodle_user_id):
        apellido = _nombre_persona(docente.apellido, "")
        nombres = _nombre_persona(docente.nombres, "")
        nombre = ", ".join(p for p in (apellido, nombres) if p) or "(sin nombre)"
        salida.append(
            {
                "moodle_user_id": docente.moodle_user_id,
                "nombre": recortar(nombre, 120),
                "rol": eleccion.roles.get(docente.moodle_user_id, "otro"),
            }
        )
    return salida


def armar_snapshot(
    contexto: ContextoDictado,
    actividades: ActividadesDelDictado,
    datos: DatosComision,
    generado_en: datetime,
) -> SnapshotArmado:
    """Snapshot de una comisión. Lanza `ErrorPermisos` si el padrón no trae `lastcourseaccess`."""
    alumnos_padron = sorted(datos.padron.alumnos, key=lambda a: a.moodle_user_id)
    if alumnos_padron and all(a.acceso_materia is None for a in alumnos_padron):
        raise ErrorPermisos(
            "el padrón no trae lastcourseaccess para ningún alumno: permisos insuficientes"
        )
    cont = _Contadores()
    incluidas = contexto.incluidas & actividades.por_cmid.keys()
    alumnos = [_alumno(a, actividades, frozenset(incluidas), datos, cont) for a in alumnos_padron]
    avisos: list[Aviso] = [*datos.padron.avisos, *datos.calificador.avisos, *datos.eleccion.avisos]
    gid = datos.group_id
    sin_acceso = sum(1 for a in alumnos_padron if a.acceso_materia is None)
    if sin_acceso:
        avisos.append(
            Aviso(
                "acceso_materia_sin_dato",
                f"{sin_acceso} alumnos sin dato de acceso a la materia",
                group_id=gid,
            )
        )
    for cmid, cantidad in sorted(cont.sin_gradingstatus.items()):
        avisos.append(
            Aviso(
                "gradingstatus_ausente",
                f"{cantidad} entregas sin estado de calificación: se informan pendientes",
                cmid=cmid,
                group_id=gid,
            )
        )
    for cmid, cantidad in sorted(cont.escala_sin_texto.items()):
        avisos.append(
            Aviso(
                "escala_sin_texto",
                f"{cantidad} notas de escala sin texto en el campus: nota_texto vacío",
                cmid=cmid,
                group_id=gid,
            )
        )
    for cmid, cantidad in sorted(cont.nota_de_escala_ilegible.items()):
        avisos.append(
            Aviso(
                "nota_de_escala_ilegible",
                f"{cantidad} notas de escala que no son una posición entera: se omiten",
                cmid=cmid,
                group_id=gid,
            )
        )
    if cont.calificadas_sin_nota:
        avisos.append(
            Aviso(
                "calificadas_sin_nota",
                f"{cont.calificadas_sin_nota} entregas corregidas sin calificación: pendientes",
                group_id=gid,
            )
        )
    docentes = _docentes(datos.padron.docentes, datos.eleccion)
    comision = {
        "moodle_group_id": gid,
        "nombre": recortar(datos.nombre, 100),
        "docentes": docentes,
        "alumnos": alumnos,
    }
    dictado: dict[str, Any] = {
        "moodle_course_id": contexto.course_id,
        "nombre_curso": recortar(contexto.nombre_curso, 200) or f"Curso {contexto.course_id}",
        "materia_codigo": contexto.materia_codigo,
        "periodo": contexto.periodo,
    }
    if contexto.carrera_codigo:
        dictado["carrera_codigo"] = contexto.carrera_codigo
    documento: dict[str, Any] = {
        "contrato": "seguimiento.snapshot",
        "version": VERSION_CONTRATO,
        "generado": {
            "en": iso(generado_en),
            "herramienta": contexto.herramienta,
            "modo": contexto.modo,
            "hash": "0" * 64,
        },
        "fecha_corte": iso(contexto.fecha_corte),
        "campus": {"alias": contexto.campus_alias, "url": contexto.campus_url},
        "dictado": dictado,
        "actividades": actividades.actividades,
        "comisiones": [comision],
    }
    documento["generado"]["hash"] = calcular_hash(documento)
    resumen = ResumenComision(
        alumnos=len(alumnos),
        docentes=len(docentes),
        actividades_incluidas=len(incluidas),
        entregadas=cont.entregadas,
        pendientes_de_correccion=cont.pendientes,
        calificadas_sin_nota=cont.calificadas_sin_nota,
    )
    return SnapshotArmado(documento, avisos, resumen)
