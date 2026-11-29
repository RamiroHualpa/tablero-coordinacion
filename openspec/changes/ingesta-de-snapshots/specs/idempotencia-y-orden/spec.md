# Spec Delta

## Purpose

Hace segura la repetición de cargas y el desorden de red: reintentar no duplica ni cambia nada, una carga vieja no pisa una nueva y dos cargas simultáneas de la misma comisión no se mezclan.

## ADDED Requirements

### Requirement: Carga repetida es una operación nula
Si ya existe un `snapshot` en estado `aplicado` para la misma comisión con el mismo `generado.hash`, la función SHALL no modificar ninguna tabla y SHALL responder `ok` verdadero con `duplicado` verdadero y el `snapshot_id` existente.

#### Scenario: Reintento tras un corte de red
- **WHEN** la skill vuelve a enviar un snapshot que ya se aplicó
- **THEN** la respuesta tiene `duplicado` verdadero, el mismo `snapshot_id` y el conteo de filas de todas las tablas no cambia

#### Scenario: Mismo hash, otra comisión
- **WHEN** un documento con dos comisiones tiene aplicada solo una de ellas
- **THEN** se aplica la otra y el elemento de la ya aplicada vuelve con `duplicado` verdadero

#### Scenario: Tras un rechazo
- **WHEN** un snapshot fue rechazado por un error corregido luego sin cambiar su contenido
- **THEN** el reenvío se procesa y no se trata como duplicado, porque solo cuentan los snapshots aplicados

### Requirement: Cargas obsoletas
La función SHALL rechazar con `SNAPSHOT_OBSOLETO` un snapshot cuya `fecha_corte` sea menor o igual que la del último snapshot aplicado de la misma comisión y cuyo hash difiera, e informar en `detalles` la fecha del último.

#### Scenario: Orden invertido
- **WHEN** llega el corte del día 12 después de haberse aplicado el del día 19
- **THEN** la respuesta es `ok` falso con `SNAPSHOT_OBSOLETO` y no cambia ninguna tabla

#### Scenario: Misma fecha con contenido distinto
- **WHEN** llega un snapshot con la misma `fecha_corte` que el último aplicado y otro hash
- **THEN** se rechaza con `SNAPSHOT_OBSOLETO`

### Requirement: Serialización por comisión
Dos ejecuciones simultáneas de la función sobre la misma comisión SHALL ejecutarse una después de la otra, y el resultado SHALL ser el mismo que si hubieran llegado en secuencia.

#### Scenario: Subida doble
- **WHEN** dos sesiones envían a la vez el mismo snapshot
- **THEN** una lo aplica y la otra responde `duplicado` verdadero sin escribir nada

#### Scenario: Comisiones distintas
- **WHEN** dos sesiones suben comisiones diferentes
- **THEN** no se bloquean entre sí

### Requirement: Protección contra padrones truncados
La función SHALL rechazar con `PADRON_REDUCIDO` un snapshot cuya cantidad de alumnos activos en Moodle sea menor que la mitad de las inscripciones activas de la comisión cuando éstas eran 10 o más, salvo que `p_opciones` incluya `{"permitir_padron_reducido": true}`.

#### Scenario: Respuesta parcial de Moodle
- **WHEN** la comisión tiene 25 inscripciones activas y el snapshot trae 6 alumnos activos
- **THEN** la respuesta es `ok` falso con `PADRON_REDUCIDO` y no se da de baja a nadie

#### Scenario: Reducción confirmada
- **WHEN** el mismo snapshot se envía con `permitir_padron_reducido` verdadero
- **THEN** la carga se aplica y los ausentes quedan dados de baja

#### Scenario: Comisión chica
- **WHEN** la comisión tenía 8 inscripciones activas y el snapshot trae 2
- **THEN** la carga se aplica sin la opción
