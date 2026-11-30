"""Arma un único archivo SQL con todas las migraciones de `supabase/migrations/`.

Es el primer camino de la guía de Supabase (change 13): se pega el archivo en el editor SQL de un
proyecto vacío. El archivo:

- corre dentro de UNA transacción (`BEGIN` ... `COMMIT`): si algo falla no queda nada a medias;
- empieza con un guardia que aborta con un mensaje claro si `public.perfil` ya existe (el proyecto ya
  está migrado: pegar de nuevo el archivo completo no debe hacer nada; para migraciones nuevas se pegan
  solo los archivos posteriores);
- lleva un encabezado con la versión del repositorio y el hash SHA-256 de cada migración, para poder
  comprobar que lo que se pegó es lo que el repositorio contiene.

La salida es determinista (sin fecha ni datos de la máquina): el mismo repositorio da el mismo archivo.

Uso (desde la raíz del repositorio):

    python herramientas/armar_migraciones.py [--salida RUTA]

Por omisión escribe `salidas/migraciones_consolidadas.sql` (la carpeta `salidas/` no se versiona).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections.abc import Sequence
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CARPETA_MIGRACIONES = RAIZ / "supabase" / "migrations"
SALIDA_POR_OMISION = RAIZ / "salidas" / "migraciones_consolidadas.sql"

_NOMBRE_VALIDO = re.compile(r"^\d{14}_[a-z0-9_]+\.sql$")
# Control de transacción en el nivel superior: en la columna 0 y con `;` (el `BEGIN` de un bloque
# plpgsql no lleva `;`, y las sentencias de su cuerpo van con sangría).
_CONTROL_TRANSACCION = re.compile(
    r"^(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION)\s*;", re.IGNORECASE | re.MULTILINE
)


class ErrorDeArmado(Exception):
    """El conjunto de migraciones no se puede consolidar de forma segura."""


def hash_sha256(contenido: bytes) -> str:
    return hashlib.sha256(contenido).hexdigest()


def listar_migraciones(carpeta: Path) -> list[Path]:
    """Archivos `.sql` en orden de nombre (el orden de aplicación)."""
    if not carpeta.is_dir():
        raise ErrorDeArmado(f"No existe la carpeta de migraciones: {carpeta}")
    archivos = sorted(carpeta.glob("*.sql"), key=lambda a: a.name)
    if not archivos:
        raise ErrorDeArmado(f"No hay migraciones .sql en {carpeta}")
    for archivo in archivos:
        if not _NOMBRE_VALIDO.match(archivo.name):
            raise ErrorDeArmado(
                f"Nombre de migración inválido (se espera AAAAMMDDHHMMSS_nombre.sql): {archivo.name}"
            )
    return archivos


def version_del_repositorio(raiz: Path) -> str:
    """Versión del `package.json` raíz (o `desconocida` si no se puede leer)."""
    try:
        datos = json.loads((raiz / "package.json").read_text(encoding="utf-8"))
        version = datos.get("version")
    except (OSError, ValueError):
        return "desconocida"
    return version if isinstance(version, str) else "desconocida"


def _contenido(archivo: Path) -> tuple[bytes, str]:
    crudo = archivo.read_bytes()
    try:
        texto = crudo.decode("utf-8")
    except UnicodeDecodeError as e:
        raise ErrorDeArmado(f"{archivo.name} no es UTF-8") from e
    if "\x00" in texto:
        raise ErrorDeArmado(f"{archivo.name} contiene bytes nulos")
    if _CONTROL_TRANSACCION.search(texto):
        raise ErrorDeArmado(
            f"{archivo.name} controla la transacción (BEGIN/COMMIT/ROLLBACK): el consolidado ya corre dentro de una"
        )
    return crudo, texto.replace("\r\n", "\n")


def armar(carpeta: Path = CARPETA_MIGRACIONES, version: str | None = None) -> str:
    """Devuelve el SQL consolidado."""
    archivos = listar_migraciones(carpeta)
    partes: list[tuple[str, str, str]] = []  # (nombre, hash, texto)
    for archivo in archivos:
        crudo, texto = _contenido(archivo)
        partes.append((archivo.name, hash_sha256(crudo), texto))
    conjunto = hash_sha256("\n".join(f"{h}  {n}" for n, h, _ in partes).encode("utf-8"))
    version_repo = (
        version if version is not None else version_del_repositorio(carpeta.parent.parent)
    )

    lineas: list[str] = [
        "-- =====================================================================================",
        "-- Tablero de coordinación: migraciones consolidadas",
        "--",
        f"-- Versión del repositorio : {version_repo}",
        f"-- Migraciones             : {len(partes)}",
        f"-- Hash del conjunto       : {conjunto}",
        "--",
        "-- Hash SHA-256 de cada archivo original (supabase/migrations/):",
    ]
    lineas.extend(f"--   {hash_}  {nombre}" for nombre, hash_, _ in partes)
    lineas += [
        "--",
        "-- Cómo usarlo: pegarlo COMPLETO en el editor SQL de un proyecto de Supabase VACÍO y ejecutarlo.",
        "-- Corre en una sola transacción: si algo falla no queda ningún cambio a medias.",
        "-- Si el proyecto ya tiene el esquema (existe public.perfil) se detiene al comienzo sin cambiar",
        "-- nada; para migraciones nuevas, pegar solo los archivos posteriores a los ya aplicados.",
        "-- Archivo generado por herramientas/armar_migraciones.py: no se edita a mano.",
        "-- =====================================================================================",
        "",
        "BEGIN;",
        "",
        "-- Guardia: este archivo es para proyectos nuevos.",
        "DO $guardia$",
        "BEGIN",
        "  IF to_regclass('public.perfil') IS NOT NULL THEN",
        "    RAISE EXCEPTION 'Este proyecto ya tiene el esquema del tablero (existe public.perfil): no se ejecuta nada. "
        "Para migraciones nuevas, pegar solo los archivos posteriores a los ya aplicados.';",
        "  END IF;",
        "END",
        "$guardia$;",
        "",
    ]
    for nombre, hash_, texto in partes:
        lineas += [
            "-- -------------------------------------------------------------------------------------",
            f"-- {nombre}",
            f"-- sha256: {hash_}",
            "-- -------------------------------------------------------------------------------------",
            texto.rstrip("\n"),
            "",
        ]
    lineas += ["COMMIT;", ""]
    return "\n".join(lineas)


def main(argv: Sequence[str] | None = None) -> int:
    analizador = argparse.ArgumentParser(
        description="Arma un único SQL con las migraciones de supabase/migrations/."
    )
    analizador.add_argument(
        "--salida",
        type=Path,
        default=SALIDA_POR_OMISION,
        help="archivo de salida (por omisión salidas/migraciones_consolidadas.sql)",
    )
    argumentos = analizador.parse_args(argv)
    try:
        sql = armar()
    except ErrorDeArmado as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    salida: Path = argumentos.salida
    salida.parent.mkdir(parents=True, exist_ok=True)
    salida.write_bytes(sql.encode("utf-8"))
    total = len(listar_migraciones(CARPETA_MIGRACIONES))
    print(f"Escrito {salida} ({total} migraciones, {len(sql.encode('utf-8'))} bytes).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
