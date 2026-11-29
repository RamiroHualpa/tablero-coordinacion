# Spec Delta

## Purpose

Deja el paquete Python de la skill instalable, con lint, tipos y pruebas configurados, para que el change 5 agregue los comandos de relevamiento sin tocar la infraestructura.

## ADDED Requirements

### Requirement: Paquete instalable
El paquete `relevamiento` SHALL vivir en `skill/src/relevamiento/`, tener versión única declarada en `pyproject.toml` y expuesta como `relevamiento.__version__`, y publicar el comando de consola `relevamiento`.

#### Scenario: Versión por línea de comandos
- **WHEN** se ejecuta `relevamiento --version`
- **THEN** imprime `relevamiento <versión>` con la misma versión de `pyproject.toml` y termina con código 0

#### Scenario: Ejecución como módulo
- **WHEN** se ejecuta `python -m relevamiento --version`
- **THEN** produce la misma salida que el comando de consola

### Requirement: Subcomandos reservados
El comando SHALL reservar los nombres `configurar`, `descubrir`, `relevar`, `validar`, `subir` y `estado`, y mientras no estén implementados SHALL terminar con código 2 y un mensaje que indique el change que los implementa.

#### Scenario: Subcomando todavía no implementado
- **WHEN** se ejecuta `relevamiento relevar`
- **THEN** imprime que se implementa en el change `skill-de-relevamiento` y termina con código 2

#### Scenario: Subcomando inexistente
- **WHEN** se ejecuta `relevamiento inventado`
- **THEN** imprime la lista de subcomandos válidos y termina con código 2

### Requirement: Calidad configurada
El `pyproject.toml` SHALL configurar ruff (longitud de línea 100, reglas `E`, `F`, `I`, `B`, `UP`, `SIM`), mypy en modo estricto y pytest con la carpeta `tests/`, y el código SHALL estar tipado por completo.

#### Scenario: Verificación completa
- **WHEN** se ejecutan `ruff check`, `ruff format --check`, `mypy` y `pytest` en `skill/`
- **THEN** los cuatro terminan con código 0

### Requirement: Sin dependencias en tiempo de ejecución todavía
El armazón SHALL declarar cero dependencias de ejecución, para que cada dependencia (por ejemplo `httpx` o `jsonschema`) se agregue en el change que la usa y quede justificada allí.

#### Scenario: Instalación mínima
- **WHEN** se instala `skill/` sin extras
- **THEN** pip no instala ningún paquete de terceros
