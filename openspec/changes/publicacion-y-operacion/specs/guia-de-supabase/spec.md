# Guía de Supabase

## ADDED Requirements

### Requirement: Guía paso a paso para una persona sin experiencia
`docs/guia-supabase.md` SHALL describir, en orden y con capturas descritas en texto, cómo crear la cuenta y el proyecto de Supabase (región, nombre, contraseña de base guardada en un gestor), obtener la URL y la clave anon, y qué NO copiar (la clave `service_role` y la contraseña de la base), indicando en cada paso qué debe verse al terminar para confirmar que salió bien.

#### Scenario: Seguir la guía desde cero
- **WHEN** una persona sin proyecto sigue la guía
- **THEN** al final tiene un proyecto con las migraciones aplicadas, un administrador que puede ingresar y el sitio publicado, con una verificación explícita en cada etapa

#### Scenario: Advertencia sobre claves
- **WHEN** la guía llega a la pantalla de claves de la API
- **THEN** marca con claridad que solo la clave `anon` se carga en GitHub y que la `service_role` no se copia en ningún lado

### Requirement: Migraciones por dos caminos
La guía SHALL ofrecer dos formas de aplicar las migraciones: pegar en el editor SQL el archivo consolidado generado por `herramientas/armar_migraciones.py`, y usar la CLI de Supabase por `npx` (`link` y `db push --db-url`) sin instalar Docker; SHALL indicar el orden, que cada ejecución corre dentro de una transacción para no dejar cambios parciales, y cómo comprobar el resultado.

#### Scenario: Archivo consolidado
- **WHEN** se ejecuta el armado
- **THEN** produce un solo archivo SQL con las migraciones en orden numérico y un encabezado con la versión del repositorio y el hash de cada migración

#### Scenario: Repetir la ejecución
- **WHEN** la persona vuelve a pegar el archivo en un proyecto que ya tiene el esquema (existe `public.perfil`)
- **THEN** el archivo se detiene al comienzo con un mensaje que explica que el proyecto ya está migrado y no cambia nada; para migraciones nuevas la guía indica pegar solo los archivos posteriores

#### Scenario: Verificación de RLS
- **WHEN** la persona ejecuta la consulta de comprobación incluida en la guía
- **THEN** todas las tablas del esquema `public` figuran con seguridad a nivel de fila activada

### Requirement: Configuración de Auth
La guía SHALL indicar la configuración requerida de Authentication: registro de usuarios nuevos desactivado, proveedores externos desactivados, URL del sitio y lista de redirecciones permitidas (la URL publicada y `http://localhost:5173/**`), longitud mínima de contraseña, plantillas de correo de invitación y de recuperación usando el enlace de confirmación, y la advertencia sobre el límite de correos del servicio integrado y la opción de SMTP propio.

#### Scenario: Registro cerrado
- **WHEN** alguien llama al endpoint de registro de la API con la clave anon
- **THEN** la API lo rechaza porque el registro está desactivado

#### Scenario: Recuperación de contraseña
- **WHEN** se prueba «Olvidé mi contraseña» con un usuario invitado
- **THEN** el correo llega, el enlace vuelve al sitio publicado y permite fijar una contraseña nueva

### Requirement: Primer administrador
La guía SHALL documentar cómo crear al primer administrador, dado que la base no crea perfiles automáticamente: invitarse, copiar su UUID de Authentication → Users y ejecutar en el editor SQL un `INSERT` único en `perfil` con rol `admin`, protegido para no insertar nada si ya existe un administrador; a partir de ahí todo se gestiona desde el tablero.

#### Scenario: Primer ingreso
- **WHEN** la persona sigue los pasos
- **THEN** ingresa al tablero con rol `admin` y ve la vista Administración

#### Scenario: Instrucción repetida
- **WHEN** ya existe un administrador y alguien ejecuta otra vez el `INSERT` de arranque
- **THEN** la condición de la sentencia hace que no inserte ninguna fila y la guía lo explica

#### Scenario: Usuario sin perfil
- **WHEN** alguien se invitó pero todavía no ejecutó el paso del perfil
- **THEN** al ingresar ve «Tu usuario todavía no tiene un perfil asignado» y la guía indica qué paso falta

### Requirement: Variables y secretos en GitHub
La guía SHALL listar con nombre exacto qué se carga como variable de repositorio (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`), qué como secreto (`SUPABASE_DB_URL` para el respaldo, y la clave pública de cifrado como variable) y los ajustes de Pages (origen: GitHub Actions).

#### Scenario: Primera publicación
- **WHEN** se cargan las variables y se lanza `pages.yml`
- **THEN** el sitio queda disponible y la guía indica cómo reconocer un éxito y los tres errores más comunes

### Requirement: Verificador de acceso anónimo
El repositorio SHALL incluir `herramientas/verificar_acceso_anonimo.mjs`, que con la URL y la clave anon intenta leer cada tabla de `public`, invocar las funciones de escritura y registrar un usuario, y SHALL informar OK solo si todo es rechazado o devuelve cero filas.

#### Scenario: Proyecto bien configurado
- **WHEN** se ejecuta el verificador
- **THEN** todas las comprobaciones dan OK y el resumen lo indica

#### Scenario: RLS apagada en una tabla
- **WHEN** una tabla devuelve filas con la clave anon
- **THEN** el verificador marca ERROR con el nombre de la tabla y termina con código distinto de cero

### Requirement: Proyecto de práctica separado
La guía SHALL recomendar un segundo proyecto de Supabase para pruebas con el seed sintético y SHALL prohibir cargar datos reales en él y datos sintéticos en el de producción.

#### Scenario: Cargar el seed
- **WHEN** la guía explica cómo cargar el seed
- **THEN** lo restringe al proyecto de práctica y advierte cómo reconocerlo por su nombre
