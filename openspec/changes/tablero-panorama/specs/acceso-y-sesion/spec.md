# Acceso y sesión

## ADDED Requirements

### Requirement: Login con email y contraseña
El tablero SHALL autenticar con Supabase Auth mediante email y contraseña y SHALL NOT ofrecer ninguna pantalla ni llamada de registro (`signUp`). Las cuentas se crean por invitación desde el panel de Supabase.

#### Scenario: Ingreso correcto
- **WHEN** un usuario con perfil activo ingresa email y contraseña válidos
- **THEN** se crea la sesión y se lo lleva a la última ruta pedida o, si no hubo, al Panorama de carrera

#### Scenario: Credenciales inválidas
- **WHEN** el email o la contraseña no son válidos
- **THEN** se muestra «Email o contraseña incorrectos» sin indicar cuál de los dos falló y el formulario conserva el email

#### Scenario: No hay registro
- **WHEN** alguien busca crear una cuenta desde la pantalla de acceso
- **THEN** no existe enlace ni ruta de registro y el texto indica que las cuentas las da la coordinación

### Requirement: Recuperación de contraseña
El tablero SHALL permitir pedir un correo de recuperación y fijar una contraseña nueva usando el flujo PKCE de Supabase, de modo que el código de intercambio viaje como parámetro de consulta y no choque con el `HashRouter`.

#### Scenario: Pedido de recuperación
- **WHEN** el usuario ingresa su email en «Olvidé mi contraseña»
- **THEN** se llama a `resetPasswordForEmail` con `redirectTo` apuntando a la raíz publicada y se muestra siempre el mismo mensaje, exista o no la cuenta

#### Scenario: Retorno desde el correo
- **WHEN** el navegador vuelve con `?code=<codigo>` en la URL
- **THEN** la aplicación intercambia el código con `exchangeCodeForSession`, limpia el parámetro de la URL y abre la pantalla «Nueva contraseña»

#### Scenario: Código vencido
- **WHEN** el intercambio del código falla
- **THEN** se muestra un error con el botón «Pedir otro correo»

### Requirement: Sesión y perfil activo
El tablero SHALL mantener la sesión con renovación automática del token y SHALL cargar `perfil` y `alcance` del usuario antes de mostrar cualquier vista; si no existe perfil o `activo` es falso, SHALL mostrar una pantalla de acceso pendiente sin datos.

#### Scenario: Usuario invitado sin perfil
- **WHEN** un usuario autenticado no tiene fila en `perfil`
- **THEN** ve «Tu usuario todavía no tiene un perfil asignado, pedíselo a la coordinación» y ninguna consulta de datos se dispara

#### Scenario: Perfil desactivado durante la sesión
- **WHEN** la lectura periódica del perfil devuelve `activo = false`
- **THEN** se cierra la sesión y se muestra la pantalla de acceso pendiente

#### Scenario: Rol visible solo para la interfaz
- **WHEN** la interfaz oculta una entrada de menú por rol
- **THEN** la ocultación es solo comodidad y la seguridad sigue en RLS: una consulta directa fuera del alcance devuelve cero filas

### Requirement: Cierre de sesión que purga cachés
Al cerrar sesión, expirar la sesión o cambiar de usuario, el tablero SHALL vaciar la caché de TanStack Query y borrar la caché de IndexedDB del usuario saliente.

#### Scenario: Cierre manual
- **WHEN** el usuario elige «Cerrar sesión»
- **THEN** se cierra la sesión en Supabase, se vacían ambas cachés y se vuelve a la pantalla de acceso

#### Scenario: Dos usuarios en el mismo navegador
- **WHEN** ingresa un segundo usuario en el mismo navegador
- **THEN** no puede leer entradas de caché del primero porque cada clave incluye el `user_id`
