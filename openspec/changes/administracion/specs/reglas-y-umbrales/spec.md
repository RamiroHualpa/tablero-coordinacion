# Reglas y umbrales

## ADDED Requirements

### Requirement: Editor de reglas por dictado
La sección Reglas SHALL mostrar y editar el `reglas jsonb` del dictado en un editor de código con resaltado, numeración de líneas y formato automático, junto a un panel de problemas, y SHALL permitir cargar una plantilla (Prog I Mendoza, Prog II TUPaD, Prog III Rivadavia, Prog IV TUPaD) como punto de partida.

#### Scenario: Cargar una plantilla
- **WHEN** se elige la plantilla «Prog II TUPaD» en un dictado sin reglas
- **THEN** el editor se llena con la plantilla y nada se guarda hasta pulsar «Guardar»

#### Scenario: Dictado sin reglas
- **WHEN** el dictado tiene `reglas` vacío
- **THEN** el editor muestra el estado vacío con las plantillas disponibles

### Requirement: Validación contra el schema y semántica
Antes de guardar, el editor SHALL validar el JSON contra el JSON Schema `contrato/reglas/reglas.schema.json` (change 6) y SHALL llamar a `validarReglas(reglas, catalogo)` con el catálogo de actividades del dictado, mostrando cada hallazgo (`nivel`, `codigo`, `ruta`, `mensaje`) en el panel de problemas. El botón «Guardar» SHALL estar deshabilitado mientras haya hallazgos de nivel error; los de nivel aviso SHALL permitir guardar.

#### Scenario: Operador desconocido
- **WHEN** el JSON usa un operador que no existe en el lenguaje
- **THEN** el panel de problemas informa `operador_desconocido` en la ruta correspondiente y no se puede guardar

#### Scenario: Clave inexistente
- **WHEN** una condición usa `aprobada: tp_u9` y el dictado no tiene esa clave
- **THEN** se informa `clave_desconocida` con «La clave tp_u9 no existe en este dictado» y un enlace a la clasificación de actividades

#### Scenario: Ciclo entre condiciones
- **WHEN** la condición A usa `condicion: B` y B usa `condicion: A`
- **THEN** se informa `ciclo_de_condiciones` con la cadena de ids involucrados

#### Scenario: Pesos que no suman uno
- **WHEN** los pesos de `nota_final` no suman 1
- **THEN** se informa `pesos_no_suman_uno` y no se puede guardar

#### Scenario: JSON mal formado
- **WHEN** el texto no es JSON válido
- **THEN** se marca la posición del error y no se ejecuta ninguna otra validación

### Requirement: Vista previa con datos reales
El editor SHALL ofrecer «Probar» para evaluar las reglas actuales (guardadas o sin guardar) sobre el detalle del dictado con `evaluarVarios` del change 6 y mostrar, por condición y por comisión, cuántos alumnos la cumplen, sin escribir nada en la base.

#### Scenario: Probar antes de guardar
- **WHEN** se edita una condición y se pulsa «Probar»
- **THEN** se muestra una tabla comisión × condición con cantidad y porcentaje de alumnos que cumplen, junto a la columna de las reglas guardadas

#### Scenario: Sin datos del dictado
- **WHEN** el dictado todavía no tiene relevamientos
- **THEN** «Probar» está deshabilitado con la explicación «Este dictado no tiene datos todavía»

### Requirement: Guardado con control de concurrencia y registro
El guardado de `reglas` y `umbrales` SHALL actualizar el dictado solo si `actualizado_en` coincide con el valor leído, SHALL informar el conflicto si otra persona guardó antes y SHALL crear una entrada en `bitacora` del ámbito dictado con el resumen del cambio.

#### Scenario: Conflicto de edición
- **WHEN** otra persona guardó las reglas del dictado mientras se editaban
- **THEN** el guardado se rechaza, se ofrece ver las diferencias y recargar, y no se pisa el cambio ajeno

#### Scenario: Registro del cambio
- **WHEN** se guardan las reglas
- **THEN** `bitacora` recibe una entrada con autor, fecha, dictado y un resumen del tipo «Reglas: condición habilitado_p2 modificada (3 → 4 TP)»

### Requirement: Formulario de umbrales
La sección Umbrales SHALL ofrecer un formulario con los parámetros por dictado (días de actividad, criterios de riesgo e inactividad, umbral de deserción de aviso y crítica, frescura, demora de corrección, mínimo de entregas antes del vencimiento), mostrar el valor por defecto de cada uno, validar rangos (`critica` ≥ `aviso`, porcentajes entre 0 y 1, días enteros positivos), conservar claves desconocidas y permitir restaurar los valores por defecto.

#### Scenario: Umbral de deserción
- **WHEN** se fija `desercion_critica = 0.15`
- **THEN** se guarda en `umbrales` del dictado y el formulario aclara que las alertas se recalculan en la próxima ingesta

#### Scenario: Rango inválido
- **WHEN** `desercion_aviso = 0.20` y `desercion_critica = 0.15`
- **THEN** el formulario rechaza el valor con «La crítica debe ser mayor o igual que el aviso»

#### Scenario: Restaurar defaults
- **WHEN** se pulsa «Restaurar valores por defecto» y se confirma
- **THEN** los campos vuelven a los valores de la sección 6 de la arquitectura y no se guarda hasta pulsar «Guardar»

### Requirement: Comparar con otro dictado
El editor SHALL permitir copiar las reglas y umbrales de otro dictado de la misma materia, mostrando antes las diferencias.

#### Scenario: Reusar el periodo anterior
- **WHEN** se elige copiar de `PROG1 2026-1C`
- **THEN** se muestran las diferencias línea a línea y recién al aplicar se cargan en el editor sin guardar
