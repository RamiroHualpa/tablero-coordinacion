# Mantenimiento programado

## ADDED Requirements

### Requirement: Keepalive semanal
El workflow `keepalive.yml` SHALL ejecutarse una vez por semana (cron) y a pedido, y SHALL llamar con la clave anon a la función `rpc/ping` de la API REST, que este change agrega en una migración propia (`ping()` devuelve la hora del servidor, no lee tablas y es la única función que ejecuta `anon`), de modo de generar actividad real en la base y evitar la pausa del proyecto gratuito por inactividad.

#### Scenario: Ejecución normal
- **WHEN** corre el cron semanal
- **THEN** la llamada devuelve 200 con la hora del servidor, el job termina en verde y no imprime la URL ni la clave

#### Scenario: Proyecto pausado o caído
- **WHEN** la consulta devuelve error de servidor o no responde
- **THEN** el job falla tras tres reintentos espaciados y GitHub notifica la falla; la guía de operación indica cómo reactivar el proyecto desde el panel

#### Scenario: Variables sin definir
- **WHEN** las variables de URL o clave no están definidas
- **THEN** el job termina con un mensaje claro y no considera exitoso el mantenimiento

### Requirement: Aviso de desactivación de workflows programados
La guía de operación SHALL advertir que GitHub desactiva los workflows programados de un repositorio sin actividad durante 60 días, y `keepalive.yml` SHALL poder lanzarse a mano; el repositorio SHALL documentar un recordatorio mensual de revisar la pestaña Actions y la opción de usar un commit de mantenimiento.

#### Scenario: Workflow desactivado
- **WHEN** GitHub desactiva el workflow por inactividad
- **THEN** la guía explica cómo reactivarlo con un clic y cómo comprobar que volvió a correr

### Requirement: Respaldo semanal cifrado
El workflow `backup.yml` SHALL ejecutarse una vez por semana y a pedido, SHALL generar con `pg_dump` (versión de cliente igual o mayor que la del servidor) un volcado del esquema `public`, SHALL cifrarlo con `age` usando una clave pública guardada como variable del repositorio y SHALL subirlo como artefacto con retención de 28 días; nunca SHALL subir el volcado sin cifrar.

#### Scenario: Respaldo correcto
- **WHEN** corre el workflow con la cadena de conexión del pooler en un secreto
- **THEN** se publica el artefacto `respaldo-AAAA-MM-DD.sql.age` y el log informa su tamaño y el hash, sin datos

#### Scenario: Sin clave de cifrado
- **WHEN** la variable de la clave pública no está definida
- **THEN** el workflow aborta antes de ejecutar `pg_dump`

#### Scenario: Descarga por terceros
- **WHEN** alguien ajeno al repositorio descarga el artefacto de un repositorio público
- **THEN** obtiene un archivo cifrado que no puede leer sin la clave privada, que nunca está en GitHub

### Requirement: Conexión desde Actions
El respaldo SHALL usar la cadena de conexión del pooler de sesión (compatible con IPv4) almacenada como secreto `SUPABASE_DB_URL`, y el log SHALL enmascarar su valor.

#### Scenario: Conexión directa por IPv6
- **WHEN** alguien configura la cadena de conexión directa en lugar del pooler
- **THEN** la guía y el mensaje de error de la prueba de conexión indican usar el pooler de sesión

### Requirement: Guía de restauración
`docs/operacion.md` SHALL describir cómo descifrar un respaldo (`age -d`), restaurarlo en un proyecto vacío con `psql` y verificar el resultado, y SHALL aclarar sus límites: no incluye `auth.users`, por lo que en un proyecto nuevo se reinvita a los usuarios y se remapean sus perfiles con el procedimiento descrito; SHALL recomendar una prueba de restauración en el proyecto de práctica cada trimestre.

#### Scenario: Restauración en el proyecto de práctica
- **WHEN** se sigue la guía con un respaldo reciente
- **THEN** el proyecto de práctica queda con las mismas tablas y filas que el origen y la verificación de conteos coincide

#### Scenario: Pérdida de la clave privada
- **WHEN** se pierde la clave privada de cifrado
- **THEN** la guía advierte que los respaldos anteriores no son recuperables y describe cómo generar un par nuevo y actualizar la variable

### Requirement: Vigilancia del tamaño y de los límites
La guía de operación SHALL incluir una consulta de tamaño de base y tablas, el umbral de aviso (400 MB de 500 MB) y qué hacer al acercarse al límite (depurar `estado_alumno` y `resultado_historial` antiguos con el procedimiento previsto o pasar de plan).

#### Scenario: Base cerca del límite
- **WHEN** la consulta muestra más de 400 MB
- **THEN** la guía indica los pasos de depuración con su impacto sobre las vistas y tendencias
