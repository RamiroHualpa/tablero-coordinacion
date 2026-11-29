# Spec Delta

## Purpose

Define quién puede hacer qué y sobre qué parte de la jerarquía académica, mediante roles con capacidades y alcances por carrera, dictado o comisión, evaluados por funciones únicas que usan todas las políticas.

## ADDED Requirements

### Requirement: Perfil de usuario
La base SHALL tener la tabla `perfil` con `user_id` (clave primaria y clave foránea a `auth.users`), `nombre`, `rol` y `activo`, donde `rol` SHALL ser uno de `admin`, `coordinacion_carrera`, `coordinacion_materia`, `tutor` y `lectura`.

#### Scenario: Rol inexistente
- **WHEN** se inserta un perfil con rol `director`
- **THEN** la base lo rechaza por restricción de dominio

#### Scenario: Usuario eliminado de autenticación
- **WHEN** se borra el usuario de `auth.users`
- **THEN** su perfil y sus alcances se eliminan en cascada

### Requirement: Alcances jerárquicos
La tabla `alcance` SHALL asociar un `user_id` con un `tipo` (`carrera`, `dictado` o `comision`) y un `ref_id`, único por la terna, y la base SHALL rechazar un alcance cuyo `ref_id` no exista en la tabla que corresponde al `tipo`.

#### Scenario: Referencia inexistente
- **WHEN** se inserta un alcance de tipo `comision` con un `ref_id` que no es una comisión
- **THEN** la base lo rechaza

#### Scenario: Varios alcances
- **WHEN** un tutor recibe alcance sobre dos comisiones
- **THEN** ambos alcances conviven y el tutor ve ambas

### Requirement: Cobertura descendente
Un alcance SHALL cubrir el nodo indicado y todos sus descendientes: carrera cubre sus materias, dictados y comisiones; dictado cubre sus comisiones; comisión cubre solo esa comisión.

#### Scenario: Alcance de carrera
- **WHEN** un usuario tiene alcance sobre la carrera TUP
- **THEN** `tiene_alcance('comision', c)` es verdadera para toda comisión de un dictado de una materia de TUP y falsa para las de otra carrera

#### Scenario: Alcance de comisión
- **WHEN** un usuario tiene alcance sobre una sola comisión
- **THEN** `tiene_alcance('dictado', d)` es falsa para el dictado de esa comisión, porque el alcance no cubre hacia arriba

### Requirement: Visibilidad de contexto
Un usuario SHALL poder leer las filas de carrera, materia y dictado que son ancestros de los nodos cubiertos por sus alcances, para mostrar contexto, sin que eso le dé acceso a comisiones ni a hechos de nodos hermanos.

#### Scenario: Tutor y su dictado
- **WHEN** un tutor con alcance sobre una comisión consulta `dictado`
- **THEN** ve el dictado de su comisión (incluidas sus reglas y umbrales) y ningún otro

### Requirement: Capacidades por rol
La tabla `rol_capacidad` SHALL definir, para cada rol, las capacidades `ingestar`, `catalogo_escribir`, `gestion_escribir` y `usuarios_administrar`, con la matriz: `admin` todas; `coordinacion_carrera` ingestar, catalogo_escribir y gestion_escribir; `coordinacion_materia` ingestar y gestion_escribir; `tutor` ingestar; `lectura` ninguna.

#### Scenario: Consulta de capacidad
- **WHEN** un usuario con rol `coordinacion_materia` evalúa `tiene_capacidad('catalogo_escribir')`
- **THEN** el resultado es falso

#### Scenario: Matriz inmodificable por el tablero
- **WHEN** cualquier usuario del tablero intenta modificar `rol_capacidad`
- **THEN** la base lo rechaza, incluido el administrador

### Requirement: Funciones de alcance
La base SHALL ofrecer las funciones `id_usuario()`, `perfil_activo()`, `rol_usuario()`, `es_admin()`, `tiene_capacidad(text)`, `tiene_alcance(text, uuid)` y las funciones de conjunto `carreras_alcanzadas()`, `dictados_alcanzados()`, `comisiones_alcanzadas()`, `carreras_visibles()`, `dictados_visibles()` y `alumnos_visibles()`, todas de ejecución como definidor, con `search_path` fijo, ejecutables solo por usuarios autenticados.

#### Scenario: Anónimo
- **WHEN** el rol `anon` intenta ejecutar `comisiones_alcanzadas()`
- **THEN** la base rechaza la ejecución por falta de permiso

#### Scenario: Administrador
- **WHEN** un administrador activo evalúa `comisiones_alcanzadas()`
- **THEN** recibe todas las comisiones del catálogo sin necesidad de alcances

### Requirement: Consulta de perfiles
La base SHALL ofrecer `perfiles_del_alcance()`, que devuelve `user_id`, `nombre` y `rol` del perfil propio y de los perfiles con algún alcance que intersecta el del usuario (todos para `admin`), y `usuarios_sin_perfil()`, que devuelve `user_id`, `email` y `ultimo_ingreso` de los usuarios de `auth.users` sin perfil y solo a `admin`; ambas ejecutables solo por usuarios autenticados.

#### Scenario: Tutor y autores
- **WHEN** un tutor consulta `perfiles_del_alcance()`
- **THEN** ve su perfil y los de quienes comparten su comisión, sin email y sin perfiles de otras carreras

#### Scenario: Invitado sin perfil
- **WHEN** el administrador consulta `usuarios_sin_perfil()` tras invitar a una persona
- **THEN** la lista incluye su `user_id` y su email

#### Scenario: Consulta de un no administrador
- **WHEN** un tutor consulta `usuarios_sin_perfil()`
- **THEN** recibe cero filas

#### Scenario: Anónimo
- **WHEN** el rol `anon` ejecuta `perfiles_del_alcance()`
- **THEN** la base rechaza la ejecución por falta de permiso

### Requirement: Perfil inactivo o ausente
Un usuario sin perfil o con `activo` falso SHALL tener un rol nulo, ninguna capacidad y conjuntos de alcance vacíos.

#### Scenario: Perfil desactivado
- **WHEN** el administrador marca `activo = false` en el perfil de un tutor
- **THEN** en su próxima consulta el tutor no ve ninguna fila de ninguna tabla del modelo

#### Scenario: Sin perfil
- **WHEN** un usuario autenticado sin fila en `perfil` evalúa `rol_usuario()`
- **THEN** el resultado es nulo
