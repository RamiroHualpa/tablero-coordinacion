"""Reglas de coherencia entre campos que el JSON Schema no puede expresar.

Se ejecuta solo sobre documentos que ya pasaron el esquema. Cada regla agrega sus errores sin
cortar las demás. La contraparte de TypeScript es `contrato/src/coherencia.ts`; ambas deben dar
los mismos códigos sobre el mismo documento.
"""

from __future__ import annotations

import hashlib
import math
import unicodedata
from collections.abc import Mapping, Sequence
from typing import Any

from .canonico import a_utf8, canonizar
from .errores import ErrorValidacion, puntero
from .fechas import Instante, excede, parsear_fecha

LIMITE_EXTENSIONES_BYTES = 256 * 1024
NUMERO_MAXIMO = 1_000_000_000

_ENTREGA_SIN_FECHA = ("sin_entrega", "no_aplica")
_CORRECCION_SIN_NOTA = ("pendiente", "no_aplica")


def _error(codigo: str, ruta: str, mensaje: str) -> ErrorValidacion:
    return ErrorValidacion(codigo, ruta, mensaje)


# --- números y textos -----------------------------------------------------------------------


def numero_soportado(valor: int | float) -> bool:
    if isinstance(valor, int):
        return abs(valor) <= NUMERO_MAXIMO
    if not math.isfinite(valor) or abs(valor) > NUMERO_MAXIMO:
        return False
    return math.floor(valor * 10000 + 0.5) / 10000 == valor


def _problema_de_texto(texto: str, permite_saltos: bool) -> str | None:
    if texto.isascii() and texto.isprintable():
        return None
    for caracter in texto:
        codigo = ord(caracter)
        if 0xD800 <= codigo <= 0xDFFF:
            return "contiene un sustituto Unicode suelto"
        if (codigo < 0x20 or 0x7F <= codigo <= 0x9F) and not (
            permite_saltos and caracter in "\t\n"
        ):
            return f"contiene el carácter de control U+{codigo:04X}"
    if not unicodedata.is_normalized("NFC", texto):
        return "no está en forma NFC"
    return None


def _recorrer(valor: object, ruta: list[object], errores: list[ErrorValidacion]) -> None:
    """Revisa todos los números y textos (claves incluidas), también dentro de `extensiones`."""
    if isinstance(valor, Mapping):
        for clave, hijo in valor.items():
            problema = _problema_de_texto(clave, False)
            if problema is not None:
                errores.append(
                    _error("TEXTO_NO_NORMALIZADO", puntero(*ruta, clave), f"La clave {problema}.")
                )
            _recorrer_hijo(hijo, ruta, clave, errores)
    elif isinstance(valor, list):
        for posicion, hijo in enumerate(valor):
            _recorrer_hijo(hijo, ruta, posicion, errores)


def _recorrer_hijo(
    hijo: object, ruta: list[object], clave: object, errores: list[ErrorValidacion]
) -> None:
    if isinstance(hijo, str):
        es_titulo = len(ruta) == 2 and ruta[0] == "actividades" and clave == "titulo"
        problema = _problema_de_texto(hijo, es_titulo)
        if problema is not None:
            errores.append(
                _error("TEXTO_NO_NORMALIZADO", puntero(*ruta, clave), f"El texto {problema}.")
            )
    elif isinstance(hijo, bool) or hijo is None:
        return
    elif isinstance(hijo, int | float):
        if not numero_soportado(hijo):
            errores.append(
                _error(
                    "NUMERO_NO_SOPORTADO",
                    puntero(*ruta, clave),
                    "Número con más de 4 decimales o de valor absoluto mayor que 1 000 000 000.",
                )
            )
    elif isinstance(hijo, Mapping | list):
        ruta.append(clave)
        _recorrer(hijo, ruta, errores)
        ruta.pop()


# --- reglas por entidad -----------------------------------------------------------------------


class _Fechas:
    """Revisa fechas y las compara con el corte; acumula los errores en la lista compartida."""

    def __init__(self, errores: list[ErrorValidacion], corte: Instante | None) -> None:
        self.errores = errores
        self.corte = corte

    def existe(self, texto: object, ruta: str) -> Instante | None:
        if not isinstance(texto, str):
            return None
        instante = parsear_fecha(texto)
        if instante is None:
            self.errores.append(
                _error("FECHA_INVALIDA", ruta, f"La fecha {texto} no existe en el calendario.")
            )
        return instante

    def no_posterior_al_corte(self, texto: object, ruta: str) -> None:
        instante = self.existe(texto, ruta)
        if instante is not None and self.corte is not None and excede(instante, self.corte):
            self.errores.append(
                _error(
                    "FECHA_POSTERIOR_AL_CORTE",
                    ruta,
                    "La fecha supera la fecha de corte en más de 300 segundos.",
                )
            )


