"""`subir`, `validar` y `estado`: copia local, registro, rechazos, reintentos y privacidad."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest

from ayudas import armar, sin_apellidos
from relevamiento.cli import main
from relevamiento.comandos.entorno import Entorno
from relevamiento.salidas import (
    carpeta_del_dia,
    guardar_snapshot,
    leer_registro,
    listar_archivos,
    nombre_de_archivo,
)
from relevamiento.validacion import validar_archivo, validar_documento
from simulado import ServidorSupabase, rechazo

DIA = "2026-11-29"


def preparar(casa: Path, rol: str = "coordinacion_materia") -> tuple[Entorno, ServidorSupabase]:
    entorno, _, supabase = armar(rol=rol)
    assert main(["relevar", "--curso", "9001"], entorno) == 0
    return entorno, supabase


def carpeta(casa: Path) -> Path:
    return casa / "salidas" / DIA


def archivos(casa: Path) -> list[Path]:
    return sorted(p for p in carpeta(casa).glob("*.json") if p.name != "informe.json")


# -- copia local ---------------------------------------------------------------------------------


def test_nombre_de_archivo_y_carpeta_del_dia(casa: Path) -> None:
    preparar(casa)
    nombres = [a.name for a in archivos(casa)]
    assert len(nombres) == 3
    for nombre in nombres:
        alias, curso, grupo, corte, hash12 = nombre.removesuffix(".json").split("_")
        assert (alias, curso, corte) == ("tupad", "9001", "20261129T100000")
        assert grupo in {"7001", "7002", "7003"} and len(hash12) == 12
    documento = json.loads(archivos(casa)[0].read_text(encoding="utf-8"))
    assert nombre_de_archivo(documento) == archivos(casa)[0].name
    assert carpeta_del_dia(casa / "salidas", documento) == carpeta(casa)


def test_el_archivo_guardado_no_se_modifica(casa: Path) -> None:
    preparar(casa)
    ruta = archivos(casa)[0]
    documento = json.loads(ruta.read_text(encoding="utf-8"))
    antes = ruta.read_bytes()
    assert guardar_snapshot(casa / "salidas", documento) == ruta
    assert ruta.read_bytes() == antes
    with pytest.raises(PermissionError):
        ruta.write_text("otra cosa", encoding="utf-8")


def test_salidas_y_env_estan_ignorados_por_git() -> None:
    raiz = Path(__file__).resolve().parents[2]
    ignorados = (raiz / ".gitignore").read_text(encoding="utf-8").splitlines()
    for patron in ("salidas/", ".env", ".relevamiento/"):
        assert patron in ignorados


# -- subir ---------------------------------------------------------------------------------------


def test_subida_nueva_queda_en_el_registro_con_el_hash(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, supabase = preparar(casa)
    assert main(["subir"], entorno) == 0
    assert "subidos: 3 nuevos, 0 duplicados" in capsys.readouterr().out
    registro = leer_registro(carpeta(casa))
    assert [r["estado"] for r in registro] == ["nuevo"] * 3
    hashes = {json.loads(a.read_text(encoding="utf-8"))["generado"]["hash"] for a in archivos(casa)}
    assert {r["hash"] for r in registro} == hashes
    assert len(supabase.rpc) == 3
    assert main(["subir"], entorno) == 0
    assert len(supabase.rpc) == 3  # nada pendiente


def test_snapshot_repetido_es_duplicado_y_correcto(casa: Path) -> None:
    entorno, supabase = preparar(casa)
    ruta = str(archivos(casa)[0])
    assert main(["subir", ruta], entorno) == 0
    assert main(["subir", ruta], entorno) == 0
    assert [r["estado"] for r in leer_registro(carpeta(casa))] == ["nuevo", "duplicado"]
    assert supabase.rpc[0] == supabase.rpc[1]


def test_rechazo_por_alcance_continua_y_termina_con_4(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, supabase = preparar(casa)
    supabase.respuestas_rpc = [rechazo("SIN_ALCANCE", "sin alcance sobre la comisión")]
    assert main(["subir"], entorno) == 4
    estados = [r["estado"] for r in leer_registro(carpeta(casa))]
    assert estados == ["rechazado", "nuevo", "nuevo"]
    assert "SIN_ALCANCE" in capsys.readouterr().out
    assert [r["motivo"] for r in leer_registro(carpeta(casa))][0].startswith("SIN_ALCANCE")


def test_falla_transitoria_502_y_luego_200(casa: Path) -> None:
    entorno, supabase = preparar(casa)
    supabase.respuestas_rpc = [lambda: httpx.Response(502)]
    assert main(["subir"], entorno) == 0
    assert [r["estado"] for r in leer_registro(carpeta(casa))] == ["nuevo"] * 3


def test_falla_persistente_deja_pendiente_y_sube_los_demas(casa: Path) -> None:
    entorno, supabase = preparar(casa)
    supabase.respuestas_rpc = [lambda: httpx.Response(503)] * 3
    assert main(["subir"], entorno) == 2
    pendientes = [a for a in listar_archivos(casa / "salidas") if a.pendiente]
    assert len(pendientes) == 1
    assert main(["subir"], entorno) == 0  # reintento posterior
    assert not [a for a in listar_archivos(casa / "salidas") if a.pendiente]


def test_el_reintento_posterior_sube_el_archivo_tal_cual_fue_guardado(casa: Path) -> None:
    entorno, supabase = preparar(casa)
    guardados = {a.name: a.read_bytes() for a in archivos(casa)}
    assert main(["subir"], entorno) == 0
    for cuerpo, nombre in zip(supabase.rpc, sorted(guardados), strict=True):
        assert json.loads(guardados[nombre]) == cuerpo["p_snapshot"]


def test_jwt_vencido_durante_la_subida_se_renueva(casa: Path) -> None:
    entorno, supabase = preparar(casa)
    disparado: list[int] = []

    def vencer(n: int) -> None:
        if n == 2 and not disparado:
            disparado.append(n)
            supabase.vencer_jwt()

    supabase.antes_de_ingestar = vencer
    antes = supabase.logins
    assert main(["subir"], entorno) == 0
    assert supabase.logins == antes + 2  # el login de `subir` y la renovación
    assert [r["estado"] for r in leer_registro(carpeta(casa))] == ["nuevo"] * 3


def test_credenciales_de_supabase_invalidas_terminan_con_1(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _ = preparar(casa)
    texto = (casa / ".env").read_text(encoding="utf-8")
    (casa / ".env").write_text(texto.replace("clave-supabase-de-prueba", "mala"), encoding="utf-8")
    assert main(["subir"], entorno) == 1
    salida = capsys.readouterr().out
    assert "tutor.uno@example.edu" not in salida and "mala" not in salida


def test_un_snapshot_invalido_no_se_sube_y_da_codigo_3(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, supabase = preparar(casa)
    ruta = archivos(casa)[0]
    documento = json.loads(ruta.read_text(encoding="utf-8"))
    documento["comisiones"][0]["alumnos"][0]["apellido"] = "ana@example.edu"
    corrupto = carpeta(casa) / "tupad_9001_7001_20261129T100000_aaaaaaaaaaaa.json"
    corrupto.write_text(json.dumps(documento), encoding="utf-8")
    ruta.chmod(0o600)
    ruta.unlink()
    assert main(["subir"], entorno) == 3
    assert len(supabase.rpc) == 2
    assert "inválido" in capsys.readouterr().out


def test_sin_pendientes_lo_dice(casa: Path, capsys: pytest.CaptureFixture[str]) -> None:
    entorno, _, _ = armar()
    assert main(["subir"], entorno) == 0
    assert "No hay snapshots pendientes" in capsys.readouterr().out


# -- validar -------------------------------------------------------------------------------------


def test_validar_la_carpeta_del_dia(casa: Path, capsys: pytest.CaptureFixture[str]) -> None:
    entorno, _ = preparar(casa)
    assert main(["validar"], entorno) == 0
    assert "3 archivos revisados, 0 inválidos" in capsys.readouterr().out


def corromper(ruta: Path, cambio: Callable[[dict[str, Any]], None]) -> Path:
    documento = json.loads(ruta.read_text(encoding="utf-8"))
    cambio(documento)
    destino = ruta.parent / "tupad_9001_7001_20261129T100000_bbbbbbbbbbbb.json"
    destino.write_text(json.dumps(documento, ensure_ascii=False), encoding="utf-8")
    return destino


def test_resultado_de_actividad_inexistente_da_el_codigo_del_contrato(casa: Path) -> None:
    preparar(casa)

    def cambio(d: dict[str, Any]) -> None:
        d["comisiones"][0]["alumnos"][0]["resultados"][0]["cmid"] = 999

    destino = corromper(archivos(casa)[0], cambio)
    errores = {(e.codigo, e.ruta) for e in validar_archivo(destino)}
    assert ("RESULTADO_ACTIVIDAD_INEXISTENTE", "/comisiones/0/alumnos/0/resultados/0") in errores


def test_email_colado_se_senala_sin_repetir_el_texto(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _ = preparar(casa)

    def cambio(d: dict[str, Any]) -> None:
        d["comisiones"][0]["alumnos"][0]["apellido"] = "ana@example.edu"

    destino = corromper(archivos(casa)[0], cambio)
    errores = validar_archivo(destino)
    assert any(
        e.codigo == "DATO_PERSONAL_CORREO" and e.ruta == "/comisiones/0/alumnos/0/apellido"
        for e in errores
    )
    assert main(["validar", str(destino)], entorno) == 3
    assert "ana@example.edu" not in capsys.readouterr().out


def test_numero_que_parece_dni_se_detecta() -> None:
    documento = {
        "a": ["x", {"b": "documento 12345678 del alumno"}],
        "c": "12.345.678",
        "h": "ab12345678cd",
    }
    rutas = {(e.codigo, e.ruta) for e in validar_documento(documento)}
    assert ("DATO_PERSONAL_DNI", "/a/1/b") in rutas and ("DATO_PERSONAL_DNI", "/c") in rutas
    assert not any(ruta == "/h" for _, ruta in rutas)


def test_validar_pendientes_y_json_invalido(casa: Path, capsys: pytest.CaptureFixture[str]) -> None:
    entorno, _ = preparar(casa)
    roto = carpeta(casa) / "tupad_9001_7001_20261129T100000_cccccccccccc.json"
    roto.write_text("{no es json", encoding="utf-8")
    assert main(["validar", "--pendientes"], entorno) == 3
    assert "JSON_INVALIDO" in capsys.readouterr().out


# -- estado --------------------------------------------------------------------------------------


def test_estado_con_pendientes_sugiere_subir(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _ = preparar(casa)
    assert main(["estado"], entorno) == 0
    salida = capsys.readouterr().out
    assert "pendientes: 3" in salida and "subir" in salida
    assert "A26 C1-02" in salida  # comisiones del catálogo visible
    assert sin_apellidos(salida)


def test_estado_tras_subir_muestra_fechas_y_antiguedad(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, _ = preparar(casa)
    assert main(["subir"], entorno) == 0
    capsys.readouterr()
    assert main(["estado", "--sin-red", "--json"], entorno) == 0
    datos = json.loads(capsys.readouterr().out)
    assert datos["pendientes"] == 0
    fila = next(f for f in datos["comisiones"] if f["group_id"] == 7001)
    assert fila["ultimo_aceptado"] == "2026-11-29T10:00:00-03:00"
    assert fila["antiguedad_horas"] == 0.0


def test_estado_sin_red_no_llama_a_supabase(casa: Path) -> None:
    entorno, supabase = preparar(casa)
    llamadas = len(supabase.solicitudes)
    assert main(["estado", "--sin-red"], entorno) == 0
    assert len(supabase.solicitudes) == llamadas


def test_estado_incorpora_lo_aceptado_por_supabase(
    casa: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    entorno, supabase = preparar(casa)
    capsys.readouterr()
    supabase.cargas = [
        {
            "fecha_corte": "2026-11-28T09:00:00-03:00",
            "comision": {
                "moodle_group_id": 7002,
                "dictado": {"moodle_course_id": 9001, "campus": {"alias": "tupad"}},
            },
        }
    ]
    assert main(["estado", "--json"], entorno) == 0
    datos = json.loads(capsys.readouterr().out)
    fila = next(f for f in datos["comisiones"] if f["group_id"] == 7002)
    assert fila["ultimo_aceptado"] == "2026-11-28T09:00:00-03:00"
    assert fila["antiguedad_horas"] == 25.0
