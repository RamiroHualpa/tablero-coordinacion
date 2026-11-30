"""Casos positivos y negativos por regla. Los datos se arman en memoria, nunca como literales."""

from guardia_datos.reglas import (
    analizar_linea,
    enmascarar,
    es_archivo_prohibido,
)

ARROBA = "@"


def reglas_de(ruta: str, linea: str) -> list[str]:
    return [h.regla for h in analizar_linea(ruta, linea)]


# --- email -----------------------------------------------------------------------------------


def test_email_sintetico_no_es_infraccion() -> None:
    for dominio in ("example.edu", "example.com", "example.org", "example.net", "aula.example.edu"):
        assert reglas_de("a.md", f"ana.perez{ARROBA}{dominio}") == []


def test_email_real_es_infraccion() -> None:
    linea = "contacto: ana.perez" + ARROBA + "gmail" + ".com"
    assert reglas_de("a.md", linea) == ["email"]


def test_dominio_que_solo_termina_parecido_no_se_acepta() -> None:
    assert reglas_de("a.md", "ana" + ARROBA + "noexample.edu") == ["email"]


def test_referencias_de_paquetes_no_son_emails() -> None:
    assert reglas_de("a.yml", "uses: actions/checkout" + ARROBA + "v4") == []
    assert reglas_de("a.md", "react" + ARROBA + "19.3.1 y vite" + ARROBA + "8.4.0") == []
    assert reglas_de("a.json", '"node_modules/' + ARROBA + 'types/node": {}') == []


# --- jwt -------------------------------------------------------------------------------------


def test_jwt_es_infraccion() -> None:
    jwt = "ey" + "Jhbgcioi.abcdefghijk.lmnopqrstuv"
    assert reglas_de("config.json", f'"clave": "{jwt}"') == ["jwt"]


def test_texto_normal_no_es_jwt() -> None:
    assert reglas_de("a.md", "la cabecera empieza con eyJ solamente") == []
    assert reglas_de("a.md", "a.b.c") == []


# --- token -----------------------------------------------------------------------------------


def test_prefijos_de_claves_con_cuerpo_largo_son_infraccion() -> None:
    cuerpo = "A1b2C3d4E5f6G7h8I9j0K1l2"
    for prefijo in ("sb_secret_", "sbp_", "ghp_", "github_pat_", "sk-"):
        assert reglas_de("a.txt", f"clave {prefijo}{cuerpo}") == ["token"], prefijo
    assert reglas_de("a.txt", "AKIA" + "ABCDEFGHIJKLMNOP") == ["token"]


def test_prefijos_solos_en_prosa_no_son_infraccion() -> None:
    assert reglas_de("a.md", "claves con prefijo `sb_secret_`, `sbp_`, `ghp_` o `sk-`") == []
    assert reglas_de("a.md", "AKIA es el prefijo de AWS") == []


def test_token_de_moodle_de_32_hexadecimales_es_infraccion() -> None:
    hexa = "0123456789abcdef" * 2
    assert reglas_de("a.md", f"https://campus.example.edu/x?wstoken={hexa}") == ["token"]
    assert reglas_de("a.md", f"token={hexa}") == ["token"]


def test_hash_sha256_de_64_hexadecimales_no_es_token() -> None:
    hexa = "0123456789abcdef" * 4
    assert reglas_de("a.md", f"hash: {hexa}") == []
    assert reglas_de("a.md", f"token={hexa}") == []


# --- asignacion-secreta ----------------------------------------------------------------------


def test_asignacion_con_valor_es_infraccion() -> None:
    for nombre in (
        "SERVICE" + "_ROLE_KEY",
        "DB_PASS" + "WORD",
        "CLIENT_SE" + "CRET",
        "MI_TO" + "KEN",
    ):
        assert reglas_de("config.txt", f"{nombre}=valorSecreto123") == ["asignacion-secreta"]
    assert reglas_de("config.txt", "DB_PASS" + 'WORD = "valorSecreto123"') == ["asignacion-secreta"]


def test_asignacion_vacia_o_con_marcador_no_es_infraccion() -> None:
    assert reglas_de("a.yml", "SERVICE" + "_ROLE_KEY=") == []
    assert reglas_de("a.md", "SERVICE" + "_ROLE_KEY=<SERVICE_ROLE>") == []
    assert reglas_de("a.yml", "TOK" + "EN: ${{ secrets.X }}") == []
    assert reglas_de("a.py", "TOK" + "EN = os.environ") == []
    assert reglas_de("a.md", "MI_PASS" + "WORD=xxxxxxxx") == []


def test_asignacion_en_env_example_queda_exenta() -> None:
    assert reglas_de(".env.example", "MI_TO" + "KEN=valorSecreto123") == []
    assert reglas_de("app/.env.example", "MI_TO" + "KEN=valorSecreto123") == []


# --- archivo-prohibido ------------------------------------------------------------------------


def test_archivos_prohibidos() -> None:
    for ruta in (
        ".env",
        "app/.env.local",
        ".env.production",
        "salidas/2026-12-01/comision-1.json",
        "skill/salidas/x.txt",
        "config.local.json",
        "a/b/mio.local.json",
    ):
        assert es_archivo_prohibido(ruta), ruta


def test_archivos_no_prohibidos() -> None:
    for ruta in (
        ".env.example",
        "app/.env.example",
        "docs/salidas.md",
        "src/salidas_utiles.py",
        "environment.json",
        "config.json",
    ):
        assert not es_archivo_prohibido(ruta), ruta


# --- enmascarado ------------------------------------------------------------------------------


def test_enmascarar_muestra_solo_seis_caracteres() -> None:
    valor = "abcdefghijklmnopqrstuvwxyz"
    enmascarado = enmascarar(valor)
    assert enmascarado == "abcdef…"
    assert "ghij" not in enmascarado


def test_email_en_linea_larga_es_lineal() -> None:
    """Una línea de cientos de KB (como un ejemplo inválido del contrato) tarda menos de 1 s."""
    import time

    larga = "a" * 300_000
    inicio = time.perf_counter()
    assert reglas_de("x.json", larga) == []
    assert reglas_de("x.json", larga + ARROBA + "b" * 100_000) == []
    assert reglas_de("x.json", larga + " persona" + ARROBA + "dominio-real.com") == ["email"]
    assert time.perf_counter() - inicio < 1.0
