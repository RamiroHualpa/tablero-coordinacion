# Spec Delta

## Purpose

Garantiza que el contrato se valide igual en Python y en TypeScript, con un corpus único de ejemplos válidos e inválidos, y que los tipos del código deriven del esquema y no puedan separarse de él.

## ADDED Requirements

### Requirement: Corpus de ejemplos y manifiesto
`contrato/ejemplos/validos/` y `contrato/ejemplos/invalidos/` SHALL contener los snapshots de prueba, y `contrato/ejemplos/casos.json` SHALL listar cada archivo con `valido` (booleano), `codigos` (conjunto de códigos esperados) y `rutas` (JSON Pointers que deben aparecer entre los errores).

#### Scenario: Cobertura mínima
- **WHEN** se revisa el manifiesto
- **THEN** hay al menos 6 ejemplos válidos (mínimo, completo, varias comisiones, con extensiones, con escala no numérica y con Unicode) y al menos un ejemplo inválido por cada código del catálogo `contrato/codigos.json`

#### Scenario: Defecto único
- **WHEN** se abre un ejemplo inválido
- **THEN** difiere de un ejemplo válido en un solo defecto y su hash está recalculado para que el único error sea el buscado, salvo el ejemplo de `HASH_NO_COINCIDE`

### Requirement: Validador Python
El paquete `contrato_tablero` SHALL exponer `validar(documento)` y `validar_texto(texto)` que devuelven un resultado con `valido` y `errores`, `canonizar(valor)`, `calcular_hash(documento)` y `VERSIONES_SOPORTADAS`, usando `jsonschema` con el esquema empaquetado.

#### Scenario: Validar un archivo de ejemplo
- **WHEN** se llama `validar_texto` con el contenido de un ejemplo inválido por `MATRIZ_INCOMPLETA`
- **THEN** devuelve `valido` falso y un error con ese código y la ruta del alumno

#### Scenario: JSON mal formado
- **WHEN** el texto no es JSON
- **THEN** devuelve un único error `JSON_INVALIDO` en la ruta vacía

### Requirement: Validador TypeScript
El paquete `@tablero/contrato` SHALL exponer `validar(documento)`, `canonizar(valor)`, `calcularHash(documento)` (asíncrona, basada en Web Crypto), `VERSIONES_SOPORTADAS` y los tipos del snapshot, usando `ajv` con el mismo esquema, y SHALL funcionar en Node 22 y en el navegador.

#### Scenario: Uso en el navegador
- **WHEN** la app llama `calcularHash` en un navegador moderno
- **THEN** obtiene el mismo hash que el validador Python para el mismo documento

### Requirement: Resultados idénticos
Para todo caso del manifiesto, los dos validadores SHALL coincidir en `valido` y en el conjunto de códigos, y cada ruta esperada SHALL aparecer entre los errores de ambos.

#### Scenario: Corrida de conformidad
- **WHEN** corren las pruebas de Python y de TypeScript sobre `casos.json`
- **THEN** ambas pasan los mismos casos y una divergencia entre validadores hace fallar la prueba de uno de los dos

#### Scenario: Caso nuevo sin manifiesto
- **WHEN** se agrega un archivo a `ejemplos/` sin entrada en `casos.json`
- **THEN** una prueba falla indicando el archivo huérfano

### Requirement: Tipos derivados del esquema
Los tipos de TypeScript SHALL generarse a partir del JSON Schema y versionarse en `contrato/src/tipos.generado.ts`, y los tipos Python SHALL ser `TypedDict` que declaran las mismas propiedades que el esquema, verificadas por una prueba.

#### Scenario: Tipos desactualizados
- **WHEN** cambia el esquema y no se regenera `tipos.generado.ts`
- **THEN** una verificación de la CI falla al detectar diferencias tras regenerar

#### Scenario: Propiedad nueva en el esquema
- **WHEN** el esquema agrega una propiedad y el `TypedDict` correspondiente no la declara
- **THEN** la prueba de correspondencia falla

### Requirement: Empaquetado del esquema
El paquete Python SHALL incluir una copia del esquema generada en la construcción desde `contrato/schema/` y NO SHALL mantener un segundo archivo editable.

#### Scenario: Instalación fuera del repositorio
- **WHEN** se instala `contrato_tablero` desde una rueda
- **THEN** `validar` funciona sin acceso a la carpeta `contrato/` del repositorio

### Requirement: Desempeño de la validación
Los validadores SHALL validar un snapshot de una comisión de 30 alumnos y 30 actividades en menos de 200 ms y uno de 1500 alumnos y 100 actividades en menos de 5 s.

#### Scenario: Snapshot grande
- **WHEN** se valida el ejemplo de volumen generado en memoria por la prueba
- **THEN** ambos validadores terminan dentro del límite en el entorno de CI