def _actividades(
    actividades: Sequence[Mapping[str, Any]], fechas: _Fechas, errores: list[ErrorValidacion]
) -> dict[Any, Mapping[str, Any]]:
    por_cmid: dict[Any, Mapping[str, Any]] = {}
    for posicion, actividad in enumerate(actividades):
        ruta = puntero("actividades", posicion)
        if actividad["cmid"] in por_cmid:
            errores.append(
                _error("ACTIVIDAD_DUPLICADA", ruta, f"El cmid {actividad['cmid']} ya existe.")
            )
        else:
            por_cmid[actividad["cmid"]] = actividad
        if actividad["vence"] is not None:
            fechas.existe(actividad["vence"], f"{ruta}/vence")
        escala = actividad["escala"]
        if escala is not None and actividad["nota_max"] != len(escala["valores"]):
            errores.append(
                _error(
                    "ESCALA_INCOHERENTE",
                    ruta,
                    "nota_max debe ser igual a la cantidad de valores de la escala.",
                )
            )
    return por_cmid


def _acceso(alumno: Mapping[str, Any], estado: str, fecha: str, ruta: str, fechas: _Fechas) -> None:
    valor_estado, valor_fecha = alumno[estado], alumno[fecha]
    if (valor_estado == "registrado") != (valor_fecha is not None):
        con_o_sin = "no tiene" if valor_fecha is None else "tiene"
        fechas.errores.append(
            _error(
                "ACCESO_INCOHERENTE",
                ruta,
                f"{estado} es {valor_estado} y {fecha} {con_o_sin} fecha "
                "(la fecha solo va con registrado).",
            )
        )
    if valor_fecha is not None:
        fechas.no_posterior_al_corte(valor_fecha, f"{ruta}/{fecha}")


def _resultado_coherente(
    resultado: Mapping[str, Any], ruta: str, errores: list[ErrorValidacion]
) -> None:
    entrega, correccion = resultado["entrega"], resultado["correccion"]
    nota, nota_texto = resultado["nota"], resultado["nota_texto"]
    motivos: list[str] = []
    if entrega in _ENTREGA_SIN_FECHA and resultado["entregada_en"] is not None:
        motivos.append(f"entrega {entrega} no admite entregada_en")
    if entrega == "no_aplica" and correccion != "no_aplica":
        motivos.append("entrega no_aplica exige correccion no_aplica")
    if correccion in _CORRECCION_SIN_NOTA and (
        nota is not None or resultado["calificada_en"] is not None
    ):
        motivos.append(f"correccion {correccion} no admite nota ni calificada_en")
    if correccion == "corregida" and nota is None:
        motivos.append("correccion corregida exige nota")
    if nota is None and nota_texto is not None:
        motivos.append("nota_texto exige nota")
    errores.extend(_error("RESULTADO_INCOHERENTE", ruta, motivo) for motivo in motivos)


def _nota_en_rango(nota: float, actividad: Mapping[str, Any]) -> bool:
    if nota < 0:
        return False
    escala = actividad["escala"]
    if escala is not None:
        return float(nota).is_integer() and 1 <= nota <= len(escala["valores"])
    maximo = actividad["nota_max"]
    return maximo is None or bool(nota <= maximo)


def _alumno(
    alumno: Mapping[str, Any],
    ruta: str,
    actividades: Mapping[Any, Mapping[str, Any]],
    fechas: _Fechas,
) -> None:
    errores = fechas.errores
    _acceso(alumno, "acceso_materia", "ultimo_acceso_materia", ruta, fechas)
    _acceso(alumno, "acceso_campus", "ultimo_acceso_campus", ruta, fechas)
    vistos: set[Any] = set()
    for posicion, resultado in enumerate(alumno["resultados"]):
        ruta_resultado = f"{ruta}/resultados/{posicion}"
        cmid = resultado["cmid"]
        actividad = actividades.get(cmid)
        if actividad is None:
            errores.append(
                _error(
                    "RESULTADO_ACTIVIDAD_INEXISTENTE",
                    ruta_resultado,
                    f"El cmid {cmid} no está en actividades.",
                )
            )
        if cmid in vistos:
            errores.append(
                _error("RESULTADO_DUPLICADO", ruta_resultado, f"El cmid {cmid} ya tiene resultado.")
            )
        vistos.add(cmid)
        _resultado_coherente(resultado, ruta_resultado, errores)
        nota = resultado["nota"]
        if nota is not None and actividad is not None and not _nota_en_rango(nota, actividad):
            errores.append(
                _error(
                    "NOTA_FUERA_DE_RANGO",
                    f"{ruta_resultado}/nota",
                    "La nota es negativa, supera el máximo o no es una posición de la escala.",
                )
            )
        if resultado["entregada_en"] is not None:
            fechas.no_posterior_al_corte(
                resultado["entregada_en"], f"{ruta_resultado}/entregada_en"
            )
        if resultado["calificada_en"] is not None:
            fechas.no_posterior_al_corte(
                resultado["calificada_en"], f"{ruta_resultado}/calificada_en"
            )
    if len(vistos & actividades.keys()) < len(actividades):
        errores.append(_error("MATRIZ_INCOMPLETA", ruta, "Falta el resultado de alguna actividad."))


