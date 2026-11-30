"""Servidores simulados de Moodle y de Supabase para las pruebas (sin red, sin campus reales).

Todo dato es ficticio. Los servidores son `httpx.MockTransport` con registro de llamadas,
inyección de fallos y medición de solicitudes en vuelo.
"""

from __future__ import annotations

import asyncio
import json
import random
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl

import httpx

from relevamiento.catalogo import ComisionCatalogo, DictadoCatalogo

FIXTURES = Path(__file__).parent / "fixtures"
USUARIO = "usuario-de-prueba"
CLAVE = "clave-de-prueba"

Parametros = dict[str, str]
Manejador = Callable[[Parametros], Any]


def cargar(nombre: str) -> Any:
    return json.loads((FIXTURES / "moodle" / nombre).read_text(encoding="utf-8"))


def opcion(parametros: Parametros, nombre: str) -> str | None:
    """Valor de `options[i][value]` cuyo `options[i][name]` es `nombre`."""
    for clave, valor in parametros.items():
        if clave.startswith("options[") and clave.endswith("[name]") and valor == nombre:
            return parametros.get(clave.replace("[name]", "[value]"))
    return None


def ids_de_lista(parametros: Parametros, prefijo: str) -> list[int]:
    return [int(v) for k, v in sorted(parametros.items()) if k.startswith(prefijo + "[")]


class ServidorMoodle:
    def __init__(self, *, latencia: float = 0.0) -> None:
        self.rutas: dict[str, Manejador] = {}
        self.llamadas: list[tuple[str, Parametros]] = []
        self.tokens_emitidos = 0
        self.cuerpos_token: list[Parametros] = []
        self.token_valido: str | None = None
        self.latencia = latencia
        self.en_vuelo = 0
        self.maximo_en_vuelo = 0
        self.fallos: dict[str, list[Callable[[], httpx.Response]]] = {}
        self.cuerpos_rest: list[Parametros] = []

    def transporte(self) -> httpx.MockTransport:
        return httpx.MockTransport(self._atender)

    def vencer_token(self) -> None:
        self.token_valido = None

    def contar(self, funcion: str) -> int:
        return sum(1 for nombre, _ in self.llamadas if nombre == funcion)

    @property
    def total(self) -> int:
        return len(self.llamadas)

    async def _atender(self, solicitud: httpx.Request) -> httpx.Response:
        parametros = dict(parse_qsl(solicitud.content.decode("utf-8")))
        if solicitud.url.path.endswith("/login/token.php"):
            self.cuerpos_token.append(parametros)
            if parametros.get("username") != USUARIO or parametros.get("password") != CLAVE:
                return httpx.Response(
                    200, json={"error": "Invalid login", "errorcode": "invalidlogin"}
                )
            self.tokens_emitidos += 1
            self.token_valido = f"token-simulado-{self.tokens_emitidos}"
            return httpx.Response(200, json={"token": self.token_valido})
        funcion = parametros.get("wsfunction", "")
        self.cuerpos_rest.append(parametros)
        self.en_vuelo += 1
        self.maximo_en_vuelo = max(self.maximo_en_vuelo, self.en_vuelo)
        try:
            if self.latencia:
                await asyncio.sleep(self.latencia)
            cola = self.fallos.get(funcion)
            if cola:
                return cola.pop(0)()
            if parametros.get("wstoken") != self.token_valido:
                return httpx.Response(
                    200,
                    json={
                        "exception": "moodle_exception",
                        "errorcode": "invalidtoken",
                        "message": "Token inválido",
                    },
                )
            self.llamadas.append((funcion, parametros))
            manejador = self.rutas.get(funcion)
            if manejador is None:
                return httpx.Response(
                    200,
                    json={
                        "exception": "moodle_exception",
                        "errorcode": "servicenotavailable",
                        "message": "función sin simular",
                    },
                )
            return httpx.Response(200, json=manejador(parametros))
        finally:
            self.en_vuelo -= 1


def excepcion(codigo: str, mensaje: str = "error simulado") -> Callable[[], httpx.Response]:
    return lambda: httpx.Response(
        200, json={"exception": "moodle_exception", "errorcode": codigo, "message": mensaje}
    )


def estado_http(codigo: int) -> Callable[[], httpx.Response]:
    return lambda: httpx.Response(codigo, text="error")


