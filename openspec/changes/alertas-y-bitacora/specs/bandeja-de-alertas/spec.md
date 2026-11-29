# Bandeja de alertas

## ADDED Requirements

### Requirement: Listado y filtros de alertas
La bandeja SHALL listar las alertas del alcance del usuario con nivel, tipo, ámbito (nombre de la carrera, dictado o comisión), valor, umbral, estado, responsable y antigüedad, y SHALL permitir filtrar por nivel, tipo, estado, ámbito, responsable («sin responsable», «asignadas a mí») y rango de apertura, además de los filtros globales del encabezado. Por defecto SHALL mostrar las alertas `abierta` y `en_revision`, las críticas primero y luego por antigüedad.

#### Scenario: Vista por defecto
- **WHEN** se abre la bandeja
- **THEN** se ven las alertas abiertas y en revisión del alcance, con las críticas arriba y el total de cada estado en pestañas

#### Scenario: Filtrar por responsable
- **WHEN** se elige «Sin responsable»
- **THEN** quedan solo las alertas con `responsable` nulo y el conteo se actualiza

#### Scenario: Ver cerradas
- **WHEN** se activa el estado `resuelta` o `descartada`
- **THEN** se listan con su fecha de cierre y la forma en que se cerraron (automática o manual)

#### Scenario: Bandeja vacía
- **WHEN** no hay alertas en el alcance con esos filtros
- **THEN** se muestra «No hay alertas con estos filtros» y, si no hay ninguna abierta, «Todo en orden en tu alcance»

### Requirement: Cambio de estado con reglas de transición
Un usuario con rol de gestión (`admin`, `coordinacion_carrera`, `coordinacion_materia` dentro de su alcance) SHALL poder pasar una alerta entre `abierta`, `en_revision`, `resuelta` y `descartada`; descartar SHALL exigir un motivo; reabrir una alerta cerrada manualmente SHALL ser posible. Los demás roles SHALL ver la bandeja sin controles de gestión.

#### Scenario: Tomar una alerta
- **WHEN** una coordinadora pasa una alerta a `en_revision`
- **THEN** el estado cambia, queda asignada a ella si no tenía responsable y se agrega una entrada al historial de la alerta

#### Scenario: Descartar sin motivo
- **WHEN** se intenta descartar una alerta sin escribir motivo
- **THEN** el botón queda deshabilitado con la aclaración «El motivo es obligatorio»

#### Scenario: Rol de solo lectura
- **WHEN** un usuario `tutor` abre una alerta de su comisión
- **THEN** ve su detalle y su historial sin botones para cambiar estado ni asignar

### Requirement: El recálculo automático no pisa la gestión
La bandeja SHALL respetar que las alertas se abren y cierran solas al recalcular: una alerta `en_revision` cuya condición desaparece SHALL mostrarse como «condición resuelta, pendiente de cierre» sin perder su responsable ni sus notas, y una alerta resuelta automáticamente SHALL indicar «Resuelta automáticamente el <fecha>».

#### Scenario: Condición desaparecida
- **WHEN** una alerta en revisión deja de cumplirse tras una nueva ingesta
- **THEN** conserva responsable y notas y muestra la marca de condición resuelta para que la persona la cierre

#### Scenario: Condición que vuelve
- **WHEN** una alerta resuelta automáticamente vuelve a cumplirse
- **THEN** aparece como alerta nueva y la anterior queda en el historial del ámbito

### Requirement: Responsable
La bandeja SHALL permitir asignar como responsable (`responsable_id`) a un perfil activo con alcance sobre el ámbito de la alerta, desde un selector con búsqueda alimentado por `perfiles_del_alcance()`, y SHALL mostrar como «otra persona» a quien no figura en esa respuesta. El responsable SHALL mostrarse como dato de contacto, no como métrica.

#### Scenario: Asignar
- **WHEN** se elige una persona del selector
- **THEN** se guarda el responsable y se agrega una entrada «Asignada a <nombre>» al historial

#### Scenario: Persona sin alcance
- **WHEN** se busca a un usuario sin alcance sobre el ámbito
- **THEN** no figura entre las opciones

#### Scenario: Perfil fuera de la respuesta
- **WHEN** una alerta tiene como responsable a un usuario que ya no figura en `perfiles_del_alcance()`
- **THEN** se muestra «otra persona» y la asignación se conserva

### Requirement: Notas e historial por alerta
Cada alerta SHALL tener un panel de detalle con sus notas (texto plano de hasta 2000 caracteres, guardadas como entradas de `bitacora` vinculadas a la alerta) y un historial cronológico de aperturas, cambios de estado, asignaciones, notas y cierres, con autor y fecha; las notas SHALL ser de solo agregado.

#### Scenario: Agregar una nota
- **WHEN** se escribe y guarda una nota en una alerta
- **THEN** aparece al final del historial con el autor y la hora, y no se puede editar ni borrar

#### Scenario: Texto con etiquetas
- **WHEN** una nota contiene `<script>`
- **THEN** se muestra como texto literal escapado

### Requirement: Acciones en lote
La bandeja SHALL permitir seleccionar varias alertas y aplicarles a todas un mismo estado o responsable, con confirmación que muestra la cantidad, mediante una llamada a `gestionar_alerta` por alerta; las que el usuario no pueda gestionar SHALL quedar fuera con aviso.

#### Scenario: Asignar diez alertas
- **WHEN** se seleccionan 10 alertas y se asigna un responsable
- **THEN** se confirma «10 alertas serán asignadas a <nombre>», cada alerta se guarda de forma atómica con su entrada en el historial y las que fallen se listan con el motivo al terminar
