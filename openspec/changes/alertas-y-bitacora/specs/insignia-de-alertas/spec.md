# Insignia de alertas

## ADDED Requirements

### Requirement: Insignia en el layout
La vista SHALL declarar la `insignia` de su `DefinicionDeVista` para mostrar junto al ítem de menú el número de alertas `abierta` y `en_revision` del alcance del usuario, con énfasis visual y texto accesible cuando hay críticas, y SHALL ocultarla cuando el número es cero.

#### Scenario: Hay críticas
- **WHEN** hay 5 alertas abiertas y 2 son críticas
- **THEN** la insignia muestra 5 con color de crítica, su etiqueta accesible dice «5 alertas abiertas, 2 críticas» y pulsarla abre la bandeja filtrada por críticas

#### Scenario: Sin alertas
- **WHEN** no hay alertas abiertas
- **THEN** no se muestra insignia

#### Scenario: Menú colapsado
- **WHEN** la barra lateral está colapsada
- **THEN** la insignia se muestra sobre el ícono y en el encabezado

### Requirement: Actualización sin recargar
La insignia SHALL actualizarse al volver el foco a la pestaña y cada 5 minutos, compartiendo la consulta de alertas abiertas con el Panorama para no duplicar pedidos.

#### Scenario: Nueva ingesta mientras se trabaja
- **WHEN** una ingesta abre una alerta crítica mientras el usuario tiene el tablero abierto
- **THEN** la insignia incrementa su valor en el próximo ciclo o al volver el foco, sin recargar la página

### Requirement: Aviso de alertas nuevas
Al ingresar y al volver a la pestaña tras más de una hora, el tablero SHALL mostrar un aviso discreto «N alertas nuevas desde tu última visita» cuando existan alertas abiertas con `abierta_en` posterior a la última visita registrada en el navegador, con enlace a la bandeja filtrada.

#### Scenario: Primera vez en un navegador
- **WHEN** no hay última visita registrada
- **THEN** no se muestra el aviso y se registra la visita actual

#### Scenario: Almacenamiento bloqueado
- **WHEN** el navegador no permite guardar la última visita
- **THEN** el aviso no se muestra y el resto funciona

#### Scenario: Alertas nuevas críticas
- **WHEN** hay una alerta crítica nueva
- **THEN** el aviso la menciona primero y nombra la comisión
