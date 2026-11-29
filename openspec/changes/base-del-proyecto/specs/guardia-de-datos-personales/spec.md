# Spec Delta

## Purpose

Impide que datos personales, secretos o salidas locales lleguen a un repositorio público, con un control automático que corre en CI y antes de cada commit.

## ADDED Requirements

### Requirement: Alcance del análisis
La guardia SHALL analizar los archivos de texto que Git versiona o versionaría (rastreados y no ignorados), ignorar los binarios y los archivos de la lista de permitidos, y no requerir dependencias fuera de la biblioteca estándar de Python.

#### Scenario: Archivo ignorado
- **WHEN** existe `salidas/2026-12-01/x.json` listado en `.gitignore`
- **THEN** la guardia no lo analiza

#### Scenario: Archivo nuevo sin agregar
- **WHEN** existe un archivo nuevo, no ignorado y todavía sin `git add`
- **THEN** la guardia lo analiza igual

### Requirement: Emails
La guardia SHALL fallar si encuentra una dirección de email cuyo dominio no sea `example.com`, `example.org`, `example.net`, `example.edu` ni un subdominio de ellos.

#### Scenario: Email sintético
- **WHEN** un archivo contiene `ana.perez@example.edu`
- **THEN** la guardia no informa infracción

#### Scenario: Email real
- **WHEN** un archivo contiene una dirección en un dominio distinto
- **THEN** la guardia informa la regla `email` con ruta y número de línea y termina con código 1

#### Scenario: Atribución de código portado
- **WHEN** `THIRD_PARTY_NOTICES.md` contiene un email de un autor externo y figura en la lista de permitidos con su motivo
- **THEN** la guardia no informa infracción para ese archivo y esa regla

### Requirement: Secretos y tokens
La guardia SHALL fallar ante JWT (tres segmentos base64url que empiezan con `eyJ`), claves con prefijo `sb_secret_`, `sbp_`, `ghp_`, `github_pat_`, `sk-`, `AKIA`, parámetros `wstoken=` o `token=` con 32 hexadecimales y asignaciones de `SERVICE_ROLE`, `PASSWORD`, `SECRET` o `TOKEN` con un valor no vacío en archivos que no sean `.env.example`.

#### Scenario: JWT pegado en un archivo
- **WHEN** un archivo de configuración contiene un JWT
- **THEN** la guardia informa la regla `jwt` y no imprime el valor, solo sus primeros 6 caracteres seguidos de puntos suspensivos

#### Scenario: Clave anon documentada
- **WHEN** una guía muestra la forma de la clave con el marcador `<ANON_KEY>`
- **THEN** la guardia no informa infracción

### Requirement: Archivos prohibidos
La guardia SHALL fallar si Git versiona o versionaría un archivo `.env` o `.env.*` distinto de `.env.example`, cualquier archivo bajo una carpeta `salidas/` o un archivo `*.local.json`.

#### Scenario: Entorno local agregado por error
- **WHEN** se fuerza con `git add -f .env`
- **THEN** la guardia informa la regla `archivo-prohibido` aunque `.gitignore` lo excluya

### Requirement: Lista de permitidos acotada
La lista de permitidos SHALL ser un archivo versionado donde cada entrada indique ruta, regla y motivo, y la guardia SHALL fallar si una entrada no tiene motivo o apunta a un archivo inexistente.

#### Scenario: Entrada sin motivo
- **WHEN** la lista contiene una entrada con `motivo` vacío
- **THEN** la guardia termina con código 2 y un mensaje de configuración inválida

### Requirement: Informe y códigos de salida
La guardia SHALL imprimir una línea por infracción con ruta, número de línea y regla, terminar con código 0 si no hay infracciones, 1 si las hay y 2 si falla su propia configuración, y SHALL poder ejecutarse como hook `pre-commit` sin instalar nada adicional.

#### Scenario: Sin infracciones
- **WHEN** el repositorio está limpio
- **THEN** imprime «sin infracciones» con la cantidad de archivos analizados y termina con código 0

#### Scenario: Pruebas de la propia guardia
- **WHEN** corre `pytest` en `herramientas/`
- **THEN** hay al menos un caso positivo y uno negativo por cada regla, con datos construidos en el momento y no guardados como archivos del repositorio
