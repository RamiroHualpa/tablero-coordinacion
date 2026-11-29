# Spec Delta

## Purpose

Define las validaciones entre campos que el JSON Schema no expresa, con códigos de error estables que comparten los validadores y la base, para que un snapshot aceptado sea internamente consistente.

## ADDED Requirements

### Requirement: Fases y formato del resultado
La validación SHALL ejecutar en orden: versión, esquema y coherencia; la fase de coherencia SHALL ejecutarse solo si no hubo errores de esquema, y el resultado SHALL ser una lista de errores `{codigo, ruta, mensaje}` donde `ruta` es un JSON Pointer.

#### Scenario: Esquema inválido
- **WHEN** el documento tiene un error de esquema
- **THEN** el resultado solo contiene errores con código `ESQUEMA` y no se evalúan reglas de coherencia

#### Scenario: Varios errores de coherencia
- **WHEN** un documento válido por esquema incumple dos reglas distintas
- **THEN** el resultado contiene ambos errores y no solo el primero

### Requirement: Unicidad de identificadores
El validador SHALL reportar `ACTIVIDAD_DUPLICADA` si dos actividades comparten `cmid`, `COMISION_DUPLICADA` si dos comisiones comparten `moodle_group_id`, `ALUMNO_DUPLICADO` si dos alumnos de una comisión comparten `moodle_user_id` y `DOCENTE_DUPLICADO` si dos docentes de una comisión comparten `moodle_user_id`.

#### Scenario: cmid repetido
- **WHEN** dos actividades tienen `cmid` 1147
- **THEN** el resultado incluye `ACTIVIDAD_DUPLICADA` con la ruta de la segunda ocurrencia

#### Scenario: Mismo alumno en dos comisiones
- **WHEN** un `moodle_user_id` aparece en dos comisiones distintas del mismo snapshot
- **THEN** no hay error, porque la unicidad es por comisión

### Requirement: Matriz de resultados completa
Cada alumno SHALL tener exactamente un resultado por cada actividad de `actividades`, y el validador SHALL reportar `RESULTADO_ACTIVIDAD_INEXISTENTE` si un resultado referencia un `cmid` ausente, `RESULTADO_DUPLICADO` si un `cmid` se repite y `MATRIZ_INCOMPLETA` si falta alguna actividad.

#### Scenario: Falta una actividad
- **WHEN** un alumno tiene resultados para 14 de 15 actividades
- **THEN** el resultado incluye `MATRIZ_INCOMPLETA` en la ruta del alumno

#### Scenario: Actividad no aplicable
- **WHEN** una actividad no corresponde a un alumno
- **THEN** el snapshot lo informa con `entrega` y `correccion` iguales a `no_aplica` y es válido

### Requirement: Coherencia de un resultado
El validador SHALL reportar `RESULTADO_INCOHERENTE` cuando: `entrega` es `sin_entrega` o `no_aplica` y `entregada_en` no es nulo; `entrega` es `no_aplica` y `correccion` no lo es; `correccion` es `pendiente` o `no_aplica` y `nota` o `calificada_en` no son nulos; `correccion` es `corregida` y `nota` es nulo; o `nota` es nulo y `nota_texto` no lo es.

#### Scenario: Nota sin corrección
- **WHEN** un resultado tiene `correccion` `pendiente` y `nota` 70
- **THEN** el resultado incluye `RESULTADO_INCOHERENTE`

#### Scenario: Corregida con nota
- **WHEN** un resultado tiene `entrega` `entregada`, `correccion` `corregida`, `nota` 80 y `nota_texto` `80,00`
- **THEN** no hay error

### Requirement: Coherencia de los accesos
El validador SHALL reportar `ACCESO_INCOHERENTE` cuando `acceso_materia` es `registrado` y `ultimo_acceso_materia` es nulo, o cuando es `nunca` o `sin_dato` y `ultimo_acceso_materia` no es nulo; la misma regla SHALL aplicarse a `acceso_campus` y `ultimo_acceso_campus`.

#### Scenario: Registrado sin fecha
- **WHEN** `acceso_materia` es `registrado` y `ultimo_acceso_materia` es nulo
- **THEN** el resultado incluye `ACCESO_INCOHERENTE` en la ruta del alumno

