# Guía de Supabase: del proyecto vacío al tablero publicado

Versión del sistema: 0.1.0

Esta guía es para la persona que administra el tablero y **no necesita saber programar**. Al terminar tenés un proyecto de Supabase con la base armada, un administrador que puede ingresar y el sitio publicado en GitHub Pages, con una comprobación al final de cada etapa.

> **Estado de esta guía.** El recorrido completo todavía **no fue probado de punta a punta** sobre un proyecto real de Supabase (es la tarea 5.1 del change `publicacion-y-operacion`). Los nombres de menús y botones de los paneles de Supabase y de GitHub cambian con el tiempo: si algo no se llama igual, buscá la opción por su función (por ejemplo «SMTP» o «Redirect URLs») y anotá el desvío para corregir esta guía. Los pasos marcados con **[a confirmar]** son los que más dependen de pantallas que no pudimos verificar.

## Qué necesitás antes de empezar

- Un correo propio para la cuenta de Supabase y un **gestor de contraseñas** (cualquiera: Bitwarden, KeePass, el del navegador). Vas a guardar ahí la contraseña de la base de datos.
- Permisos de administración sobre el repositorio de GitHub `RamiroHualpa/tablero-coordinacion` (para cargar variables y habilitar Pages).
- Una PC con **Python 3.11 o superior** (para armar el archivo de migraciones) y, para el verificador final, **Node 22 o superior**. No hace falta instalar PostgreSQL ni Docker.
- Entre 45 y 90 minutos la primera vez.

Vas a trabajar con **dos proyectos de Supabase** (el plan gratuito permite dos):

| Proyecto | Nombre sugerido | Datos | Para qué |
|---|---|---|---|
| Producción | `tablero-coordinacion` | Reales | Lo que usa la coordinación |
| Práctica | `tablero-practica` | **Solo sintéticos** | Ensayar esta guía, probar restauraciones y capacitar |

**Regla de oro:** nunca cargues datos reales en el proyecto de práctica ni datos sintéticos en el de producción. Antes de ejecutar nada en el editor SQL, mirá el nombre del proyecto en la esquina superior izquierda del panel y confirmá que es el que querés.

## Paso 1. Crear la cuenta de Supabase

1. Entrá a <https://supabase.com> y elegí «Start your project» (o «Sign in» si ya tenés cuenta).
2. Registrate con tu correo (o con tu cuenta de GitHub si preferís) y confirmá el correo.
3. Si te pide crear una «organización», creá una con el nombre de la carrera (por ejemplo `TUP`) y dejá el plan **Free**.

**Qué deberías ver:** el panel de Supabase con la lista de proyectos vacía.

## Paso 2. Crear el proyecto

1. Elegí «New project».
2. **Name:** `tablero-coordinacion` (producción) o `tablero-practica` (práctica).
3. **Database Password:** usá el botón para generar una contraseña larga y **guardala ya en el gestor de contraseñas**, con el nombre del proyecto. No se vuelve a mostrar; si la perdés, se restablece desde el panel (Project Settings → Database).
4. **Region:** elegí la más cercana a quienes lo usan (para Argentina suele ser la de Sudamérica, si figura).
5. Confirmá con «Create new project» y esperá unos minutos.

**Qué deberías ver:** el panel del proyecto con el nombre elegido arriba a la izquierda y el menú lateral (Table Editor, SQL Editor, Authentication, etc.), sin tablas todavía.

## Paso 3. Copiar la URL y la clave pública (y qué NO copiar)

1. En el menú lateral entrá a **Project Settings → API** **[a confirmar]**: Supabase reorganiza esta pantalla cada tanto y hoy puede mostrar «API Keys» y «Data API» por separado.
2. Copiá dos datos y guardalos en un archivo de notas temporal:
   - **Project URL** (tiene la forma `https://<id-del-proyecto>.supabase.co`).
   - La clave **`anon`** («anon public»). Es un texto largo que empieza con `eyJ`. Es **pública por diseño**: va a estar visible en el sitio, y la seguridad la dan las reglas de la base (RLS), no el secreto de esta clave.
3. Si tu panel solo muestra claves con otro formato (por ejemplo una «publishable key»), esa también es la clave pública; usala en lugar de la `anon`. Verificá que el sitio construido funcione (paso 8) y avisá el desvío.

| Dato | ¿Se copia? | Dónde va |
|---|---|---|
| Project URL | Sí | Variable de GitHub `VITE_SUPABASE_URL` |
| Clave `anon` (o «publishable») | Sí | Variable de GitHub `VITE_SUPABASE_ANON_KEY` |
| Clave **`service_role`** (o «secret») | **NUNCA** | En ningún lado: ni GitHub, ni el repositorio, ni un chat, ni un correo |
| Contraseña de la base | Solo en el gestor y, dentro de la cadena de conexión, en el secreto `SUPABASE_DB_URL` | Nunca en variables, ni en archivos del repositorio |

