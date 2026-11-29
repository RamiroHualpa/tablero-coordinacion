# Spec Delta

## Purpose

Define con exactitud cómo se calcula el hash de un snapshot, de modo que Python y TypeScript obtengan siempre el mismo valor y la carga repetida del mismo contenido sea reconocida como idéntica.

## ADDED Requirements

### Requirement: Algoritmo del hash
El hash de un snapshot SHALL ser el SHA-256, en hexadecimal minúscula de 64 caracteres, de la codificación UTF-8 del JSON canónico RFC 8785 (JCS) del documento sin la propiedad raíz `generado`.

#### Scenario: Mismo contenido, distinto orden
- **WHEN** dos documentos tienen las mismas propiedades escritas en distinto orden
- **THEN** tienen el mismo hash

#### Scenario: Cambia solo la fecha de generación
- **WHEN** dos documentos solo difieren en `generado.en` o `generado.herramienta`
- **THEN** tienen el mismo hash

#### Scenario: Cambia una nota
- **WHEN** dos documentos difieren en una nota
- **THEN** tienen hashes distintos

### Requirement: Reglas de canonización
La canonización SHALL ordenar las claves de cada objeto por unidades de código UTF-16, omitir todo espacio entre símbolos, serializar los números en la forma más corta que preserva el valor (80.0 se escribe `80`, 0.5 se escribe `0.5`, -0 se escribe `0`), escapar en las cadenas solo comillas, barra invertida y caracteres de control (con las formas cortas `\b \t \n \f \r` y `\u00xx` en minúscula para el resto) y conservar el resto de los caracteres como UTF-8.

#### Scenario: Orden por UTF-16
- **WHEN** un objeto tiene las claves `￿` y `😀` (U+1F600)
- **THEN** la canonización escribe primero `😀`, porque su primera unidad UTF-16 (0xD83D) es menor que 0xFFFF

#### Scenario: Número entero escrito como decimal
- **WHEN** una nota llega como `80.0`
- **THEN** la canonización escribe `80`

#### Scenario: Barra y comillas
- **WHEN** un título contiene `a"b\c`
- **THEN** la canonización escribe `"a\"b\\c"`

### Requirement: Contenido incluido en el hash
El hash SHALL cubrir todas las propiedades del documento salvo `generado`, incluidos `extensiones`, `version` y `fecha_corte`.

#### Scenario: Cambia una extensión
- **WHEN** solo cambia un valor dentro de `extensiones`
- **THEN** el hash cambia

### Requirement: Coincidencia entre lenguajes
Las implementaciones de Python y de TypeScript SHALL producir cadenas canónicas idénticas y hashes idénticos para todos los casos de `contrato/vectores/hash.json`, que contiene la entrada, la cadena canónica y el hash esperados.

#### Scenario: Vectores compartidos
- **WHEN** corren las pruebas de Python y de TypeScript
- **THEN** ambas calculan la cadena canónica y el hash esperados de cada vector, incluidos casos con tildes, caracteres fuera del plano básico, números decimales, anidación profunda y listas vacías

#### Scenario: Vector con ejemplo completo
- **WHEN** se calcula el hash de cada ejemplo válido de `contrato/ejemplos/validos/`
- **THEN** coincide con su `generado.hash` en ambos lenguajes

### Requirement: Uso del hash
El hash SHALL usarse como clave de idempotencia de una carga y como parte del nombre del archivo local que guarda la skill, y NO SHALL usarse como mecanismo de autenticidad.

#### Scenario: Reintento de la misma carga
- **WHEN** la skill reenvía el mismo snapshot
- **THEN** el hash es el mismo y el receptor puede reconocer la carga como duplicada
