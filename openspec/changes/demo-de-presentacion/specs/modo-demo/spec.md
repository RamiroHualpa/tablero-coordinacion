# Modo demo

## ADDED Requirements

### Requirement: Seed de presentación calibrado
El build demo SHALL cargar `app/src/datos/demo/seed-presentacion.json`, un seed sintético con las 4 materias y comisiones de tamaños distintos por materia, calibrado con cifras agregadas reales (tamaño de comisión, abandono y demora de corrección) y SHALL contener únicamente datos ficticios con emails `@example.edu`. Las pruebas de la aplicación SHALL seguir usando `seed.json`.

#### Scenario: Contraste de deserción
- **WHEN** se abre el Panorama del demo publicado
- **THEN** Programación I muestra la deserción más alta (por encima del 15 %) y las otras tres materias tasas menores

#### Scenario: Guardia sobre los dos seeds
- **WHEN** corren las pruebas del seed
- **THEN** los dos seeds pasan las mismas comprobaciones de procedencia sintética, integridad referencial y estados de la interfaz
