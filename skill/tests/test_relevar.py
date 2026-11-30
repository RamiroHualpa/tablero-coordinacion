"""`relevar` de punta a punta con Moodle y Supabase simulados (spec comandos-y-modos)."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest

from ayudas import armar, sin_apellidos
from relevamiento.cli import main
from relevamiento.salidas import listar_archivos
from relevamiento.validacion import validar_archivo
from simulado import dictado_chico

DIA = "2026-11-29"


def archivos(casa: Path) -> list[Path]:
    return sorted(p for p in (casa / "salidas" / DIA).glob("*.json") if p.name != "informe.json")


def informe(casa: Path) -> dict[str, object]:
    resultado: dict[str, object] = json.loads(
        (casa / "salidas" / DIA / "informe.json").read_text(encoding="utf-8")
    )
    return resultado


def test_tutor_sin_opciones_releva_solo_sus_comisiones(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, moodle, _ = armar(rol="tutor")
    assert main(["relevar"], entorno) == 0
    salida = capsys.readouterr().out
    assert len(archivos(casa)) == 1
    documento = json.loads(archivos(casa)[0].read_text(encoding="utf-8"))
    assert documento["generado"]["modo"] == "tutor"
    assert documento["comisiones"][0]["moodle_group_id"] == 7001
    assert moodle.contar("core_group_get_course_user_groups") == 1
    assert "1 snapshots guardados" in salida and "pendientes de subir" in salida
    assert sin_apellidos(salida)
    assert (casa / "catalogo.json").is_file()


def test_curso_completo_en_modo_materia(casa: Path) -> None:
    entorno, _, _ = armar(rol="coordinacion_materia")
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    assert len(archivos(casa)) == 3
    modos = {json.loads(a.read_text(encoding="utf-8"))["generado"]["modo"] for a in archivos(casa)}
    assert modos == {"materia"}
    cortes = {json.loads(a.read_text(encoding="utf-8"))["fecha_corte"] for a in archivos(casa)}
    assert len(cortes) == 1
    assert all(validar_archivo(a) == [] for a in archivos(casa))


def test_todo_en_modo_coordinacion(casa: Path) -> None:
    entorno, _, _ = armar(rol="admin")
    assert main(["relevar", "--todo"], entorno) == 0
    modos = {json.loads(a.read_text(encoding="utf-8"))["generado"]["modo"] for a in archivos(casa)}
    assert modos == {"coordinacion"}


@pytest.mark.parametrize(
    ("rol", "modo"), [("coordinacion_materia", "materia"), ("coordinacion_carrera", "coordinacion")]
)
def test_rol_por_defecto_segun_el_perfil(casa: Path, rol: str, modo: str) -> None:
    entorno, _, _ = armar(rol=rol)
    assert main(["relevar"], entorno) == 0
    documento = json.loads(archivos(casa)[0].read_text(encoding="utf-8"))
    assert documento["generado"]["modo"] == modo


def test_rol_de_lectura_no_puede_relevar(casa: Path, capsys: pytest.CaptureFixture[str]) -> None:
    entorno, _, _ = armar(rol="lectura")
    assert main(["relevar"], entorno) == 1
    assert "no tiene un rol que permita relevar" in capsys.readouterr().out


def test_comision_por_nombre_dentro_de_un_curso(casa: Path) -> None:
    entorno, _, _ = armar()
    assert main(["relevar", "--comision", "A26 C1-02", "--curso", "9001"], entorno) == 0
    assert [a.name.split("_")[2] for a in archivos(casa)] == ["7002"]
    assert json.loads(archivos(casa)[0].read_text(encoding="utf-8"))["generado"]["modo"] == "tutor"


def test_comision_por_group_id(casa: Path) -> None:
    entorno, _, _ = armar()
    assert main(["relevar", "--comision", "7003"], entorno) == 0
    assert [a.name.split("_")[2] for a in archivos(casa)] == ["7003"]


def test_comision_no_catalogada_no_se_releva(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _, _ = armar()
    assert main(["relevar", "--comision", "A26 C1-16"], entorno) == 1
    assert "comisión no catalogada: A26 C1-16 (no se relevó)" in capsys.readouterr().out
    assert archivos(casa) == []


def test_comision_nueva_en_el_aula_se_informa(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    dictado = dictado_chico()
    dictado.comisiones = [c for c in dictado.comisiones if c.group_id != 7003]
    entorno, _, _ = armar(rol="coordinacion_materia", dictados=[dictado])
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    assert "comisión no catalogada: A26 C1-03 (no se relevó)" in capsys.readouterr().out
    assert len(archivos(casa)) == 2


def test_dictado_desconocido_pide_el_alta(casa: Path, capsys: pytest.CaptureFixture[str]) -> None:
    entorno, moodle, _ = armar()
    assert main(["relevar", "--curso", "99"], entorno) == 1
    salida = capsys.readouterr().out
    assert "el curso 99 no está en el catálogo" in salida and "coordinación" in salida
    assert moodle.total == 0


def test_curso_fuera_de_los_cursos_del_usuario(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    ajeno = dictado_chico()
    ajeno.course_id = 55
    entorno, moodle, _ = armar(dictados=[ajeno])
    assert main(["relevar", "--curso", "55"], entorno) == 1
    assert "el curso 55 no está entre tus cursos en este campus" in capsys.readouterr().out
    assert moodle.contar("core_group_get_course_groups") == 0


def test_sin_red_y_sin_catalogo_guardado(casa: Path, capsys: pytest.CaptureFixture[str]) -> None:
    entorno, _, supabase = armar()
    assert main(["relevar", "--sin-red"], entorno) == 1
    assert "sin catálogo local: ejecutá relevar una vez con conexión" in capsys.readouterr().out
    assert supabase.solicitudes == []


def test_sin_red_usa_la_copia_local_y_no_llama_a_supabase(casa: Path) -> None:
    entorno, _, supabase = armar(rol="coordinacion_materia")
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    llamadas = len(supabase.solicitudes)
    assert main(["relevar", "--curso", "9001", "--sin-red"], entorno) == 0
    assert len(supabase.solicitudes) == llamadas


def test_supabase_caido_usa_la_copia_local_con_una_nota(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _, _ = armar(rol="coordinacion_materia")
    assert main(["relevar", "--curso", "9001"], entorno) == 0

    def caido(solicitud: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("sin red")

    entorno.transporte_supabase = httpx.MockTransport(caido)
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    assert "se usa la copia local del catálogo" in capsys.readouterr().out


def test_una_comision_que_falla_no_frena_a_las_demas(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, moodle, _ = armar(rol="coordinacion_materia")
    original = moodle.rutas["gradereport_user_get_grade_items"]

    def calificador(p: dict[str, str]) -> object:
        if p["groupid"] == "7002":
            return {
                "exception": "moodle_exception",
                "errorcode": "nopermissiontoviewgrades",
                "message": "sin permiso",
            }
        return original(p)

    moodle.rutas["gradereport_user_get_grade_items"] = calificador
    assert main(["relevar", "--curso", "9001"], entorno) == 2
    assert len(archivos(casa)) == 2
    salida = capsys.readouterr().out
    assert "FALLÓ comisión A26 C1-02 (group_id 7002): nopermissiontoviewgrades" in salida
    fallidas = informe(casa)["dictados"][0]["comisiones_fallidas"]  # type: ignore[index]
    assert fallidas[0]["group_id"] == 7002
    assert fallidas[0]["error"] == "nopermissiontoviewgrades"


def test_calificador_vacio_se_distingue_de_un_curso_sin_notas(casa: Path) -> None:
    entorno, moodle, _ = armar(rol="coordinacion_materia")
    original = moodle.rutas["gradereport_user_get_grade_items"]
    moodle.rutas["gradereport_user_get_grade_items"] = lambda p: (
        {"usergrades": []} if p["groupid"] == "7001" else original(p)
    )
    assert main(["relevar", "--curso", "9001"], entorno) == 2
    fallidas = informe(casa)["dictados"][0]["comisiones_fallidas"]  # type: ignore[index]
    assert [f["group_id"] for f in fallidas] == [7001]
    assert fallidas[0]["error"] == "calificador_vacio"


def test_token_que_no_se_puede_emitir_da_codigo_2(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, moodle, _ = armar(rol="coordinacion_materia")
    moodle.rutas.clear()
    entorno.transporte_moodle = httpx.MockTransport(
        lambda s: httpx.Response(200, json={"error": "Invalid login", "errorcode": "invalidlogin"})
    )
    assert main(["relevar", "--curso", "9001"], entorno) == 2
    assert "ErrorDeToken" in capsys.readouterr().out


def test_informe_json_sin_nombres_y_con_recuentos(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _, _ = armar(rol="coordinacion_materia")
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    texto = (casa / "salidas" / DIA / "informe.json").read_text(encoding="utf-8")
    assert sin_apellidos(texto) and "example.edu" not in texto
    datos = json.loads(texto)["dictados"][0]
    por_grupo = {c["group_id"]: c for c in datos["comisiones"]}
    assert por_grupo[7001]["alumnos"] == 4
    assert por_grupo[7001]["calificadas_sin_nota"] == 1
    assert datos["grupos_ignorados"] == [
        "R-Rosario",
        "Entrego_1er_examen",
        "A26 C1-02 (baja)",
        "Miercoles 19:00 Hs.",
    ]
    assert datos["comisiones_sin_docente"] == [7003]
    codigos = {a["codigo"] for a in datos["avisos"]}
    assert {"actividad_sin_catalogar", "comision_sin_docente", "gradingstatus_ausente"} <= codigos
    assert sin_apellidos(capsys.readouterr().out)


def test_json_imprime_el_informe_y_nada_mas(casa: Path, capsys: pytest.CaptureFixture[str]) -> None:
    entorno, _, _ = armar(rol="coordinacion_materia")
    assert main(["relevar", "--curso", "9001", "--json"], entorno) == 0
    datos = json.loads(capsys.readouterr().out)
    assert datos["catalogo"] == "supabase" and len(datos["archivos"]) == 3


def test_relevar_y_subir_en_un_paso(casa: Path) -> None:
    entorno, _, supabase = armar(rol="coordinacion_materia")
    assert main(["relevar", "--curso", "9001", "--subir"], entorno) == 0
    assert len(supabase.rpc) == 3
    assert all(a.estado == "nuevo" for a in listar_archivos(casa / "salidas"))


def test_subir_con_sin_red_es_un_error_de_uso(casa: Path) -> None:
    entorno, _, _ = armar()
    assert main(["relevar", "--subir", "--sin-red"], entorno) == 1


def test_sin_conexion_los_archivos_quedan_pendientes(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _, supabase = armar(rol="coordinacion_materia")
    supabase.respuestas_rpc = [lambda: httpx.Response(503)] * 9
    assert main(["relevar", "--curso", "9001", "--subir"], entorno) == 2
    assert len(archivos(casa)) == 3
    assert "pendientes: 3" in capsys.readouterr().out
    assert all(a.pendiente for a in listar_archivos(casa / "salidas"))


def test_el_cliente_nunca_escribe_en_moodle(casa: Path) -> None:
    entorno, moodle, _ = armar(rol="admin")
    assert main(["relevar", "--todo"], entorno) == 0
    permitidas = {
        "core_webservice_get_site_info",
        "core_enrol_get_users_courses",
        "core_enrol_get_enrolled_users",
        "core_group_get_course_groups",
        "core_group_get_course_user_groups",
        "core_course_get_contents",
        "mod_assign_get_assignments",
        "mod_assign_get_submissions",
        "mod_assign_get_grades",
        "gradereport_user_get_grade_items",
    }
    assert {nombre for nombre, _ in moodle.llamadas} <= permitidas


def test_relevar_dos_veces_el_mismo_corte_reutiliza_los_archivos(casa: Path) -> None:
    entorno, _, _ = armar(rol="coordinacion_materia")
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    primeros = {a.name: a.stat().st_mtime_ns for a in archivos(casa)}
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    assert {a.name: a.stat().st_mtime_ns for a in archivos(casa)} == primeros


def test_fallo_de_un_curso_no_aborta_los_demas_en_todo(casa: Path) -> None:
    ajeno = dictado_chico()
    ajeno.course_id = 55
    entorno, _, _ = armar(rol="admin", dictados=[ajeno, dictado_chico()])
    assert main(["relevar", "--todo"], entorno) == 0
    assert len(archivos(casa)) == 3
    assert informe(casa)["dictados_fallidos"][0]["course_id"] == 55  # type: ignore[index]


def test_modo_tutor_sin_el_servicio_de_grupos_del_usuario_recorre_los_padrones(casa: Path) -> None:
    entorno, moodle, _ = armar(rol="tutor")
    del moodle.rutas["core_group_get_course_user_groups"]
    assert main(["relevar"], entorno) == 0
    # El usuario (501) es docente solo de la comisión 7001.
    assert [a.name.split("_")[2] for a in archivos(casa)] == ["7001"]
