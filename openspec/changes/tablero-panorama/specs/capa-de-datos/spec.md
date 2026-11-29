# Capa de datos

## ADDED Requirements

### Requirement: Cliente de datos único con dos implementaciones
Toda lectura o escritura de la aplicación SHALL pasar por `ClienteDatos`, una interfaz con el subconjunto de PostgREST que usa el tablero (`from(tabla)` con `select`, `eq`, `in`, `gte`, `lte`, `ilike`, `order`, `range`, `limit`, `insert`, `update`, `upsert`, `delete`, y `rpc(nombre, args)`), implementada por supabase-js y por un cliente demo en memoria. Ningún componente SHALL importar `@supabase/supabase-js` fuera de `app/src/datos/`.

#### Scenario: Misma consulta en ambos modos
- **WHEN** una vista pide `from('indicador_comision').select('*').eq('comision_id', id)`
- **THEN** devuelve la misma forma de datos con Supabase y con el cliente demo

#### Scenario: Dependencia directa prohibida
- **WHEN** una prueba de arquitectura recorre los imports de `app/src`
- **THEN** falla si encuentra `@supabase/supabase-js` fuera de `app/src/datos/`

### Requirement: Datos agregados primero, detalle bajo demanda
El Panorama SHALL leer solo `indicador_comision`, `alerta`, `snapshot` (último por comisión) y el catálogo. El detalle de un dictado (`inscripcion`, `alumno`, `resultado`, `actividad`, `estado_alumno` del último corte) SHALL cargarse únicamente al entrar a Materia, Comisión o Alumno de ese dictado, en páginas de 1000 filas con paginación por clave (`id` mayor que el último recibido), con barra de progreso y sin bloquear la interfaz.

#### Scenario: Entrada al panorama
- **WHEN** el usuario abre el Panorama
- **THEN** no se consulta `resultado` en ninguna de sus páginas

#### Scenario: Carga de un dictado grande
- **WHEN** un dictado tiene 15 000 resultados
- **THEN** se piden 15 páginas, la vista muestra el avance y renderiza el resumen en cuanto llega la primera página

#### Scenario: Falla de una página
- **WHEN** una página falla tras los reintentos
- **THEN** se conservan las ya recibidas, se marca el dictado como «carga incompleta» y se ofrece reintentar solo lo que falta

### Requirement: Caché en memoria e IndexedDB con invalidación por corte
El detalle de un dictado SHALL guardarse en IndexedDB con clave `(user_id, dictado_id, ultimo_corte)`, donde `ultimo_corte` es la mayor `fecha_corte` de sus snapshots. Antes de usar la caché, el tablero SHALL consultar el `ultimo_corte` vigente y descartar la entrada si cambió.

#### Scenario: Segunda visita sin datos nuevos
- **WHEN** el usuario vuelve a un dictado cuyo `ultimo_corte` no cambió
- **THEN** el detalle se lee de IndexedDB sin pedir `resultado` a la red

#### Scenario: Ingesta nueva
- **WHEN** hay un snapshot posterior
- **THEN** la entrada vieja se descarta y se recarga el detalle

#### Scenario: IndexedDB no disponible
- **WHEN** el navegador bloquea IndexedDB (ventana privada)
- **THEN** la aplicación funciona solo con la caché en memoria y no muestra error

### Requirement: Motor local de filtrado y agrupación
El tablero SHALL ofrecer un motor local (`app/src/motor/`) que, sobre arreglos de filas ya cargadas, filtre por predicados, agrupe por una o más dimensiones y calcule las medidas `conteo`, `suma`, `promedio`, `mediana`, `minimo`, `maximo` y `porcentaje` (sobre el total del grupo padre), además de medidas personalizadas `{ nombre, reducir(filas) }`, sin dependencias de React.

#### Scenario: Agrupar por comisión y tipo
- **WHEN** se agrupa por `comision` y `tipo_actividad` con la medida `porcentaje` de entregas
- **THEN** devuelve una fila por par con el valor calculado y los grupos vacíos no se inventan

#### Scenario: Rendimiento
- **WHEN** se filtra y agrupa un conjunto de 15 000 filas
- **THEN** el cálculo termina en menos de 100 ms en la prueba de rendimiento con el seed sintético

#### Scenario: Mediana con datos faltantes
- **WHEN** hay notas nulas
- **THEN** la mediana y el promedio las excluyen y el resultado informa cuántas filas se descartaron

### Requirement: Datos personales mínimos y sin registro
La capa de datos SHALL NOT registrar en consola ni en la URL nombres de alumnos; la búsqueda de alumno SHALL exigir al menos 3 caracteres y SHALL ejecutarse contra el servidor con el alcance del usuario.

#### Scenario: Búsqueda corta
- **WHEN** se escriben 2 caracteres en el buscador de alumnos
- **THEN** no se envía ninguna consulta

#### Scenario: Identificador en la URL
- **WHEN** se abre la ficha de un alumno
- **THEN** la URL contiene el `id` interno y no el apellido
