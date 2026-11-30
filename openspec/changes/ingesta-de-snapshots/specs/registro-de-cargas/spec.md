# Spec Delta

## Purpose

Deja constancia consultable de cada carga (quién, cuándo, qué trajo, qué cambió o por qué se rechazó), para la pantalla de cargas y para auditar la cobertura de datos por comisión.

## ADDED Requirements

### Requirement: Fila de snapshot por comisión
Por cada comisión aplicada, la función SHALL insertar una fila de `snapshot` con `dictado_id`, `comision_id`, `fecha_corte`, `modo`, `subido_por` (el usuario autenticado), `subido_en`, `version_contrato`, `herramienta`, `hash`, `resumen` y `estado` `aplicado`.

#### Scenario: Datos de la carga
- **WHEN** un tutor sube el corte de su comisión
- **THEN** existe una fila `aplicado` con su identidad en `subido_por`, el `hash` y la `fecha_corte` del documento

### Requirement: Resumen de la carga
El `resumen` SHALL contener `alumnos` (total del snapshot, nuevos, bajas nuevas, reincorporados), `resultados` (total, nuevos, cambiados, sin_cambios), `actividades` (total, nuevas, actualizadas, sin_clasificar), `docentes`, `comision_nueva`, `avisos` y `duracion_ms`.

#### Scenario: Segundo corte con una nota nueva
- **WHEN** se ingesta un corte donde cambió una nota
- **THEN** `resumen.resultados.cambiados` vale 1 y `resumen.resultados.sin_cambios` vale el total menos 1

### Requirement: Registro de rechazos
Cuando un documento se rechaza por un motivo posterior a la verificación de alcance (`SNAPSHOT_OBSOLETO`, `PADRON_REDUCIDO` o `ERROR_INTERNO`), la función SHALL insertar una fila de `snapshot` con estado `rechazado` por cada comisión registrada del documento, con `errores` (códigos, rutas y cantidades, sin datos personales) y sin escribir hechos.

#### Scenario: Snapshot obsoleto rechazado
- **WHEN** se rechaza una carga por `SNAPSHOT_OBSOLETO`
- **THEN** queda una fila `rechazado` con ese código en `errores` y ninguna otra tabla cambia

#### Scenario: Rechazo sin comisión identificable
- **WHEN** se rechaza por `DICTADO_NO_REGISTRADO`
- **THEN** no se inserta ninguna fila de `snapshot`, porque no hay comisión a la que asociarla

#### Scenario: Sin permiso
- **WHEN** se rechaza por `SIN_ALCANCE`
- **THEN** no se inserta ninguna fila, para no revelar la existencia de comisiones ajenas

### Requirement: Visibilidad del registro
Un usuario SHALL ver las filas de `snapshot` de las comisiones que su alcance cubre y las que él mismo subió.

#### Scenario: Tutor ve sus cargas
- **WHEN** un tutor consulta `snapshot`
- **THEN** ve las cargas aplicadas y rechazadas de su comisión y ninguna de otra

### Requirement: Cobertura por comisión
El registro SHALL permitir obtener, para cada comisión, la `fecha_corte` y `subido_en` del último snapshot aplicado, de modo que el tablero calcule la frescura de los datos.

#### Scenario: Última carga
- **WHEN** se consulta el último snapshot `aplicado` de una comisión
- **THEN** el índice por comisión y fecha de corte permite responder sin recorrer toda la tabla
