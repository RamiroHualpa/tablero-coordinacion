## ADDED Requirements

### Requirement: Estructura del documento de reglas
Un documento de reglas SHALL ser un objeto JSON con `version` (entero, `1`), `condiciones` (lista de `{id, nombre, si}`), y opcionalmente `nota_final` y `estado_final`. El `id` de una condición MUST cumplir `^[a-z][a-z0-9_]*$` y ser único. Cualquier propiedad no definida MUST rechazarse. El documento se guarda en `dictado.reglas` y se valida con `contrato/reglas/reglas.schema.json` (JSON Schema draft 2020-12).

#### Scenario: Documento mínimo válido
- **WHEN** el documento es `{"version":1,"condiciones":[{"id":"hab","nombre":"Habilitado","si":{"aprobada":"tp_u1"}}]}`
- **THEN** el esquema lo acepta

#### Scenario: Propiedad desconocida
- **WHEN** una condición trae la propiedad `donde`
- **THEN** el esquema lo rechaza

#### Scenario: Versión no soportada
- **WHEN** `version` vale `2`
- **THEN** `validarReglas` informa el error `version_no_soportada`

### Requirement: Un solo operador por nodo
Cada nodo de expresión SHALL ser un objeto con exactamente una clave, que nombra el operador. Un nodo con cero o más de una clave, o con un operador que no esté en la lista de v1, MUST rechazarse con los códigos `nodo_invalido` y `operador_desconocido` respectivamente, indicando la ruta JSON.

#### Scenario: Dos operadores en un nodo
- **WHEN** un nodo es `{"aprobada":"tp_u1","entregada":"tp_u1"}`
- **THEN** `validarReglas` informa `nodo_invalido` en esa ruta

#### Scenario: Operador inexistente
- **WHEN** un nodo es `{"casi":"tp_u1"}`
- **THEN** `validarReglas` informa `operador_desconocido`

### Requirement: Operadores lógicos
El lenguaje SHALL ofrecer `todas: [expr, ...]` (conjunción), `alguna: [expr, ...]` (disyunción), `al_menos: [n, [expr, ...]]` (al menos `n` de la lista, con `n` entero mayor o igual a 1) y `no: expr` (negación). Las listas de `todas` y `alguna` MUST tener al menos un elemento y `n` MUST NOT superar el largo de su lista.

#### Scenario: al_menos con n mayor que la lista
- **WHEN** un nodo es `{"al_menos":[3,[{"aprobada":"a"},{"aprobada":"b"}]]}`
- **THEN** `validarReglas` informa `rango_invalido`

#### Scenario: Lista vacía
- **WHEN** un nodo es `{"todas":[]}`
- **THEN** `validarReglas` informa `nodo_invalido`

### Requirement: Operadores sobre actividades
El lenguaje SHALL ofrecer los átomos `aprobada: clave`, `entregada: clave`, `desaprobada: clave`, `nota_min: [clave, porcentaje]` (porcentaje entre 0 y 100) y `cantidad_aprobadas: {tipo, min}` (`tipo` del catálogo y `min` entero mayor o igual a 1). Las claves nombran actividades por su `clave` semántica del catálogo, nunca por `cmid`.

#### Scenario: Porcentaje fuera de rango
- **WHEN** un nodo es `{"nota_min":["p1",120]}`
- **THEN** `validarReglas` informa `rango_invalido`

#### Scenario: Tipo desconocido
- **WHEN** un nodo es `{"cantidad_aprobadas":{"tipo":"deberes","min":3}}`
- **THEN** el esquema lo rechaza porque `deberes` no es un tipo del catálogo

### Requirement: Operador desaprobada
`desaprobada: clave` SHALL ser el único operador agregado al conjunto de la sección 7 del documento rector. Es verdadero cuando la actividad fue corregida con resultado definitivamente no aprobatorio; distingue «reprobó» de «todavía no aprobó» (sin entrega, borrador o pendiente de corrección), que `no aprobada` no distingue.

#### Scenario: Sin entrega no es desaprobada
- **WHEN** el alumno no entregó la actividad `tpi`
- **THEN** `{"desaprobada":"tpi"}` es falso y `{"no":{"aprobada":"tpi"}}` es verdadero

### Requirement: Reutilización de condiciones
`condicion: id` SHALL evaluar otra condición del mismo documento. Un id inexistente MUST informarse como `condicion_inexistente` y un ciclo (directo o indirecto) como `ciclo_de_condiciones`, con la cadena de ids involucrada. El orden de las condiciones en el documento no importa.

#### Scenario: Ciclo
- **WHEN** la condición `a` usa `{"condicion":"b"}` y `b` usa `{"condicion":"a"}`
- **THEN** `validarReglas` informa `ciclo_de_condiciones` con la cadena `a → b → a`

#### Scenario: Referencia hacia adelante
- **WHEN** la condición `a` usa `{"condicion":"b"}` y `b` está definida después de `a`
- **THEN** `validarReglas` no informa error

### Requirement: Validación estática contra el catálogo
`validarReglas(reglas, catalogo)` SHALL devolver una lista de hallazgos `{nivel, codigo, ruta, mensaje}` sin lanzar excepciones. Son errores: `clave_desconocida` (la clave no está en el catálogo), `sin_criterio_de_aprobacion` (`aprobada` o `desaprobada` sobre una actividad sin `aprobacion_min` ni `aprobacion_etiquetas`) y `nota_min_sobre_escala` (`nota_min` sobre una actividad con `aprobacion_etiquetas`). Es aviso `condicion_vacia` (todas sus actividades excluidas).

#### Scenario: Clave inexistente
- **WHEN** una regla usa `{"aprobada":"tp_u99"}` y el catálogo no la tiene
- **THEN** se informa `clave_desconocida` con la ruta del nodo

#### Scenario: Actividad sin criterio de aprobación
- **WHEN** `tp_u1` no tiene `aprobacion_min` ni `aprobacion_etiquetas` y la regla usa `{"aprobada":"tp_u1"}`
- **THEN** se informa `sin_criterio_de_aprobacion`