> **Advertencia.** La clave `service_role` salta todas las protecciones de la base. Si alguna vez la copiás por error, tratala como expuesta: seguí «Se expuso una clave» en [`seguridad.md`](seguridad.md).

**Qué deberías ver:** tenés anotadas la URL y la clave `anon`, y sabés dónde está la `service_role` (para no tocarla).

## Paso 4. Armar la base (migraciones)

Las migraciones son los archivos SQL de `supabase/migrations/` que crean las tablas, las reglas de seguridad y las funciones. Se aplican **en orden** y cada ejecución corre dentro de una transacción: si algo falla, no queda nada a medias.

Elegí **uno** de los dos caminos.

### Camino A: archivo consolidado (recomendado)

1. En tu PC, abrí una terminal en la carpeta del repositorio.
2. Ejecutá:

   ```
   python herramientas/armar_migraciones.py
   ```

   Si querés elegir dónde se guarda el archivo: `python herramientas/armar_migraciones.py --salida RUTA`. Por omisión queda en `salidas/migraciones_consolidadas.sql` (esa carpeta no se sube a GitHub).
3. Abrí el archivo generado con el Bloc de notas, seleccioná todo y copiá.
4. En Supabase, abrí **SQL Editor → New query**, pegá el contenido y pulsá **Run**.

**Qué deberías ver:** un mensaje de éxito sin errores en rojo. El archivo trae un encabezado con la versión del repositorio y el hash de cada migración, para que puedas comprobar qué se aplicó.

**Si lo ejecutás dos veces:** el archivo tiene una guardia que se detiene al comienzo si ya existe la tabla `public.perfil`, con un mensaje que dice que el proyecto ya está migrado. No cambia nada. Cuando haya migraciones **nuevas** en el repositorio, no vuelvas a pegar el consolidado: pegá solo los archivos nuevos, de a uno y en orden de nombre.

### Camino B: CLI de Supabase con `npx` (sin Docker)

Sirve si preferís no copiar y pegar. Necesita Node 22 o superior; no instala nada permanente en tu PC.

1. En el panel: botón **Connect** (arriba) → pestaña de cadenas de conexión → elegí **Session pooler** y copiá la cadena. Reemplazá `[YOUR-PASSWORD]` por la contraseña de la base (la del gestor). **[a confirmar]** el lugar exacto del botón.
2. En la terminal, desde la carpeta del repositorio:

   ```
   npx supabase db push --db-url "<cadena de conexión del pooler de sesión>"
   ```

   Con `--db-url` no hace falta vincular el proyecto con `link`. Si `npx` te pregunta si puede descargar el paquete `supabase`, aceptá.
3. Esa cadena contiene la contraseña: **no la guardes en archivos** ni la pegues en chats. Cerrá la terminal al terminar.

**Qué deberías ver:** la lista de migraciones aplicadas, una por una, y ningún error.

### Comprobar que la seguridad quedó activa (los dos caminos)

En **SQL Editor** ejecutá esta consulta:

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

**Qué deberías ver:** una lista de tablas (`alerta`, `alumno`, `bitacora`, `carrera`, `perfil`, etc.) y en la columna `rowsecurity` el valor **`true` en todas**. Si alguna dice `false`, no sigas: avisá a quien mantiene el repositorio.

## Paso 5. Configurar el ingreso (Authentication)

Vas a cerrar el registro, para que **nadie pueda crearse una cuenta solo**: las personas se invitan una por una. En **Authentication** **[a confirmar]** (los nombres de las pestañas varían: «Sign In / Providers», «URL Configuration», «Email Templates»):

1. **Registro cerrado.** Desactivá **«Allow new users to sign up»** (permitir nuevos registros).
2. **Proveedores externos.** Dejá desactivados Google, GitHub y cualquier otro. Solo queda activo el ingreso con correo y contraseña.
3. **Longitud mínima de contraseña.** Subila a 12 caracteres o más.
4. **URL Configuration.**
   - **Site URL:** `https://ramirohualpa.github.io/tablero-coordinacion/`
   - **Redirect URLs:** agregá `https://ramirohualpa.github.io/tablero-coordinacion/` y, solo si alguien va a trabajar en el código, `http://localhost:5173/**`. No agregues nada más.
