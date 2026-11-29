# Change 2: contrato-de-datos

## Why

La skill (Python), la base (SQL), el motor de reglas y el tablero (TypeScript) se hablan solo a través del snapshot `seguimiento.snapshot`. Si el formato no está fijado, validado de la misma forma en ambos lenguajes y respaldado por datos de ejemplo, cada pieza lo interpretará a su manera y los errores aparecerán recién con datos reales de alumnos, que no se pueden usar en un repositorio público. Este change convierte la sección 4 de `docs/arquitectura.md` en un contrato ejecutable, con una única fuente de verdad (el JSON Schema), y entrega los datos sintéticos con los que se prueban los changes 3 a 8.

## What Changes

- **JSON Schema 2020-12** de `seguimiento.snapshot` v1 en `contrato/schema/`, estricto (`additionalProperties: false`, salvo el bloque `extensiones`), de modo que un campo de email o DNI sea rechazado.
- **Reglas de coherencia** que el esquema no puede expresar (claves únicas, matriz alumno × actividad completa, fechas, notas, normalización Unicode), con códigos de error estables.
- **Reglas de versionado** semántico y de convivencia de versiones mayores.
- **Hash canónico** SHA-256 sobre JSON canónico RFC 8785 sin el bloque `generado`, con vectores de prueba compartidos por Python y TypeScript.
- **Validadores** en Python (`contrato_tablero`, con `jsonschema`) y TypeScript (`@tablero/contrato`, con `ajv`) que ejecutan los mismos casos y devuelven los mismos códigos; tipos TypeScript generados del esquema y tipos Python equivalentes.
- **Corpus de ejemplos** válidos e inválidos con un manifiesto `casos.json` que usan ambos validadores y los changes 3 y 4.
- **Generador de datos sintéticos** con semilla fija (`herramientas/generador_sintetico`): 2 campus, Programación I a IV, varias comisiones y alumnos con perfiles al día, atrasado, en riesgo y abandono, en formato snapshot, con catálogo y verdad de referencia de los perfiles.

## Capabilities

### New Capabilities

- `esquema-del-snapshot`: estructura, tipos, límites y privacidad del snapshot v1 expresados en JSON Schema.
- `reglas-de-coherencia`: validaciones entre campos y códigos de error estables, comunes a todos los validadores.
- `versionado-del-contrato`: cómo cambia el contrato, qué versiones acepta un receptor y cómo conviven las mayores.
- `hash-canonico`: forma exacta de calcular el hash de idempotencia de un snapshot.
- `validadores-y-casos`: validadores Python y TypeScript con el mismo resultado sobre el mismo corpus de ejemplos, y tipos derivados.
- `generador-sintetico`: producción determinista de snapshots y catálogo ficticios con perfiles de alumnos conocidos.

### Modified Capabilities

Ninguna.

## Impact

- **Crea**: `contrato/schema/`, `contrato/ejemplos/`, `contrato/vectores/`, `contrato/src/` (TS), `contrato/python/` (paquete `contrato_tablero`), `contrato/CHANGELOG.md`, `herramientas/generador_sintetico/`.
- **Depende de**: change 1 (espacios de trabajo, CI, estructura de carpetas, guardia de datos personales).
- **Lo usan**: change 3 (catálogo sintético para el seed), change 4 (los ejemplos son el insumo de las pruebas de la RPC y el esquema define lo que valida), change 5 (la skill importa `contrato_tablero` para validar antes de subir), change 6 (comparte `contrato/` y sus vectores), change 7 (verdad de referencia de perfiles para probar la deserción) y changes 8 a 12 (tipos y datos de ejemplo del tablero).
- **Dependencias nuevas**: `jsonschema` (Python), `ajv` y `json-schema-to-typescript` (TypeScript, esta última solo de desarrollo).

## Fuera de alcance

- Persistir el snapshot (change 3 y 4) y subirlo (change 5).
- El lenguaje de reglas académicas y sus vectores (change 6): comparte la carpeta `contrato/` pero no este esquema.
- Los contratos de fuentes futuras (tutor socrático N4, Active-IA, planillas de turnos): solo se reserva `extensiones`.
- Datos sintéticos en volumen de producción: el generador los puede producir, pero solo se versiona un conjunto chico.
- Cifrado o firma del snapshot: la autenticidad la da el JWT del usuario en la subida.
