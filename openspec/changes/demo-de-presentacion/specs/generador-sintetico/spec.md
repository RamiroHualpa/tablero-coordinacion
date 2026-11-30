# Generador sintético

## ADDED Requirements

### Requirement: Calibración por dictado
La configuración del generador SHALL admitir, por dictado, un rango de alumnos por comisión y los pesos de los perfiles de alumno, y SHALL admitir la lista de demoras de corrección; si no se indican SHALL regir los valores anteriores, de modo que los conjuntos `chico` y `volumen` no cambien.

#### Scenario: Conjunto chico intacto
- **WHEN** se genera el conjunto `chico` con la semilla de referencia
- **THEN** los archivos son idénticos a los versionados

#### Scenario: Configuración inválida
- **WHEN** un dictado declara un rango de alumnos invertido o pesos de perfiles que no suman 1
- **THEN** la validación falla con «Configuración inválida»