# -- curso grabado (fixtures a mano) -------------------------------------------------------------


def servidor_curso_chico(*, latencia: float = 0.0) -> ServidorMoodle:
    """El curso 9001 de las fixtures: 3 comisiones y los casos raros del campus."""
    servidor = ServidorMoodle(latencia=latencia)
    entregas = cargar("entregas.json")
    notas = cargar("notas_tareas.json")

    def filtrar(carga: dict[str, Any], parametros: Parametros) -> dict[str, Any]:
        pedidas = set(ids_de_lista(parametros, "assignmentids"))
        return {
            "assignments": [a for a in carga["assignments"] if a["assignmentid"] in pedidas],
            "warnings": [],
        }

    def padron(parametros: Parametros) -> Any:
        grupo = opcion(parametros, "groupid")
        activos = opcion(parametros, "onlyactive") == "1"
        return cargar(f"padron_{grupo}_{'activos' if activos else 'todos'}.json")

    servidor.rutas = {
        "core_webservice_get_site_info": lambda p: cargar("site_info.json"),
        "core_enrol_get_users_courses": lambda p: cargar("cursos.json"),
        "core_group_get_course_groups": lambda p: cargar("grupos.json"),
        "core_group_get_course_user_groups": lambda p: cargar("mis_grupos.json"),
        "core_course_get_contents": lambda p: cargar("contenidos.json"),
        "mod_assign_get_assignments": lambda p: cargar("tareas.json"),
        "core_enrol_get_enrolled_users": padron,
        "mod_assign_get_submissions": lambda p: filtrar(entregas, p),
        "mod_assign_get_grades": lambda p: filtrar(notas, p),
        "gradereport_user_get_grade_items": lambda p: cargar(f"calificador_{p['groupid']}.json"),
    }
    return servidor


def dictado_chico(*, incluir_todo: bool = True) -> DictadoCatalogo:
    """Catálogo del curso 9001: incluidas las actividades con nota; 1203 sin catalogar."""
    dictado = DictadoCatalogo(
        campus_alias="tupad",
        course_id=9001,
        nombre_curso="Curso Sintético de Prueba",
        materia_codigo="PROGX",
        periodo="2026-2C",
        carrera_codigo="TUPX",
        comisiones=[
            ComisionCatalogo(7001, "A26 C1-01"),
            ComisionCatalogo(7002, "A26 C1-02"),
            ComisionCatalogo(7003, "A26 C1-03"),
        ],
    )
    for cmid in (1101, 1102, 1103, 1201, 1202):
        dictado.actividades[cmid] = incluir_todo
    dictado.actividades[1104] = False
    dictado.actividades[1999] = True  # catalogada que el curso ya no tiene
    return dictado


# -- curso grande generado -----------------------------------------------------------------------