def _comisiones(
    comisiones: Sequence[Mapping[str, Any]],
    actividades: Mapping[Any, Mapping[str, Any]],
    fechas: _Fechas,
) -> None:
    errores = fechas.errores
    grupos: set[Any] = set()
    for p_comision, comision in enumerate(comisiones):
        ruta = puntero("comisiones", p_comision)
        if comision["moodle_group_id"] in grupos:
            errores.append(
                _error(
                    "COMISION_DUPLICADA", ruta, f"El grupo {comision['moodle_group_id']} ya existe."
                )
            )
        grupos.add(comision["moodle_group_id"])
        docentes: set[Any] = set()
        for p_docente, docente in enumerate(comision["docentes"]):
            if docente["moodle_user_id"] in docentes:
                errores.append(
                    _error(
                        "DOCENTE_DUPLICADO",
                        f"{ruta}/docentes/{p_docente}",
                        f"El docente {docente['moodle_user_id']} ya figura en la comisión.",
                    )
                )
            docentes.add(docente["moodle_user_id"])
        alumnos: set[Any] = set()
        for p_alumno, alumno in enumerate(comision["alumnos"]):
            ruta_alumno = f"{ruta}/alumnos/{p_alumno}"
            if alumno["moodle_user_id"] in alumnos:
                errores.append(
                    _error(
                        "ALUMNO_DUPLICADO",
                        ruta_alumno,
                        f"El alumno {alumno['moodle_user_id']} ya figura en la comisión.",
                    )
                )
            alumnos.add(alumno["moodle_user_id"])
            _alumno(alumno, ruta_alumno, actividades, fechas)


def _extensiones_y_hash(
    documento: Mapping[str, Any], canonico: str, errores: list[ErrorValidacion]
) -> None:
    bloques: list[object] = []
    if "extensiones" in documento:
        bloques.append(documento["extensiones"])
    for comision in documento["comisiones"]:
        bloques.extend(a["extensiones"] for a in comision["alumnos"] if "extensiones" in a)
    if sum(len(a_utf8(canonizar(bloque))) for bloque in bloques) > LIMITE_EXTENSIONES_BYTES:
        errores.append(
            _error(
                "EXTENSIONES_DEMASIADO_GRANDES",
                "",
                "El JSON canónico de todos los bloques extensiones supera 256 KiB.",
            )
        )
    if documento["generado"]["hash"] != hashlib.sha256(a_utf8(canonico)).hexdigest():
        errores.append(
            _error(
                "HASH_NO_COINCIDE",
                "/generado/hash",
                "generado.hash no coincide con el hash canónico recalculado.",
            )
        )


def verificar(documento: Mapping[str, Any], canonico: str | None) -> list[ErrorValidacion]:
    """Errores de coherencia de un documento que ya cumple el esquema.

    `canonico` es el JSON canónico del documento sin `generado` (None si no se pudo calcular).
    """
    errores: list[ErrorValidacion] = []
    _recorrer(documento, [], errores)
    forma_canonica_indefinida = bool(errores)

    fechas = _Fechas(errores, None)
    generado_en = fechas.existe(documento["generado"]["en"], "/generado/en")
    corte = fechas.existe(documento["fecha_corte"], "/fecha_corte")
    fechas.corte = corte
    if corte is not None and generado_en is not None and excede(corte, generado_en):
        errores.append(
            _error(
                "FECHA_POSTERIOR_AL_CORTE",
                "/fecha_corte",
                "La fecha de corte supera la fecha de generación en más de 300 segundos.",
            )
        )
    actividades = _actividades(documento["actividades"], fechas, errores)
    _comisiones(documento["comisiones"], actividades, fechas)

    # Con números o textos no soportados la forma canónica no está definida: no se hashea.
    if not forma_canonica_indefinida and canonico is not None:
        _extensiones_y_hash(documento, canonico, errores)
    return errores
