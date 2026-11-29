# Spec Delta

## Purpose

Permite probar el esquema, las funciones y las políticas de seguridad completas, con cada rol, sin instalar PostgreSQL ni Docker, y deja un arnés reutilizable para los changes que agregan SQL.

## ADDED Requirements

### Requirement: Base en memoria con las migraciones reales
El arnés SHALL crear una base PGlite en memoria, cargar un esquema `auth` de reemplazo y aplicar en orden todos los archivos de `supabase/migrations/`, sin copias ni versiones simplificadas de las migraciones.

#### Scenario: Base lista
- **WHEN** una prueba invoca `crearBase()`
- **THEN** obtiene una base con las tablas, funciones y políticas de producción en menos de 5 segundos

#### Scenario: Migración rota
- **WHEN** una migración contiene un error de SQL
- **THEN** `crearBase()` falla indicando el archivo y la línea

### Requirement: Esquema auth de reemplazo
El reemplazo de `auth` SHALL crear `auth.users`, `auth.uid()`, `auth.role()` y `auth.jwt()` con el mismo contrato que Supabase (lectura de `request.jwt.claim.sub` y `request.jwt.claims`), y los roles `anon`, `authenticated` y `service_role`, y SHALL vivir fuera de `supabase/migrations/`.

#### Scenario: Identidad simulada
- **WHEN** una sesión fija `request.jwt.claim.sub` en un UUID
- **THEN** `auth.uid()` devuelve ese UUID

#### Scenario: Sin sesión
- **WHEN** no hay claim configurado
- **THEN** `auth.uid()` devuelve nulo

### Requirement: Ejecución como un usuario concreto
El arnés SHALL ofrecer `como(db, usuario, fn)` que ejecuta la función dentro de una transacción con `SET LOCAL ROLE authenticated` (o `anon` si no hay usuario) y la identidad indicada, y revierte la transacción al terminar.

#### Scenario: Aislamiento entre pruebas
- **WHEN** una prueba inserta filas dentro de `como` y termina
- **THEN** la siguiente prueba no ve esas filas

### Requirement: Comprobación de que RLS se aplica
El arnés SHALL incluir una prueba canario que falle si las consultas hechas con `como` evaden RLS (por ejemplo, por ejecutarse como superusuario).

#### Scenario: Canario
- **WHEN** un usuario sin perfil cuenta las filas de `carrera` con datos cargados
- **THEN** el conteo es cero, y si fuera mayor que cero la suite entera falla

### Requirement: Cargador del catálogo sintético
El arnés SHALL ofrecer `cargarCatalogo(db, catalogo)` que, con privilegios de dueño, inserta carrera, campus, periodo, materias, dictados, comisiones, docentes y los usuarios con perfil y alcance de `contrato/ejemplos/sinteticos/catalogo.json`, con UUID determinista por clave natural, y `agregarCarreraAjena(db)` que agrega una segunda carrera con su dictado y comisión para probar aislamiento entre carreras.

#### Scenario: Identificadores estables
- **WHEN** se carga el catálogo dos veces en bases distintas
- **THEN** cada comisión tiene el mismo UUID en ambas

### Requirement: Cobertura por rol
La suite SHALL probar, para cada rol (`admin`, `coordinacion_carrera`, `coordinacion_materia`, `tutor`, `lectura`, sin perfil y perfil inactivo), el conteo de filas visibles de cada tabla con datos conocidos y los intentos de escritura permitidos y denegados.

#### Scenario: Matriz completa
- **WHEN** corre la suite
- **THEN** cada requisito de `seguridad-por-fila`, `roles-y-alcances` y `registro-cerrado` tiene al menos una prueba que lo ejercita

#### Scenario: Cobertura de tablas
- **WHEN** se agrega una tabla a `public`
- **THEN** una prueba de auditoría falla hasta que la tabla figure en la matriz de pruebas por rol

### Requirement: Sin servicios ni red
Las pruebas SHALL correr con `npm test -w supabase` en Windows, Linux y la CI sin servicios instalados ni acceso a red, y la suite SHALL completarse en menos de 60 segundos.

#### Scenario: Ejecución en CI
- **WHEN** corre el trabajo `typescript` de la CI
- **THEN** la suite de la base se ejecuta y pasa sin variables de entorno de Supabase
