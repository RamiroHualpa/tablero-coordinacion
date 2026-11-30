"""Calificador (`gradereport_user_get_grade_items`): una llamada por comisión.

Adaptado de tup-campus-navigator (MIT, © 2026 Juan Ignacio Sarmiento). Ver THIRD_PARTY_NOTICES.md

Reglas heredadas del original:
- La clave de lectura es el `id` del ítem, nunca el `cmid` solo: un foro calificado devuelve dos
  columnas (`itemnumber` 0 y 1) con el mismo `cmid` y una pisaría a la otra.
- El ítem `itemtype: "course"` (el total del curso) no es una actividad.
- `gradeformatted` trae HTML (el ícono de aprobado) y se limpia antes de usarlo.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field

from relevamiento.avisos import Aviso
from relevamiento.errores import ErrorMoodle
from relevamiento.moodle.cliente import MoodleClient
from relevamiento.util import a_decimal, a_entero, limpiar_texto


def limpiar_nota(texto: object) -> str:
    """`gradeformatted` sin el HTML que Moodle le mete adentro (función pura)."""
    return limpiar_texto(texto)


@dataclass(frozen=True)
class NotaItem:
    item_id: int
    cmid: int
    itemnumber: int
    crudo: float | None  # graderaw; None = sin nota
    texto: str  # gradeformatted limpio ('' si falta)
    maximo: float | None  # grademax
    calificada: int | None  # gradedategraded (epoch)


@dataclass
class Calificador:
    """Las notas de una comisión: userid -> cmid -> columna elegida (itemnumber 0)."""

    group_id: int
    por_usuario: dict[int, dict[int, NotaItem]] = field(default_factory=dict)
    maximos: dict[int, float | None] = field(default_factory=dict)  # cmid -> grademax
    avisos: list[Aviso] = field(default_factory=list)

    @property
    def cmids(self) -> set[int]:
        return set(self.maximos)


def _item(fila: Mapping[str, object]) -> NotaItem | None:
    if fila.get("itemtype") not in (None, "mod"):
        return None
    cmid = a_entero(fila.get("cmid"))
    item_id = a_entero(fila.get("id"))
    if cmid is None or cmid <= 0 or item_id is None:
        return None
    crudo = a_decimal(fila.get("graderaw"))
    if crudo is not None and crudo < 0:
        crudo = None  # -1 es «sin calificar»
    marca = a_entero(fila.get("gradedategraded"))
    return NotaItem(
        item_id=item_id,
        cmid=cmid,
        itemnumber=a_entero(fila.get("itemnumber")) or 0,
        crudo=crudo,
        texto=limpiar_nota(fila.get("gradeformatted")),
        maximo=a_decimal(fila.get("grademax")),
        calificada=marca if marca is not None and marca > 0 else None,
    )


def interpretar(carga: object, group_id: int) -> Calificador:
    """Arma el calificador de una comisión desde la respuesta cruda (función pura)."""
    calificador = Calificador(group_id=group_id)
    usuarios = carga.get("usergrades") if isinstance(carga, Mapping) else None
    columnas: dict[int, set[int]] = {}
    for usuario in usuarios or []:
        userid = a_entero(usuario.get("userid")) if isinstance(usuario, Mapping) else None
        if userid is None:
            continue
        elegidas: dict[int, NotaItem] = {}
        for fila in usuario.get("gradeitems") or []:
            item = _item(fila) if isinstance(fila, Mapping) else None
            if item is None:
                continue
            columnas.setdefault(item.cmid, set()).add(item.itemnumber)
            previa = elegidas.get(item.cmid)
            if previa is None or item.itemnumber < previa.itemnumber:
                elegidas[item.cmid] = item
        calificador.por_usuario[userid] = elegidas
        for cmid, item in elegidas.items():
            if calificador.maximos.get(cmid) is None:
                calificador.maximos[cmid] = item.maximo
    for cmid, numeros in sorted(columnas.items()):
        if len(numeros) > 1:
            calificador.avisos.append(
                Aviso(
                    "columna_de_nota_doble",
                    "la actividad tiene más de una columna de nota: se usa la 0 y se ignoran "
                    "las demás",
                    cmid=cmid,
                    group_id=group_id,
                )
            )
    return calificador


async def leer_calificador(cliente: MoodleClient, course_id: int, group_id: int) -> Calificador:
    carga = await cliente.llamar(
        "gradereport_user_get_grade_items", {"courseid": course_id, "groupid": group_id}
    )
    if not isinstance(carga, Mapping):
        raise ErrorMoodle("gradereport_user_get_grade_items: respuesta inesperada")
    return interpretar(carga, group_id)
