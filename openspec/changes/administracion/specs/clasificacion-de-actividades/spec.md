# Clasificación de actividades

## ADDED Requirements

### Requirement: Etiquetas de aprobación de una actividad con escala
El editor SHALL permitir cargar en `aprobacion_etiquetas` las etiquetas de la escala de la actividad que cuentan como aprobado (elegidas entre `escala.valores`), y SHALL guardarlas junto con el resto de la clasificación.

#### Scenario: Cierre de unidad con escala
- **WHEN** una actividad con escala `[Desaprobado, Aprobado]` se clasifica y se elige `Aprobado`
- **THEN** `aprobacion_etiquetas` queda `{Aprobado}` y la actividad se guarda como clasificada

#### Scenario: Actividad sin escala
- **WHEN** la actividad no tiene escala
- **THEN** el campo de etiquetas no se muestra

### Requirement: Tabla de actividades de un dictado
La sección Actividades SHALL listar las actividades descubiertas de un dictado elegido, ordenadas por vencimiento, con `cmid`, módulo, título, sección, vence, `clave`, `tipo`, `obligatoria`, `aprobacion_min`, `incluida` y `clasificada`, y SHALL indicar cuántas están sin clasificar (`clasificada = false`). Las actividades las crea la ingesta; la vista SHALL NOT permitir crear ni borrar actividades.

#### Scenario: Actividades sin clasificar
- **WHEN** un dictado recién relevado tiene 24 actividades con `clasificada = false`
- **THEN** la sección muestra «24 sin clasificar» y permite filtrar por esa condición

#### Scenario: Edición de una fila
- **WHEN** se asigna `clave = tp_u1`, `tipo = tp`, `obligatoria = true`, `aprobacion_min = 60`, `incluida = true` y se guarda
- **THEN** la fila queda con `clasificada = true` y las vistas que usan claves (Materia, Comisión, Planificación) la reconocen

#### Scenario: Sin permiso de escritura
- **WHEN** un usuario sin la capacidad `catalogo_escribir` ve las actividades de su dictado
- **THEN** la tabla es de solo lectura

### Requirement: Edición masiva
La tabla SHALL permitir seleccionar varias filas (casilla, rango con Mayús, «seleccionar filtradas») y aplicar de una vez un mismo valor de `tipo`, `obligatoria`, `aprobacion_min` o `incluida`, con vista previa de las filas afectadas y confirmación; un valor uniforme SHALL enviarse como una sola sentencia sobre todas las filas, de modo que se aplique completo o no se aplique.

#### Scenario: Marcar todas las tareas como TP
- **WHEN** se filtra por módulo `assign`, se seleccionan 12 filas y se aplica `tipo = tp`
- **THEN** se muestra «12 actividades cambiarán de tipo», al confirmar se actualizan todas o ninguna, quedan clasificadas y se registra una entrada en `bitacora`

#### Scenario: Error en la escritura
- **WHEN** falla la escritura del lote
- **THEN** no se aplica ninguna y se informa el motivo

### Requirement: Cambios fila por fila con compensación
Las operaciones que asignan valores distintos a cada fila (aceptar sugerencias de clave, copiar clasificación de otro dictado) SHALL aplicarse fila por fila porque la base solo permite actualizar actividades de a una con valores propios; si una falla, el sistema SHALL restaurar los valores previos de las ya aplicadas y SHALL informar el resultado.

#### Scenario: Falla a mitad de camino
- **WHEN** se aceptan 10 sugerencias y falla la sexta
- **THEN** se restauran las cinco primeras a sus valores anteriores y se informa cuál falló y por qué

### Requirement: Claves semánticas únicas y sugeridas
La `clave` SHALL cumplir `^[a-z][a-z0-9_]*$`, SHALL ser única dentro del dictado y el sistema SHALL sugerir claves a partir del título (por ejemplo «TP U1» → `tp_u1`, «Parcial 1» → `p1`) sin aplicarlas hasta que el usuario las acepte.

#### Scenario: Clave duplicada
- **WHEN** se asigna `tp_u1` a una actividad cuando otra del dictado ya la tiene
- **THEN** se rechaza y se indica la otra actividad

#### Scenario: Aceptar sugerencias
- **WHEN** el usuario pulsa «Aceptar sugerencias» sobre 10 filas con sugerencia sin conflicto
- **THEN** se asignan esas 10 claves y las que tienen conflicto quedan sin cambios y señaladas

### Requirement: Cambio de clave con reglas que la usan
Antes de cambiar o quitar una `clave`, el sistema SHALL buscar su uso en las `reglas` del dictado y, si existe, SHALL mostrar las condiciones afectadas y exigir confirmación.

#### Scenario: Renombrar una clave referenciada
- **WHEN** se renombra `tp_u1` a `tp1` y una condición usa `aprobada: tp_u1`
- **THEN** se advierte «La condición habilitado_p2 usa tp_u1» y se ofrece continuar (las reglas quedarán con un aviso `clave_desconocida` hasta corregirlas) o cancelar

### Requirement: Copiar clasificación de otro dictado
El sistema SHALL permitir copiar la clasificación de otro dictado de la misma materia, emparejando por `clave` y, si no hay, por título normalizado, mostrando una vista previa con coincidencias, dudas y actividades sin pareja.

#### Scenario: Periodo nuevo de una materia conocida
- **WHEN** se copia la clasificación de `PROG1 2026-1C` a `PROG1 2026-2C`
- **THEN** las actividades con pareja exacta se completan, las dudosas requieren elegir y las sin pareja quedan sin clasificar

### Requirement: Incluida y excluida
Una actividad con `incluida = false` SHALL quedar fuera de gráficos, porcentajes, planificación y reglas, y la tabla SHALL mostrarla atenuada con la etiqueta «excluida» (si ya está clasificada) o «sin clasificar» (si no).

#### Scenario: Excluir una actividad de práctica
- **WHEN** se clasifica una actividad de práctica con `incluida = false`
- **THEN** queda `clasificada = true`, deja de contar en los porcentajes de entrega de las vistas y se rotula «excluida»
