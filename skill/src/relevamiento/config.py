"""Configuración local: `.env` fuera del repositorio, campus conocidos y rutas.

Ningún valor secreto sale de este módulo: los objetos de configuración muestran `***` en su
representación y los errores nombran la clave faltante, nunca su contenido.
"""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from relevamiento.errores import ErrorConfiguracion

# Campus de la versión 1 del contrato (alias -> URL base). Los ids de curso y grupo no figuran
# acá: salen del catálogo de Supabase.
CAMPUS: dict[str, str] = {
    "tupad": "https://tup.sied.utn.edu.ar",
    "frm": "https://campustest.frm.utn.edu.ar",
}

CLAVES_SUPABASE = ("SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_EMAIL", "SUPABASE_PASSWORD")


def clave_usuario(alias: str) -> str:
    return f"MOODLE_{alias.upper()}_USUARIO"


def clave_password(alias: str) -> str:
    return f"MOODLE_{alias.upper()}_PASSWORD"


def claves_de_campus(alias: str) -> tuple[str, str]:
    return clave_usuario(alias), clave_password(alias)


def todas_las_claves() -> list[str]:
    claves: list[str] = []
    for alias in CAMPUS:
        claves.extend(claves_de_campus(alias))
    claves.extend(CLAVES_SUPABASE)
    return claves


def directorio_base() -> Path:
    """`RELEVAMIENTO_HOME` o `~/.relevamiento`."""
    propio = os.environ.get("RELEVAMIENTO_HOME")
    return Path(propio).expanduser() if propio else Path.home() / ".relevamiento"


def ruta_env() -> Path:
    """`RELEVAMIENTO_ENV` o `<home>/.env`."""
    propio = os.environ.get("RELEVAMIENTO_ENV")
    return Path(propio).expanduser() if propio else directorio_base() / ".env"


def dentro_de_un_repositorio(ruta: Path) -> bool:
    """¿Alguna carpeta ancestral de `ruta` tiene `.git`?"""
    actual = ruta.resolve().parent
    return any((carpeta / ".git").exists() for carpeta in (actual, *actual.parents))


def verificar_fuera_del_repositorio(ruta: Path) -> None:
    if dentro_de_un_repositorio(ruta):
        raise ErrorConfiguracion(
            "El archivo de credenciales está dentro de un repositorio git y no se usa. "
            "Movelo a una carpeta fuera del repositorio (por defecto ~/.relevamiento/.env) "
            "o apuntá RELEVAMIENTO_ENV a esa ruta."
        )


def leer_env(texto: str) -> dict[str, str]:
    """Parseo mínimo de `CLAVE=valor` (comentarios `#`, comillas simples o dobles opcionales)."""
    valores: dict[str, str] = {}
    for linea in texto.splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, _, valor = linea.partition("=")
        valor = valor.strip()
        if len(valor) >= 2 and valor[0] == valor[-1] and valor[0] in "\"'":
            valor = valor[1:-1]
        valores[clave.strip()] = valor
    return valores


@dataclass(frozen=True)
class CredencialesCampus:
    alias: str
    url: str
    usuario: str = field(repr=False)
    password: str = field(repr=False)

    def __repr__(self) -> str:
        return (
            f"CredencialesCampus(alias={self.alias!r}, url={self.url!r}, "
            "usuario='***', password='***')"
        )


@dataclass(frozen=True)
class CredencialesSupabase:
    url: str
    anon_key: str = field(repr=False)
    email: str = field(repr=False)
    password: str = field(repr=False)

    def __repr__(self) -> str:
        return (
            f"CredencialesSupabase(url={self.url!r}, anon_key='***', email='***', password='***')"
        )


@dataclass(frozen=True)
class Configuracion:
    """Valores del `.env` más las rutas de trabajo. Los accesores validan al usarse."""

    home: Path
    ruta_env: Path
    valores: Mapping[str, str] = field(repr=False, default_factory=dict)

    def __repr__(self) -> str:
        claves = ", ".join(f"{clave}='***'" for clave in sorted(self.valores))
        return f"Configuracion(home={str(self.home)!r}, valores={{{claves}}})"

    @classmethod
    def cargar(cls, *, exigir_archivo: bool = True) -> Configuracion:
        ruta = ruta_env()
        verificar_fuera_del_repositorio(ruta)
        valores: dict[str, str] = {}
        if ruta.is_file():
            valores = leer_env(ruta.read_text(encoding="utf-8"))
        elif exigir_archivo:
            raise ErrorConfiguracion(
                "No hay archivo de credenciales: ejecutá «python -m relevamiento configurar» "
                "en tu terminal (se crea en ~/.relevamiento/.env)."
            )
        return cls(home=directorio_base(), ruta_env=ruta, valores=valores)

    def _clave(self, nombre: str) -> str:
        valor = self.valores.get(nombre, "")
        if not valor:
            raise ErrorConfiguracion(f"Falta la clave {nombre} en el archivo de credenciales.")
        return valor

    def campus_configurados(self) -> list[str]:
        """Alias con usuario y contraseña de Moodle completos."""
        return [
            alias
            for alias in CAMPUS
            if all(self.valores.get(clave) for clave in claves_de_campus(alias))
        ]

    def moodle(self, alias: str) -> CredencialesCampus:
        if alias not in CAMPUS:
            raise ErrorConfiguracion(f"Campus desconocido: {alias}.")
        return CredencialesCampus(
            alias=alias,
            url=CAMPUS[alias],
            usuario=self._clave(clave_usuario(alias)),
            password=self._clave(clave_password(alias)),
        )

    def supabase(self) -> CredencialesSupabase:
        return CredencialesSupabase(
            url=self._clave("SUPABASE_URL").rstrip("/"),
            anon_key=self._clave("SUPABASE_ANON_KEY"),
            email=self._clave("SUPABASE_EMAIL"),
            password=self._clave("SUPABASE_PASSWORD"),
        )

    @property
    def ruta_catalogo(self) -> Path:
        return self.home / "catalogo.json"

    @property
    def ruta_escalas(self) -> Path:
        return self.home / "escalas.json"

    @property
    def carpeta_salidas(self) -> Path:
        return self.home / "salidas"
