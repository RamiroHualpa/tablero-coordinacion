# Tareas: contrato-de-datos

## 1. Esquema y catálogo de códigos

- [x] 1.1 Escribir `contrato/schema/seguimiento.snapshot.v1.schema.json` con todas las propiedades, patrones, límites y `additionalProperties: false`; verificar que valida contra el metaesquema de draft 2020-12.
- [x] 1.2 Escribir `contrato/codigos.json` con los 21 códigos de la fase de versión, entrada, esquema y coherencia (incluido `ACCESO_INCOHERENTE`); verificar con una prueba que cada código tiene descripción y fase.
- [x] 1.3 Escribir `contrato/CHANGELOG.md` (entrada 1.0.0) y `contrato/schema/huellas.json`; verificar que la prueba de huella falla al alterar el esquema sin tocar la versión.
- [x] 1.4 Documentar el contrato en `contrato/README.md` (campos, reglas de matriz completa, versionado, privacidad); verificar que el ejemplo mínimo del README es válido ejecutándolo con el validador.

## 2. Hash canónico y vectores

- [x] 2.1 Implementar `canonizar` y `calcular_hash` en `contrato_tablero` (orden UTF-16, formato de números ECMAScript, escapes); verificar con pruebas unitarias de cada regla de la spec.
- [x] 2.2 Implementar `canonizar` y `calcularHash` en `@tablero/contrato` (Web Crypto); verificar con las mismas pruebas unitarias.
- [x] 2.3 Escribir `contrato/vectores/hash.json` (tildes, plano no básico, números 80.0 / 0.5 / -0 / 0.0001, claves `￿` y U+1F600, anidación, listas vacías, escapes); verificar que ambos lenguajes dan cadena canónica y hash esperados.

## 3. Validador Python

- [x] 3.1 Crear `contrato/python/pyproject.toml` (paquete `contrato_tablero`, `jsonschema`, `force-include` del esquema) y `tipos.py` con los `TypedDict`; verificar con la prueba que compara claves de los tipos con las del esquema.
- [x] 3.2 Implementar `validar` y `validar_texto` (versión, esquema, coherencia, `JSON_INVALIDO`) con la lista de errores `{codigo, ruta, mensaje}`; verificar con pruebas por cada regla de `reglas-de-coherencia`.
- [x] 3.3 Implementar el control de tamaños y de textos NFC / sustitutos; verificar con casos de la spec.
- [x] 3.4 Cerrar con `ruff`, `mypy` estricto y `pytest` en `contrato/python`; verificar código 0 con `python herramientas/verificar.py`.

## 4. Validador TypeScript y tipos

- [x] 4.1 Agregar `ajv` (variante 2020) y `json-schema-to-typescript` a `@tablero/contrato`; generar `src/tipos.generado.ts` con `npm run generar -w contrato`; verificar que una segunda generación no produce diferencias.
- [x] 4.2 Implementar `validar` con las mismas fases y códigos que Python; verificar con pruebas por cada regla de coherencia.
- [x] 4.3 Exportar la API pública (`validar`, `canonizar`, `calcularHash`, `VERSIONES_SOPORTADAS`, tipos); verificar con una prueba de importación desde `@tablero/app`.
- [x] 4.4 Agregar a la CI la verificación de tipos generados (`generar` + `git diff --exit-code`); verificar que falla al editar el esquema sin regenerar.

## 5. Corpus de ejemplos y conformidad

- [x] 5.1 Escribir `construir_ejemplos.py` que arma los ejemplos válidos y deriva los inválidos de a un defecto recalculando el hash; verificar que regenerar produce archivos idénticos.
- [x] 5.2 Generar `contrato/ejemplos/{validos,invalidos}/` y `casos.json` con al menos 6 válidos y un inválido por cada código; verificar con una prueba que cada código del catálogo tiene un caso y que no hay archivos huérfanos.
- [x] 5.3 Escribir la prueba de conformidad de Python sobre `casos.json`; verificar que pasa los 100 % de los casos.
- [x] 5.4 Escribir la prueba de conformidad de TypeScript sobre `casos.json`; verificar que pasa los mismos casos con los mismos códigos.
- [x] 5.5 Agregar la prueba de desempeño (30 × 30 en menos de 200 ms; 1500 × 100 en menos de 5 s) en ambos lenguajes; verificar los tiempos en la CI (medidos en local: Python 111 ms y 287 ms, TypeScript 8 ms y 684 ms; falta la primera corrida de la CI).

## 6. Generador de datos sintéticos

- [x] 6.1 Crear el paquete `generador_sintetico` en `herramientas/` con el derivador de subsemillas, las listas de nombres ficticios y la configuración de campus, materias y comisiones; verificar con una prueba de determinismo (dos ejecuciones idénticas).
- [x] 6.2 Implementar el modelo de perfiles y trayectorias (`al_dia`, `atrasado`, `en_riesgo`, `abandono`, `baja`) y la generación de actividades; verificar con pruebas de las condiciones de cada perfil de la spec.
- [x] 6.2b Hacer que el generador informe `acceso_materia` y `acceso_campus` (`registrado` con fecha para quien ingresó, `nunca` con `null` para quien no, y algunos `sin_dato` con `null`); verificar que los perfiles `abandono` y `baja` incluyen casos de `nunca` y que ningún documento produce `ACCESO_INCOHERENTE`.
- [x] 6.3 Implementar la generación de snapshots (matriz completa, hash, validación interna) y de `catalogo.json`, `perfiles.json` y `manifiesto.json`; verificar que ambos validadores aceptan el 100 % de la salida.
- [x] 6.4 Implementar `--cortes N` encadenados y el perfil `volumen`; verificar la coherencia entre cortes (ninguna entrega desaparece) y las cantidades del perfil.
- [x] 6.5 Generar y versionar el conjunto `chico` en `contrato/ejemplos/sinteticos/` (menos de 2 MiB); verificar con la prueba de regeneración y con la guardia de datos personales.

## 7. Cierre del change

- [x] 7.1 Ejecutar `npm test`, `npm run build` y `python herramientas/verificar.py` completos; verificar que todo queda en verde en la CI. (CI de GitHub en verde en 876a9ae y 6e3fdd7, Python 3.11 y 3.14.)
- [x] 7.2 Agregar a `THIRD_PARTY_NOTICES.md` las dependencias nuevas (`jsonschema`, `ajv`, `json-schema-to-typescript`); verificar que figuran con su licencia.
