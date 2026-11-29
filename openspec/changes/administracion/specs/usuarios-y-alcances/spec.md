# Usuarios y alcances

## ADDED Requirements

### Requirement: Página de usuarios solo para administración
La sección Usuarios SHALL mostrarse únicamente al rol `admin`, porque la base solo permite leer perfiles y alcances ajenos a quien tiene la capacidad `usuarios_administrar`; los demás roles SHALL no verla en el menú de Administración.

#### Scenario: Coordinación de carrera
- **WHEN** un usuario `coordinacion_carrera` abre Administración
- **THEN** ve Catálogo, Actividades y Reglas, y no ve Usuarios

#### Scenario: Ruta directa
- **WHEN** un usuario sin la capacidad abre `#/administracion/usuarios`
- **THEN** ve «No tenés acceso a esta sección»

### Requirement: Alta de perfil para un usuario invitado
El administrador SHALL poder crear el `perfil` de una persona ya invitada desde el panel de Supabase pegando su identificador de usuario (UUID) y completando nombre, rol y estado; la sección SHALL listar con `usuarios_sin_perfil()` (solo administradores) a los invitados sin perfil con su email y la acción «Asignar perfil», y dejar el campo manual como alternativa.

#### Scenario: Con el identificador pegado
- **WHEN** el administrador pega el UUID copiado de Authentication → Users y completa nombre y rol
- **THEN** se crea el perfil y la persona puede ver datos en cuanto tenga alcances

#### Scenario: UUID inexistente
- **WHEN** el UUID no corresponde a un usuario de autenticación
- **THEN** la base rechaza el alta y la interfaz muestra «Ese identificador no existe en Authentication; revisá que la persona haya sido invitada»

#### Scenario: Invitado en la lista
- **WHEN** el administrador abre la sección tras invitar a una persona desde Supabase
- **THEN** aparece en la lista de `usuarios_sin_perfil()` y «Asignar perfil» le crea el perfil sin pegar el UUID

### Requirement: Edición de rol y estado
El administrador SHALL poder editar nombre, rol (`admin`, `coordinacion_carrera`, `coordinacion_materia`, `tutor`, `lectura`) y `activo` de un perfil, con confirmación al cambiar el rol o desactivar.

#### Scenario: Dar perfil a un tutor
- **WHEN** se asigna rol `tutor`, nombre y estado activo a un usuario sin perfil
- **THEN** se crea el perfil y el sistema advierte «Este usuario no verá datos hasta que le agregues un alcance» si no tiene alcances

#### Scenario: Desactivar un usuario
- **WHEN** se pone `activo = false`
- **THEN** en su próxima consulta no ve ningún dato y el tablero cierra su sesión al detectarlo

### Requirement: Alcances por carrera, dictado o comisión
El administrador SHALL poder agregar y quitar `alcance` (tipo `carrera`, `dictado` o `comision`) eligiendo la entidad en un selector con búsqueda del catálogo, y la pantalla SHALL mostrar el alcance efectivo resumido (cuántas comisiones y dictados cubre).

#### Scenario: Alcance por comisión
- **WHEN** se agrega a un tutor el alcance `comision` de «M25 C4-03»
- **THEN** el resumen indica «1 comisión de 1 dictado»

#### Scenario: Alcance duplicado o redundante
- **WHEN** se agrega un alcance de comisión que ya está cubierto por uno de dictado del mismo usuario
- **THEN** se avisa que es redundante y se permite cancelar

#### Scenario: Rol y alcance incoherentes
- **WHEN** se asigna alcance de carrera a un usuario con rol `tutor`
- **THEN** se advierte que verá todos los datos de la carrera y se pide confirmar

### Requirement: Guardas de seguridad
El sistema SHALL impedir desde la interfaz desactivar o degradar al propio usuario y quitar el rol al último administrador activo (la base lo refuerza con un disparador), y SHALL registrar en `bitacora` cada alta o baja de alcance en el ámbito del nodo afectado, con la etiqueta de entrada automática.

#### Scenario: Último administrador
- **WHEN** se intenta quitar el rol `admin` al único administrador activo
- **THEN** se rechaza con «El sistema debe conservar al menos un administrador activo»

#### Scenario: Auto-degradación
- **WHEN** un administrador intenta cambiar su propio rol
- **THEN** el control está deshabilitado y se explica que otro administrador debe hacerlo

#### Scenario: Registro de un alcance
- **WHEN** se agrega un alcance de dictado a una persona
- **THEN** `bitacora` recibe una entrada automática del ámbito dictado con autor y fecha

### Requirement: Guía del flujo de invitación
El repositorio SHALL documentar en `docs/administracion.md` el flujo completo: invitar desde el panel de Supabase (Authentication → Users → Invite user), el correo que recibe la persona, cómo fija su contraseña, cómo copiar su UUID, cómo asignarle perfil y alcances en el tablero, y cómo darla de baja.

#### Scenario: Alta de un tutor
- **WHEN** la coordinación sigue la guía para un tutor nuevo
- **THEN** al terminar el tutor puede ingresar y ver solo su comisión, y la guía incluye la verificación de ese resultado
