# Cargas y frescura

## ADDED Requirements

### Requirement: Vista de cargas
La vista Cargas SHALL listar los `snapshot` del alcance del usuario (fecha de corte, comisión, dictado, modo, herramienta, versión de contrato, estado, resumen de filas) con filtros por periodo, estado y rango de fechas, ordenados por fecha de carga descendente.

#### Scenario: Historial
- **WHEN** se abre Cargas
- **THEN** se ven los snapshots paginados de a 50, con el estado de cada uno (`aplicado` o `rechazado`) y el resumen de lo que cambió

#### Scenario: Carga rechazada
- **WHEN** un snapshot está rechazado
- **THEN** la fila se expande y muestra los errores de validación guardados en `errores` sin mostrar datos de alumnos; quien subió el snapshot lo ve aunque no tenga alcance sobre la comisión

#### Scenario: Quién subió
- **WHEN** se muestra quién subió un snapshot
- **THEN** se muestra el nombre del perfil (si la base lo permite leer) solo como dato de trazabilidad de la carga, sin conteos ni comparaciones entre personas

### Requirement: Cobertura por comisión
La vista Cargas SHALL mostrar una matriz de cobertura comisión × semana que indica si hubo al menos un snapshot aplicado, de modo de detectar comisiones sin datos recientes.

#### Scenario: Comisión sin cargas recientes
- **WHEN** una comisión no tiene snapshot aplicado en los últimos 7 días
- **THEN** su fila se marca como «desactualizada» con la fecha del último corte

#### Scenario: Clic en una celda
- **WHEN** se hace clic en una celda de cobertura
- **THEN** se filtra el historial de snapshots a esa comisión y esa semana

### Requirement: Indicador de frescura de datos
El encabezado SHALL mostrar un chip con la fecha del último corte dentro de los filtros activos y la cantidad de comisiones desactualizadas, con umbral de 7 días tomado de `umbrales` del dictado (7 por defecto).

#### Scenario: Datos al día
- **WHEN** todas las comisiones filtradas tienen corte de menos de 7 días
- **THEN** el chip es neutro y dice «Datos al 28/11 10:00»

#### Scenario: Datos desactualizados
- **WHEN** 2 comisiones superan el umbral
- **THEN** el chip se muestra en aviso con «2 comisiones sin datos recientes» y al abrirlo lista cuáles con la fecha de su último corte

#### Scenario: Hora local
- **WHEN** se muestra una fecha de corte
- **THEN** se formatea en la zona horaria America/Argentina/Mendoza con el desfase visible en el detalle