5. **Plantillas de correo.** En «Email Templates» revisá las de **Invite user** y **Reset Password**: tienen que usar el enlace de confirmación que trae Supabase (`{{ .ConfirmationURL }}`). Podés traducir el texto, pero no quites ese enlace.
6. **Límite de correos.** El servicio de correo integrado de Supabase tiene un tope de mensajes por hora que es bajo y puede cambiar. Si vas a invitar a muchas personas o ves que los correos no llegan, configurá un servidor de correo propio (busque «SMTP Settings» en Authentication). Consultá el límite vigente en la documentación de Supabase (sección «Auth → Rate limits»).

**Qué deberías ver:** en la configuración, el registro de nuevos usuarios apagado, la Site URL con la dirección del sitio y la lista de redirecciones con una o dos entradas.

**Prueba rápida del registro cerrado:** más adelante, el verificador del paso 9 intenta registrar un usuario con la clave pública y espera que Supabase lo rechace.

## Paso 6. Crear al primer administrador

El tablero no crea perfiles solo: una cuenta sin perfil activo no ve nada. Por eso el **primer** administrador se crea a mano, una única vez. Después todo se gestiona desde la vista **Administración** del tablero.

1. **Invitate.** En **Authentication → Users → Invite user**, escribí tu correo y enviá la invitación.
2. **Aceptá la invitación.** Abrí el correo, pulsá el enlace y elegí tu contraseña. Guardala en el gestor.
3. **Copiá tu identificador (UUID).** En **Authentication → Users**, buscá tu fila y copiá el valor de la columna **User UID** (tiene la forma `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).
4. **Creá el perfil.** En **SQL Editor → New query**, pegá lo siguiente reemplazando los dos marcadores (el UUID y tu nombre, dejando las comillas simples):

   ```sql
   insert into public.perfil (user_id, nombre, rol, activo)
   select '<UUID copiado>'::uuid, '<Tu nombre y apellido>', 'admin', true
   where not exists (select 1 from public.perfil where rol = 'admin');
   ```

   y pulsá **Run**.

**Qué deberías ver:** el resultado «Success» con **1 fila afectada**. Después, al ingresar al tablero (paso 8), la vista **Administración** aparece en el menú.

**Si ya había un administrador:** la condición `where not exists …` hace que la sentencia **no inserte ninguna fila** (0 filas afectadas). Eso es lo correcto: es una protección para que ejecutarla otra vez no cree un segundo administrador por error.

**Si alguien ingresa sin perfil:** ve el mensaje «Tu usuario todavía no tiene un perfil asignado, pedíselo a la coordinación». Significa que falta este paso (o el de Administración → Usuarios para el resto de las personas).

A partir de acá, para sumar tutores o coordinación se usa la vista **Administración** (página Usuarios), como describe [`administracion.md`](administracion.md).

## Paso 7. Cargar las variables y el secreto en GitHub

En GitHub, en el repositorio: **Settings → Secrets and variables → Actions**.

**Pestaña Variables → New repository variable** (una por una, con el nombre exacto):

| Nombre | Valor |
|---|---|
| `VITE_SUPABASE_URL` | La Project URL del paso 3 |
| `VITE_SUPABASE_ANON_KEY` | La clave `anon` (o «publishable») del paso 3. **Nunca la `service_role`** |
| `PAGES_HABILITADO` | `true` |

Las dos primeras **son variables y no secretos** a propósito: viajan dentro del sitio y cualquiera las puede leer; tratarlas como secretos solo daría una falsa sensación de protección.

**Para el respaldo semanal** (podés dejarlo para después, es opcional al principio; el detalle está en [`operacion.md`](operacion.md)):

| Tipo | Nombre | Valor |
|---|---|---|
| Variable | `RESPALDO_HABILITADO` | `true` |
| Variable | `BACKUP_AGE_RECIPIENT` | La **clave pública** de cifrado (empieza con `age1`). Se genera una vez, ver `operacion.md` |
| **Secreto** (pestaña Secrets) | `SUPABASE_DB_URL` | La cadena del **pooler de sesión** (paso 4, camino B), con la contraseña de la base ya puesta. No la conexión directa |

**Qué deberías ver:** en la pestaña Variables, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y `PAGES_HABILITADO`; el valor de las variables es visible, el de los secretos no.

**Habilitar Pages.** En **Settings → Pages → Build and deployment → Source**, elegí **GitHub Actions**. **Qué deberías ver:** el origen figura como «GitHub Actions» y todavía no hay sitio publicado.

## Paso 8. Primera publicación

1. Entrá a la pestaña **Actions** del repositorio, elegí el workflow **Pages** y pulsá **Run workflow** sobre la rama `main` (el campo `ref` se deja en `main`).
2. Esperá a que termine (unos minutos). El workflow construye el tablero real y el demo, revisa que no se haya colado una clave privada y publica.
3. Abrí `https://ramirohualpa.github.io/tablero-coordinacion/`.
4. Ingresá con tu correo y contraseña de administrador.

**Qué deberías ver:** el workflow `Pages` en verde; la pantalla de ingreso en la dirección del sitio; después de ingresar, el tablero con el menú (Panorama, Materia, Comisión, etc., y **Administración**). Todavía no hay datos hasta que se cargue el catálogo y los tutores suban su primer relevamiento. La versión de demostración (con datos inventados) está en `https://ramirohualpa.github.io/tablero-coordinacion/demo/`.

Si algo falla, mirá los **tres errores comunes de la primera publicación** en [`operacion.md`](operacion.md).

A partir de entonces, cada cambio aprobado en `main` se publica solo cuando la integración continua (CI) termina bien.

## Paso 9. Verificar que la clave pública no ve ni escribe nada

Este verificador usa **solo la clave pública**, la misma que cualquier visitante puede leer del sitio, e intenta lo que haría alguien malintencionado: leer cada tabla, registrar un usuario e invocar funciones. Debe correrse **después de cada publicación real**.

En PowerShell, desde la carpeta del repositorio (sin guardar nada en archivos):

```powershell
$env:SUPABASE_URL = "<URL del proyecto>"
$env:SUPABASE_ANON_KEY = "<clave anon>"
node herramientas/verificar_acceso_anonimo.mjs
```

(También acepta los nombres `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.) Al terminar, cerrá la ventana de PowerShell para que las variables desaparezcan.

**Qué deberías ver:** una línea OK por cada tabla y función revisada, y un resumen final que dice que todo fue rechazado o devolvió cero filas. La única función que la clave pública puede ejecutar a propósito es `ping` (la usa el mantenimiento semanal para que la base no se pause).

**Si algo falla:** el verificador marca **ERROR** con el nombre de la tabla o la función y termina con código distinto de cero. Eso es una filtración potencial: **dejá de usar el sistema con datos reales** y seguí [`seguridad.md`](seguridad.md). Guardá el resultado en la bitácora de operación (tabla al final de [`operacion.md`](operacion.md)).

## Paso 10. El proyecto de práctica

Repetí los pasos 1 a 9 con el proyecto `tablero-practica`. Para el sitio, la práctica no tiene su propio Pages: se usa para ensayar las migraciones, la restauración de respaldos y la capacitación, apuntando a un tablero que corrés en tu PC o simplemente con las herramientas de SQL.

- **Qué datos lleva:** solo sintéticos. El repositorio incluye un generador de datos inventados (`python -m generador_sintetico --salida <carpeta>`, con alumnos ficticios y correos `@example.edu`) y un sitio de demostración con ese seed incorporado.
- **Cómo se cargan hoy:** la base de práctica no trae un seed en SQL. Los snapshots sintéticos del generador se pueden subir con el comando `subir` de la skill (ver [`guia-tutor.md`](guia-tutor.md)), después de dar de alta el catálogo (campus, materia, dictado y comisiones) desde la vista **Administración**. **[a confirmar]**: este recorrido se prueba en la tarea 5.1; hasta entonces puede requerir ajustes.
- **Cómo reconocerlo:** el nombre del proyecto (`tablero-practica`) en la esquina superior izquierda. **Siempre** verificalo antes de pegar SQL o subir datos.

## Límites del plan gratuito

No fijamos números acá porque cambian; consultalos en <https://supabase.com/pricing> y en la documentación de Supabase («Platform → Billing / Usage»). Tres cosas condicionan este sistema:

- **Pausa por inactividad:** un proyecto gratuito sin actividad durante unos 7 días se pausa. El workflow `Keepalive` llama una vez por semana a `ping()` para evitarlo (ver [`operacion.md`](operacion.md)).
- **Tamaño de la base:** el diseño asume un límite de 500 MB y avisa al llegar a 400 MB. Verificá en la documentación que ese tope siga vigente.
- **Correos de Auth:** el servicio integrado tiene un límite bajo de mensajes por hora (ver paso 5).

## Resumen: ¿qué quedó hecho?

| Etapa | Comprobación |
|---|---|
| Proyecto creado | El panel muestra el nombre correcto |
| Migraciones | `rowsecurity = true` en todas las tablas de `public` |
| Auth | Registro apagado, redirecciones solo a la URL publicada |
| Administrador | Ingresás y ves **Administración** |
| GitHub | Variables cargadas y Pages con origen «GitHub Actions» |
| Publicación | Workflow `Pages` en verde y sitio accesible |
| Seguridad | `verificar_acceso_anonimo.mjs` informa todo OK |