def servidor_curso_grande(
    comisiones: int = 15,
    alumnos: int = 25,
    tareas: int = 30,
    *,
    latencia: float = 0.0,
    semilla: int = 20261129,
) -> tuple[ServidorMoodle, DictadoCatalogo]:
    """Curso sintético: `tareas` tareas numéricas, todas incluidas, y un docente por comisión."""
    azar = random.Random(semilla)
    servidor = ServidorMoodle(latencia=latencia)
    course_id = 9100
    modulos = [
        {
            "id": 3000 + i,
            "name": f"TP {i + 1}",
            "modname": "assign",
            "visible": 1,
            "instance": 100 + i,
        }
        for i in range(tareas)
    ]
    contenidos = [{"id": 1, "name": "Unidades", "modules": modulos}]
    asignaciones = {
        "courses": [
            {
                "id": course_id,
                "assignments": [
                    {
                        "id": 100 + i,
                        "cmid": 3000 + i,
                        "name": f"TP {i + 1}",
                        "duedate": 1790000000,
                        "grade": 100,
                    }
                    for i in range(tareas)
                ],
            }
        ]
    }
    grupos: list[dict[str, Any]] = [
        {"id": 8000 + g, "name": f"A26 C1-{g + 1:02d}"} for g in range(comisiones)
    ]
    usuarios: dict[int, list[dict[str, Any]]] = {}
    filas_entregas: dict[int, list[dict[str, Any]]] = {100 + i: [] for i in range(tareas)}
    filas_notas: dict[int, list[dict[str, Any]]] = {100 + i: [] for i in range(tareas)}
    calificador: dict[int, dict[str, Any]] = {}
    for g in range(comisiones):
        gid = 8000 + g
        docente = {
            "id": 600 + g,
            "firstname": f"Docente{g}",
            "lastname": "Sintetico",
            "roles": [{"shortname": "editingteacher"}],
            "lastcourseaccess": 0,
            "lastaccess": 0,
        }
        lista = [docente]
        notas_grupo = []
        for k in range(alumnos):
            uid = 20000 + g * 100 + k
            lista.append(
                {
                    "id": uid,
                    "firstname": f"Alumno{k}",
                    "lastname": f"Sintetico{g}",
                    "roles": [{"shortname": "student"}],
                    "lastcourseaccess": 1794000000 + azar.randint(0, 900000),
                    "lastaccess": 1794000000 + azar.randint(0, 900000),
                }
            )
            items = []
            for i in range(tareas):
                if azar.random() < 0.7:
                    corregida = azar.random() < 0.6
                    filas_entregas[100 + i].append(
                        {
                            "userid": uid,
                            "status": "submitted",
                            "timemodified": 1794500000,
                            "attemptnumber": 0,
                            "gradingstatus": "graded" if corregida else "notgraded",
                        }
                    )
                    nota = float(azar.randint(40, 100)) if corregida else None
                    if corregida:
                        filas_notas[100 + i].append(
                            {"userid": uid, "grade": f"{nota:.5f}", "timemodified": 1794800000}
                        )
                else:
                    nota = None
                items.append(
                    {
                        "id": 500 + i,
                        "itemtype": "mod",
                        "itemmodule": "assign",
                        "itemnumber": 0,
                        "cmid": 3000 + i,
                        "grademax": 100.0,
                        "gradeformatted": "-" if nota is None else f"{nota:.2f}".replace(".", ","),
                        **(
                            {}
                            if nota is None
                            else {"graderaw": nota, "gradedategraded": 1794800000}
                        ),
                    }
                )
            notas_grupo.append({"userid": uid, "gradeitems": items})
        usuarios[gid] = lista
        calificador[gid] = {"usergrades": notas_grupo}

    def padron(parametros: Parametros) -> Any:
        return usuarios[int(opcion(parametros, "groupid") or 0)]

    def lote(filas: dict[int, list[dict[str, Any]]], clave: str, parametros: Parametros) -> Any:
        return {
            "assignments": [
                {"assignmentid": a, clave: filas[a]}
                for a in ids_de_lista(parametros, "assignmentids")
            ],
            "warnings": [],
        }

    servidor.rutas = {
        "core_webservice_get_site_info": lambda p: {
            "userid": 1,
            "username": "coordinacion.sintetica",
        },
        "core_enrol_get_users_courses": lambda p: [
            {"id": course_id, "fullname": "Curso Sintético Grande", "shortname": "CSG"}
        ],
        "core_group_get_course_groups": lambda p: grupos,
        "core_group_get_course_user_groups": lambda p: {"groups": []},
        "core_course_get_contents": lambda p: contenidos,
        "mod_assign_get_assignments": lambda p: asignaciones,
        "core_enrol_get_enrolled_users": padron,
        "mod_assign_get_submissions": lambda p: lote(filas_entregas, "submissions", p),
        "mod_assign_get_grades": lambda p: lote(filas_notas, "grades", p),
        "gradereport_user_get_grade_items": lambda p: calificador[int(p["groupid"])],
    }
    dictado = DictadoCatalogo(
        campus_alias="tupad",
        course_id=course_id,
        nombre_curso="Curso Sintético Grande",
        materia_codigo="PROGX",
        periodo="2026-2C",
        carrera_codigo=None,
        comisiones=[ComisionCatalogo(g["id"], g["name"]) for g in grupos],
        actividades={3000 + i: True for i in range(tareas)},
    )
    return servidor, dictado


# -- Supabase ------------------------------------------------------------------------------------

EMAIL = "tutor.uno@example.edu"
CLAVE_SUPABASE = "clave-supabase-de-prueba"
URL_SUPABASE = "https://proyecto-simulado.example.edu"
CLAVE_ANON = "anon-de-prueba"