#### Scenario: Nunca con fecha
- **WHEN** `acceso_campus` es `nunca` y `ultimo_acceso_campus` tiene una fecha
- **THEN** el resultado incluye `ACCESO_INCOHERENTE`

#### Scenario: Sin dato
- **WHEN** `acceso_materia` es `sin_dato` y `ultimo_acceso_materia` es nulo
- **THEN** no hay error

### Requirement: Rango de notas y escalas
El validador SHALL reportar `NOTA_FUERA_DE_RANGO` si `nota` es negativa o supera `nota_max` de su actividad, y `ESCALA_INCOHERENTE` si una actividad con `escala` tiene `nota_max` distinto de la cantidad de valores de la escala; con escala, `nota` SHALL ser la posición del valor, contada desde 1.

#### Scenario: Nota mayor al máximo
- **WHEN** una actividad tiene `nota_max` 100 y un resultado tiene `nota` 120
- **THEN** el resultado incluye `NOTA_FUERA_DE_RANGO`

#### Scenario: Escala de tres valores
- **WHEN** una actividad tiene `escala.valores` de 3 elementos, `nota_max` 3 y un resultado con `nota` 2
- **THEN** no hay error

### Requirement: Fechas reales y no posteriores al corte
El validador SHALL reportar `FECHA_INVALIDA` si una fecha no existe en el calendario (por ejemplo, 31 de febrero o hora 25) y `FECHA_POSTERIOR_AL_CORTE` si `entregada_en`, `calificada_en` o un último acceso supera `fecha_corte` en más de 300 segundos, o si `fecha_corte` supera `generado.en` en más de 300 segundos.

#### Scenario: Mes inexistente
- **WHEN** una fecha vale `2026-02-31T10:00:00-03:00`
- **THEN** el resultado incluye `FECHA_INVALIDA`

#### Scenario: Entrega del futuro
- **WHEN** `entregada_en` es un día posterior a `fecha_corte`
- **THEN** el resultado incluye `FECHA_POSTERIOR_AL_CORTE`

### Requirement: Números y textos soportados
El validador SHALL reportar `NUMERO_NO_SOPORTADO` si un número tiene valor absoluto mayor que 1 000 000 000 o más de 4 decimales, y `TEXTO_NO_NORMALIZADO` si un texto o una clave no está en forma NFC, contiene caracteres de control (salvo tabulación y salto de línea en `titulo`) o contiene sustitutos Unicode sueltos.

#### Scenario: Nombre descompuesto
- **WHEN** un apellido está escrito con `e` seguida del acento combinante en lugar de `é`
- **THEN** el resultado incluye `TEXTO_NO_NORMALIZADO`

#### Scenario: Cinco decimales
- **WHEN** una nota vale 80.12345
- **THEN** el resultado incluye `NUMERO_NO_SOPORTADO`

### Requirement: Integridad del hash
El validador SHALL reportar `HASH_NO_COINCIDE` si `generado.hash` difiere del hash canónico recalculado del documento.

#### Scenario: Documento alterado
- **WHEN** se cambia una nota después de calcular el hash
- **THEN** el resultado incluye `HASH_NO_COINCIDE` en `/generado/hash`

### Requirement: Tamaños máximos
El validador SHALL reportar `SNAPSHOT_DEMASIADO_GRANDE` si el JSON canónico supera 5 MiB y `EXTENSIONES_DEMASIADO_GRANDES` si el JSON canónico de todos los bloques `extensiones` supera 256 KiB.

#### Scenario: Extensiones desmedidas
- **WHEN** un bloque `extensiones` ocupa 300 KiB
- **THEN** el resultado incluye `EXTENSIONES_DEMASIADO_GRANDES`

### Requirement: Códigos estables
Los códigos de error SHALL ser cadenas en mayúsculas con guion bajo, SHALL figurar en `contrato/codigos.json` con su descripción, y un código publicado SHALL NOT cambiar de significado ni eliminarse dentro de la misma versión mayor.

#### Scenario: Catálogo de códigos
- **WHEN** un validador emite un código
- **THEN** ese código existe en `contrato/codigos.json`
