# Spec Delta

## Purpose

Produce, de forma determinista y sin datos reales, una carrera ficticia completa en formato snapshot con perfiles de alumnos conocidos, para probar la base, los indicadores y el tablero sin tocar información personal.

## ADDED Requirements

### Requirement: Determinismo con semilla
El generador SHALL producir, para los mismos parámetros y la misma semilla, archivos idénticos byte a byte en cualquier PC y versión de Python 3.11 o superior, usando solo operaciones aleatorias de `random.Random.random()` y un derivador de subsemillas por entidad basado en SHA-256.

#### Scenario: Doble ejecución
- **WHEN** se ejecuta dos veces con la semilla 20261129
- **THEN** ambas salidas son idénticas

#### Scenario: Agregar una comisión
- **WHEN** se agrega una comisión a la configuración
- **THEN** los snapshots de las comisiones existentes no cambian

### Requirement: Carrera ficticia realista
El conjunto por defecto SHALL representar 2 campus, las 4 materias Programación I a IV, de 2 a 4 comisiones por materia y campus, un periodo `2026-2C` y entre 12 y 30 alumnos por comisión, con actividades de tipos variados (trabajos prácticos, dos parciales, recuperatorio, trabajo integrador, cuestionarios y foros) con vencimientos semanales.

#### Scenario: Estructura mínima
- **WHEN** se genera el conjunto por defecto
- **THEN** hay snapshots de las 4 materias en ambos campus, cada uno con al menos 2 comisiones y 12 actividades

#### Scenario: Alumnos en varias materias
- **WHEN** se examinan los alumnos de un campus
- **THEN** alrededor del 30 % figura con el mismo `moodle_user_id` en dos materias del mismo campus

### Requirement: Perfiles de alumnos con verdad de referencia
Cada alumno SHALL tener un perfil entre `al_dia`, `atrasado`, `en_riesgo`, `abandono` y `baja`, con proporciones aproximadas 55 %, 20 %, 15 %, 8 % y 2 %, y el generador SHALL escribir `perfiles.json` con el perfil de cada alumno, sin incluir esa información dentro de los snapshots.

#### Scenario: Perfil abandono
- **WHEN** un alumno tiene perfil `abandono`
- **THEN** su último acceso a la materia es anterior en más de 21 días a la fecha de corte y no tiene entregas en las últimas dos actividades vencidas

#### Scenario: Perfil al día
- **WHEN** un alumno tiene perfil `al_dia`
- **THEN** entregó todas las actividades obligatorias vencidas y accedió a la materia en los últimos 7 días

#### Scenario: Perfil baja
- **WHEN** un alumno tiene perfil `baja`
- **THEN** su `activo_en_moodle` es falso

#### Scenario: Estados de acceso
- **WHEN** el generador produce un snapshot
- **THEN** cada alumno informa `acceso_materia` y `acceso_campus` coherentes con su fecha (`registrado` con fecha, `nunca` o `sin_dato` con `null`), y hay alumnos de cada estado en el conjunto `chico`

#### Scenario: Perfiles ausentes del contrato
- **WHEN** se valida un snapshot generado
- **THEN** no contiene ninguna propiedad de perfil ni condición derivada

### Requirement: Series semanales
El generador SHALL poder producir `N` cortes semanales consecutivos de la misma cohorte (`--cortes N`), donde cada corte parte del estado del anterior: una entrega hecha no desaparece, una nota puede cambiar de pendiente a corregida y un alumno puede pasar de `al_dia` a `en_riesgo`.

#### Scenario: Evolución coherente
- **WHEN** se generan 4 cortes
- **THEN** ninguna entrega con `entregada_en` anterior al corte 1 aparece como `sin_entrega` en cortes posteriores

#### Scenario: Reproducibilidad de la serie
- **WHEN** se generan 4 cortes dos veces con la misma semilla
- **THEN** los 4 cortes de ambas ejecuciones son idénticos

### Requirement: Datos exclusivamente ficticios
Los nombres y apellidos SHALL salir de listas ficticias incluidas en el generador, los campus SHALL usar dominios `example.edu` y los identificadores de Moodle SHALL caer en rangos reservados (alumnos desde 500000, docentes desde 900000, cursos desde 9000, grupos desde 90000, `cmid` desde 700000), y ningún archivo generado SHALL contener emails.

#### Scenario: Guardia de datos personales
- **WHEN** corre la guardia sobre el repositorio con los datos generados versionados
- **THEN** no informa infracciones

#### Scenario: Marca de sintético
- **WHEN** se lee `generado.herramienta` de cualquier snapshot generado
- **THEN** comienza con `generador-sintetico`

### Requirement: Salidas del generador
El generador SHALL escribir `catalogo.json` (carrera, campus, periodo, materias, dictados, comisiones, docentes, y una lista de usuarios ficticios del tablero con rol y alcance, con emails `@example.edu`), un snapshot por comisión y por corte en `cortes/AAAA-MM-DD/`, `perfiles.json` y `manifiesto.json` con hash y cantidades de cada archivo.

#### Scenario: Catálogo coherente con los snapshots
- **WHEN** se cruzan `catalogo.json` y los snapshots
- **THEN** cada `moodle_course_id`, `moodle_group_id` y `campus.alias` de un snapshot existe en el catálogo

#### Scenario: Validez
- **WHEN** corren ambos validadores sobre todos los snapshots generados
- **THEN** todos son válidos

### Requirement: Conjuntos versionados y de volumen
El repositorio SHALL versionar solo el conjunto `chico` (un corte de todas las comisiones y una serie de 4 cortes de una comisión, menos de 2 MiB en total) en `contrato/ejemplos/sinteticos/`, y el generador SHALL ofrecer un perfil `volumen` (20 comisiones de 25 alumnos y 30 actividades) que se genera a pedido y no se versiona.

#### Scenario: Prueba de regeneración
- **WHEN** corre la prueba de regeneración
- **THEN** el conjunto `chico` generado con la semilla fija es idéntico al versionado
