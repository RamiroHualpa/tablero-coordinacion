# Spec Delta

## Purpose

Asegura que solo puedan usar el tablero las personas invitadas y habilitadas por el administrador, y que una cuenta creada por cualquier otra vía no vea ni escriba nada.

## ADDED Requirements

### Requirement: Sin autoservicio de perfiles
La base SHALL NOT crear perfiles ni alcances automáticamente al registrarse un usuario en `auth.users`, y las escrituras sobre `perfil` y `alcance` SHALL estar permitidas únicamente a usuarios con la capacidad `usuarios_administrar`.

#### Scenario: Alta de usuario en autenticación
- **WHEN** se inserta un usuario nuevo en `auth.users`
- **THEN** no aparece ninguna fila en `perfil` ni en `alcance`

#### Scenario: Auto-asignación de rol
- **WHEN** un usuario autenticado con rol `tutor` intenta insertar un perfil `admin` para sí mismo
- **THEN** la base lo rechaza

### Requirement: Usuario sin perfil no ve nada
Un usuario autenticado sin perfil activo SHALL recibir cero filas de todas las tablas del modelo, incluidas las de catálogo, `campus` y `periodo`, y SHALL poder consultar únicamente su propia fila de `perfil` si existe.

#### Scenario: Cuenta creada por registro abierto
- **WHEN** alguien obtiene una cuenta en el proyecto y consulta cada tabla con su sesión
- **THEN** todas devuelven cero filas

#### Scenario: Escalada por actualización de perfil
- **WHEN** un tutor actualiza su propio `rol` a `admin` o su propio `activo`
- **THEN** la base no modifica ninguna fila

### Requirement: Lectura del propio perfil
Todo usuario con perfil SHALL poder leer su propia fila de `perfil` y sus propios `alcance`, aunque su perfil esté inactivo, para que el tablero explique por qué no hay datos.

#### Scenario: Perfil inactivo
- **WHEN** un usuario con perfil inactivo lee `perfil`
- **THEN** ve su fila con `activo` falso y ninguna otra tabla devuelve filas

### Requirement: Administración de usuarios
Un administrador activo SHALL poder leer, insertar, actualizar y borrar `perfil` y `alcance` de cualquier usuario, y no SHALL poder borrar ni desactivar a sí mismo si es el único administrador activo.

#### Scenario: Último administrador
- **WHEN** el único administrador activo intenta desactivar su perfil
- **THEN** la base lo rechaza con un mensaje que indica que debe quedar al menos un administrador activo

#### Scenario: Asignar alcance
- **WHEN** un administrador inserta un alcance de tipo `comision` para un tutor
- **THEN** el tutor ve esa comisión en su siguiente consulta

### Requirement: Registro deshabilitado en el proyecto
El repositorio SHALL incluir `supabase/config.toml` con `enable_signup = false` y la guía de operación SHALL indicar desactivar el registro en el panel de Supabase, y el diseño SHALL NOT depender de esa configuración para la seguridad de los datos.

#### Scenario: Configuración presente
- **WHEN** se revisa `supabase/config.toml`
- **THEN** la sección `[auth]` declara `enable_signup = false`

#### Scenario: Registro abierto por error
- **WHEN** el registro del proyecto queda abierto y alguien crea una cuenta
- **THEN** la cuenta no ve ningún dato, porque no tiene perfil activo