def filas_de_catalogo(dictados: list[DictadoCatalogo]) -> list[dict[str, Any]]:
    """Dictados como los devuelve PostgREST con los recursos embebidos."""
    return [
        {
            "moodle_course_id": d.course_id,
            "nombre_curso": d.nombre_curso,
            "estado": "activo",
            "materia": {
                "codigo": d.materia_codigo,
                "carrera": {"codigo": d.carrera_codigo} if d.carrera_codigo else None,
            },
            "periodo": {"codigo": d.periodo},
            "campus": {"alias": d.campus_alias},
            "comision": [
                {"moodle_group_id": c.group_id, "nombre": c.nombre, "estado": "activa"}
                for c in d.comisiones
            ],
            "actividad": [{"cmid": c, "incluida": i} for c, i in d.actividades.items()],
        }
        for d in dictados
    ]


class ServidorSupabase:
    def __init__(self, dictados: list[DictadoCatalogo], *, rol: str = "tutor") -> None:
        self.dictados = dictados
        self.rol = rol
        self.logins = 0
        self.jwt_valido: str | None = None
        self.solicitudes: list[httpx.Request] = []
        self.rpc: list[dict[str, Any]] = []
        self.cabeceras_rpc: list[dict[str, str]] = []
        self.hashes: dict[str, str] = {}
        self.respuestas_rpc: list[Callable[[], httpx.Response]] = []
        self.cargas: list[dict[str, Any]] = []
        self.antes_de_ingestar: Callable[[int], None] | None = None

    def transporte(self) -> httpx.MockTransport:
        return httpx.MockTransport(self._atender)

    def vencer_jwt(self) -> None:
        self.jwt_valido = None

    def _atender(self, solicitud: httpx.Request) -> httpx.Response:
        self.solicitudes.append(solicitud)
        ruta = solicitud.url.path
        if ruta == "/auth/v1/token":
            cuerpo = json.loads(solicitud.content)
            if cuerpo.get("email") != EMAIL or cuerpo.get("password") != CLAVE_SUPABASE:
                return httpx.Response(
                    400,
                    json={"error_code": "invalid_credentials", "msg": "Invalid login credentials"},
                )
            self.logins += 1
            self.jwt_valido = f"jwt-simulado-{self.logins}"
            return httpx.Response(200, json={"access_token": self.jwt_valido, "refresh_token": "r"})
        if ruta == "/rest/v1/rpc/ingestar_snapshot" and self.antes_de_ingestar is not None:
            self.antes_de_ingestar(len(self.rpc) + 1)
        if solicitud.headers.get("authorization") != f"Bearer {self.jwt_valido}":
            return httpx.Response(401, json={"message": "JWT expired", "code": "PGRST303"})
        if ruta == "/rest/v1/perfil":
            return httpx.Response(200, json=[{"rol": self.rol, "activo": True}])
        if ruta == "/rest/v1/dictado":
            return httpx.Response(200, json=filas_de_catalogo(self.dictados))
        if ruta == "/rest/v1/snapshot":
            return httpx.Response(200, json=self.cargas)
        if ruta == "/rest/v1/rpc/ingestar_snapshot":
            return self._ingestar(solicitud)
        return httpx.Response(404, json={"message": "ruta sin simular"})

    def _ingestar(self, solicitud: httpx.Request) -> httpx.Response:
        cuerpo = json.loads(solicitud.content)
        self.rpc.append(cuerpo)
        self.cabeceras_rpc.append(dict(solicitud.headers))
        if self.respuestas_rpc:
            return self.respuestas_rpc.pop(0)()
        documento = cuerpo.get("p_snapshot", cuerpo)
        clave = f"{documento['comisiones'][0]['moodle_group_id']}:{documento['generado']['hash']}"
        duplicado = clave in self.hashes
        identificador = self.hashes.setdefault(clave, f"snap-{len(self.hashes) + 1}")
        return httpx.Response(
            200,
            json={
                "ok": True,
                "version_rpc": 1,
                "duplicado": duplicado,
                "snapshots": [{"snapshot_id": identificador, "duplicado": duplicado}],
                "avisos": [],
            },
        )


def rechazo(codigo: str, mensaje: str = "motivo simulado") -> Callable[[], httpx.Response]:
    return lambda: httpx.Response(
        200,
        json={"ok": False, "version_rpc": 1, "codigo": codigo, "mensaje": mensaje, "detalles": []},
    )
