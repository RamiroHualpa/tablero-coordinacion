# Operación: qué vigilar y cómo recuperarse

Versión del sistema: 0.1.0

Esta guía es para quien administra el sistema. Cubre lo que corre solo (mantenimiento y respaldo), lo que hay que mirar cada tanto y cómo recuperarse de los problemas más comunes. La puesta en marcha inicial está en [`guia-supabase.md`](guia-supabase.md) y la seguridad en [`seguridad.md`](seguridad.md).

> **Estado de esta guía.** Los procedimientos de respaldo y restauración **todavía no se probaron contra un proyecto real** (tareas 5.1 y 5.3 del change `publicacion-y-operacion`). Hasta registrar esa prueba en la sección «Registro de pruebas de restauración» al final de esta guía, tratá la restauración como no verificada y no dependas de ella.

## Calendario de mantenimiento

| Cuándo | Qué | Dónde se hace |
|---|---|---|
| Cada lunes (automático) | `Keepalive`: toca la base para que no se pause | Workflow `Keepalive` |
| Cada semana (automático) | `Respaldo`: copia cifrada de la base | Workflow `Respaldo` |
| Cada mes | Mirar la pestaña **Actions** del repositorio: que `Keepalive` y `Respaldo` hayan corrido en verde y que no estén desactivados | GitHub → Actions |
| Cada mes | Revisar el tamaño de la base (consulta más abajo) | Supabase → SQL Editor |
| Cada mes | Atender las propuestas de Dependabot (dependencias) | GitHub → Pull requests |
| Cada trimestre | **Probar una restauración** en el proyecto de práctica | Esta guía |
| Cada trimestre | Revisar la lista de usuarios y alcances (bajas pendientes) | Tablero → vista **Administración** |
| Tras cada publicación real | Correr el verificador de acceso anónimo y anotar el resultado | `guia-supabase.md`, paso 9 |

## Cómo disparar un workflow a mano

1. En GitHub, pestaña **Actions**.
2. En la columna izquierda elegí el workflow: **Pages**, **Keepalive** o **Respaldo**.
3. Pulsá **Run workflow**, elegí la rama (casi siempre `main`) y confirmá. El workflow `Pages` además pide un `ref` (rama, etiqueta o commit): sirve para volver a una versión anterior.

**Qué deberías ver:** una ejecución nueva en la lista, que pasa de amarillo (en curso) a verde (correcta) o rojo (falló).

## Keepalive: que la base no se pause

Un proyecto gratuito de Supabase sin actividad durante unos 7 días **se pausa**, y el tablero deja de funcionar. El workflow `Keepalive` (`keepalive.yml`) corre los lunes y llama a la función pública `ping()` (que devuelve la hora del servidor y no lee datos), lo que cuenta como actividad. Reintenta tres veces y, si no obtiene respuesta, **falla a la vista** y GitHub te avisa por correo.

**Cómo comprobar que funciona:** lanzalo a mano (arriba). **Qué deberías ver:** ejecución en verde y, en el registro, un 200 sin mostrar la URL ni la clave.

### Si `Keepalive` falla

- Si dice que faltan variables: cargá `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (ver `guia-supabase.md`, paso 7).
- Si el proyecto está pausado: ver la sección siguiente.
- Si el proyecto está activo pero la llamada da error: abrí en Supabase **SQL Editor** y ejecutá `select public.ping();`. Si da error de que la función no existe, falta aplicar la migración `20261213000100_ping.sql`.

### Workflows programados que GitHub desactiva

GitHub **desactiva los workflows programados de un repositorio sin actividad durante 60 días** (sin commits ni cambios). Cuando pasa, `Keepalive` y `Respaldo` dejan de correr sin avisar, y a los 7 días la base se pausa.

- **Cómo detectarlo:** en **Actions**, a la izquierda, el workflow aparece con la marca «disabled» o simplemente su última ejecución es de hace semanas.
- **Cómo reactivarlo:** entrá al workflow y pulsá **Enable workflow**; después lanzalo a mano para comprobar que corre.
- **Cómo evitarlo:** el recordatorio mensual del calendario. Una forma simple de generar actividad es hacer un commit de mantenimiento (por ejemplo, actualizar una línea de fecha en esta guía) al menos cada 45 días.

## Proyecto de Supabase pausado: reactivarlo

Síntoma: el sitio abre pero no deja ingresar o no muestra datos, y `Keepalive` falla.

1. Entrá a <https://supabase.com/dashboard> y abrí el proyecto.
2. Debería mostrar un aviso de que está pausado y un botón **Restore project** (o similar).
3. Pulsalo y esperá unos minutos.
4. Lanzá `Keepalive` a mano y corré el verificador de acceso anónimo.

**Qué deberías ver:** el proyecto «Active», `Keepalive` en verde y el tablero funcionando con los mismos datos. Supabase solo permite reactivar un proyecto pausado durante un plazo limitado: consultá la documentación vigente. Pasado ese plazo hay que restaurar desde un respaldo en un proyecto nuevo (ver más abajo).

## Respaldo semanal cifrado

El workflow `Respaldo` (`backup.yml`) hace cada semana un volcado del esquema `public` (catálogo, hechos, gestión y perfiles) con `pg_dump`, lo **cifra con `age`** y lo sube como artefacto `respaldo-AAAA-MM-DD.sql.age`, que se conserva 28 días.

**Por qué cifrado:** el repositorio es público y los artefactos de Actions de un repositorio público se pueden descargar con una cuenta de GitHub. Sin cifrar, un respaldo sería una filtración de datos de alumnos. Cifrado con una clave pública, quien lo descargue no puede leerlo: la clave privada nunca está en GitHub.

### Preparar el respaldo (una sola vez)

1. En tu PC instalá la herramienta `age` (<https://github.com/FiloSottile/age>: bajá el ejecutable de la última versión para Windows y descomprimilo en una carpeta).
2. Generá el par de claves:

   ```
   age-keygen -o clave-privada-respaldos.txt
   ```

   El comando muestra en pantalla una línea «Public key: age1…». **La clave pública** va a GitHub; **la privada** (el archivo) no sale de tu control.
3. **Guardá la clave privada en dos lugares**: el gestor de contraseñas (como nota segura) y una copia fuera de línea (por ejemplo, un pendrive guardado en un lugar seguro). Si la perdés, **todos los respaldos son irrecuperables**.
4. En GitHub cargá la variable `BACKUP_AGE_RECIPIENT` con la clave pública (empieza con `age1`), el secreto `SUPABASE_DB_URL` con la cadena del **pooler de sesión** (con la contraseña ya incluida) y la variable `RESPALDO_HABILITADO` con el valor `true`. Ver `guia-supabase.md`, paso 7.

**Por qué el pooler de sesión:** los servidores de GitHub tienen IPv4 y la conexión directa de Supabase usa IPv6, por lo que falla con un mensaje de red. Usá siempre la cadena que dice «Session pooler».

**Qué deberías ver al lanzarlo a mano:** `Respaldo` en verde, y en la ejecución, un artefacto `respaldo-AAAA-MM-DD.sql.age` con su tamaño y un hash en el registro (sin datos).

Si falta `BACKUP_AGE_RECIPIENT`, el workflow aborta antes de ejecutar `pg_dump`; **nunca** sube un volcado sin cifrar.

### Qué NO incluye el respaldo

El respaldo cubre el esquema `public`. **No incluye `auth.users`** (las cuentas de acceso: correos y contraseñas), porque pertenece a otro esquema. Consecuencias:

- En un proyecto nuevo hay que **volver a invitar** a cada persona.
- Los perfiles del respaldo apuntan a los identificadores (UUID) **viejos**; hay que vincularlos con los nuevos (procedimiento más abajo).

### Restaurar un respaldo (proyecto vacío)

Se hace en un proyecto **nuevo y sin migraciones** (para la prueba trimestral, el proyecto de práctica; para una emergencia, un proyecto nuevo de producción).

**Antes de empezar:** verificá el nombre del proyecto destino y que no tenga datos que quieras conservar.

1. **Descargá el respaldo.** GitHub → Actions → `Respaldo` → la ejecución que querés → sección **Artifacts** → descargá el ZIP y descomprimilo: adentro está `respaldo-AAAA-MM-DD.sql.age`.
2. **Descifralo** con tu clave privada:

   ```
   age -d -i clave-privada-respaldos.txt -o respaldo.sql respaldo-AAAA-MM-DD.sql.age
   ```

   **Qué deberías ver:** se crea `respaldo.sql` y, si lo abrís con un editor de texto, ves sentencias SQL legibles. Contiene datos reales: guardalo en una carpeta privada y borralo al terminar.
3. **Restauralo** con `psql` (herramienta cliente de PostgreSQL) contra el proyecto destino, usando la cadena del **pooler de sesión**:

   ```
   psql "<cadena del pooler de sesión del proyecto destino>" -f respaldo.sql
   ```

   Es normal ver algunos errores sobre claves foráneas hacia `auth.users` (las cuentas viejas no existen en el proyecto nuevo): se resuelven con el procedimiento de revinculación.
4. **Verificá los conteos.** En el SQL Editor del proyecto destino y del origen (si todavía existe), ejecutá:

   ```sql
   select 'alumno' as tabla, count(*) from public.alumno
   union all select 'inscripcion', count(*) from public.inscripcion
   union all select 'resultado', count(*) from public.resultado
   union all select 'snapshot', count(*) from public.snapshot;
   ```

   **Qué deberías ver:** los mismos números en origen y destino.
5. **Verificá los permisos.** Corré el verificador de acceso anónimo (`guia-supabase.md`, paso 9) y probá ingresar al tablero. Si el tablero responde «permission denied» o no muestra datos, los permisos de las tablas no se restauraron junto con los datos: anotalo en el registro de pruebas y avisá a quien mantiene el repositorio (hay que reaplicar la parte de permisos de las migraciones).
6. **Revinculá los perfiles** (siguiente sección).
7. Borrá `respaldo.sql` y la copia descargada.

### Revincular perfiles después de restaurar

Los perfiles restaurados todavía apuntan a los UUID de las cuentas viejas. Para cada persona:

1. **Reinvitala** en el proyecto nuevo (Authentication → Users → Invite user) y esperá a que acepte.
2. **Armá la tabla de equivalencias.** Ejecutá estas dos consultas en el SQL Editor y comparalas por nombre y correo:

   ```sql
   select user_id as uuid_viejo, nombre, rol from public.perfil order by nombre;
   select id as uuid_nuevo, email from auth.users order by email;
   ```
3. **Ejecutá la revinculación**, completando una fila por persona con el UUID viejo y el nuevo (los valores de ejemplo son inventados). Se hace en una sola transacción:

   ```sql
   begin;
   create temp table equivalencia (viejo uuid primary key, nuevo uuid not null unique);
   insert into equivalencia (viejo, nuevo) values
     ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1'),
     ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2');

   insert into public.perfil (user_id, nombre, rol, activo, creado_en)
     select e.nuevo, p.nombre, p.rol, p.activo, p.creado_en
     from public.perfil p join equivalencia e on e.viejo = p.user_id;
   update public.alcance        set user_id        = e.nuevo from equivalencia e where alcance.user_id = e.viejo;
   update public.alerta         set responsable_id = e.nuevo from equivalencia e where alerta.responsable_id = e.viejo;
   update public.bitacora       set autor_id       = e.nuevo from equivalencia e where bitacora.autor_id = e.viejo;
   update public.vista_guardada set usuario_id     = e.nuevo from equivalencia e where vista_guardada.usuario_id = e.viejo;
   update public.snapshot       set subido_por     = e.nuevo from equivalencia e where snapshot.subido_por = e.viejo;
   delete from public.perfil where user_id in (select viejo from equivalencia);
   commit;
   ```

   Si algo falla, la transacción no queda aplicada; corregí y repetí desde `begin;`.
4. Pedile a cada persona que ingrese al tablero.

**Qué deberías ver:** cada persona ingresa y ve exactamente lo que veía antes (su rol y sus alcances), y las entradas de la bitácora siguen mostrando a sus autores.

> Este procedimiento fue razonado a partir de las migraciones (qué tablas apuntan a perfiles) pero no probado. Registrá el resultado de la primera prueba.

### Si se pierde la clave privada

Los respaldos anteriores **no se pueden recuperar**. Generá un par nuevo (paso «Preparar el respaldo»), actualizá la variable `BACKUP_AGE_RECIPIENT`, lanzá `Respaldo` a mano y guardá la clave nueva en dos lugares. Los respaldos viejos se pueden borrar.

### Prueba trimestral de restauración

Cada trimestre: elegí un respaldo reciente, restauralo en `tablero-practica` (que tendrá datos reales del respaldo mientras dure la prueba: tratalo con el mismo cuidado y **borralos al terminar**, por ejemplo recreando el proyecto) y completá el registro de abajo.

## Vigilar el tamaño de la base

El plan gratuito tiene un límite de tamaño (el diseño asume 500 MB; verificá el valor vigente en <https://supabase.com/pricing>). Mirá el uso una vez por mes y **actuá al llegar a 400 MB**.

```sql
-- Tamaño total de la base
select pg_size_pretty(pg_database_size(current_database())) as tamano_total;

-- Tablas más grandes del esquema public
select relname as tabla,
       pg_size_pretty(pg_total_relation_size(c.oid)) as tamano
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by pg_total_relation_size(c.oid) desc
limit 10;
```

**Qué deberías ver:** el tamaño total y las tablas más pesadas (normalmente `resultado_historial`, `estado_alumno` y `resultado`).

**Si pasa de 400 MB:**

1. Hacé un respaldo a mano antes de tocar nada.
2. La opción habitual es **depurar** `estado_alumno` y `resultado_historial` de periodos viejos. **Impacto:** se pierde la serie histórica de esos periodos, así que desaparecen las tendencias y las vistas que comparan semanas anteriores para ese periodo. Los resultados vigentes y los indicadores se conservan.
3. Pedí a quien mantiene el repositorio el procedimiento de depuración vigente antes de borrar nada; no ejecutes borrados por tu cuenta.
4. La otra opción es pasar a un plan de pago.

## Actualizar dependencias

El repositorio usa Dependabot (si está activado, ver `seguridad.md`) para proponer actualizaciones de las dependencias de npm, pip y GitHub Actions.

1. Cada propuesta llega como un *pull request*. Abrilo y mirá que la **CI esté en verde** (las pruebas corren solas).
2. Si está en verde y es una actualización menor o de parche, podés fusionarla (**Merge pull request**). Si es de versión mayor, pedí revisión a quien mantiene el código.
3. Al fusionar en `main` y terminar la CI en verde, el sitio se republica solo.

**Qué deberías ver:** el pull request cerrado como «Merged» y, minutos después, el workflow `Pages` en verde.

Una actualización con la CI en rojo **no se fusiona**.

## Baja de personas

Cuando alguien deja la coordinación o la tutoría:

1. Vista **Administración** → página Usuarios → **Editar** → desactivá el perfil. Desde su próxima consulta, la persona deja de ver datos y su sesión se cierra.
2. En **Alcances**, quitá los que tenía (cada baja queda en la bitácora).
3. Opcional: en Supabase, **Authentication → Users**, eliminá la cuenta de acceso. Antes anotá la fecha del último ingreso (columna «Last sign in»).
4. Pedile que **borre la carpeta `.relevamiento`** de su PC (contiene sus credenciales de Moodle y datos relevados).
5. Si manejaba secretos del repositorio o la clave privada de respaldo, rotalos (ver `seguridad.md`).

Nadie puede desactivarse a sí mismo ni dejar el sistema sin un administrador activo.

## Errores comunes de la primera publicación

### 1. «Falta la variable…» o el workflow aborta antes de construir

**Síntoma:** `Pages` en rojo con un mensaje que nombra `VITE_SUPABASE_URL` o `VITE_SUPABASE_ANON_KEY`; o aborta con un mensaje sobre `service_role` o una clave que no es `anon`.

**Causa y solución:** falta cargar una variable, tiene un espacio de más, o pegaste la clave equivocada. La revisión del sitio construido es una red de seguridad: detecta una clave `service_role` y **no publica**. Entonces: (1) en **Settings → Secrets and variables → Actions → Variables** corregí el valor con la clave `anon`; (2) si llegaste a pegar la `service_role` en algún lugar, tratala como expuesta y seguí `seguridad.md`; (3) lanzá `Pages` a mano otra vez.

### 2. El workflow termina «verde» pero no hay sitio, o falla en el paso de publicación

**Síntoma:** no existe `https://ramirohualpa.github.io/tablero-coordinacion/` o el workflow termina sin publicar; puede aparecer un error de que el sitio de Pages no existe o no está configurado.

**Causa y solución:** Pages no está habilitado con origen «GitHub Actions», o la variable `PAGES_HABILITADO` no vale exactamente `true`. Corregí en **Settings → Pages → Build and deployment → Source: GitHub Actions** y en **Variables** (`PAGES_HABILITADO` = `true`), y lanzá `Pages` a mano.

### 3. El sitio abre pero no deja ingresar, o queda en blanco

**Síntoma:** pantalla en blanco, o error al ingresar, o el enlace de la invitación te lleva a una página de error.

**Causa y solución:** (a) las variables `VITE_*` se incorporan **al construir**: si las cambiaste después de publicar, hay que relanzar `Pages` para que el sitio las use; (b) la URL de Supabase está pegada con una barra de más o con un texto extra; (c) la dirección del sitio no está en la lista de **Redirect URLs** de Authentication (ver `guia-supabase.md`, paso 5); (d) el navegador bloquea la conexión por la política de seguridad si la URL de Supabase construida no coincide con la del proyecto (aparece en la consola del navegador, F12). Corregí la causa y relanzá `Pages`.

## Volver a una versión anterior del sitio

Si una publicación salió mal (se ve roto, o muestra algo que no debía):

1. En GitHub, **Code → Commits**: buscá el último commit que sabés que funcionaba y copiá su identificador completo (40 caracteres; el botón de copiar está a la derecha de cada commit).
2. **Actions → Pages → Run workflow**: en el campo `ref` pegá ese identificador y confirmá.
3. Esperá a que termine y abrí el sitio.

**Qué deberías ver:** el workflow en verde y el sitio con la versión anterior.

**Ojo:** esto vuelve el sitio atrás, **no** el código de `main`. En cuanto `main` reciba otro cambio y su CI termine en verde, se publicará de nuevo la versión nueva. Para que el retroceso sea permanente, **revertí el cambio en `main`** (en GitHub, abrí el pull request que lo introdujo y usá **Revert**). Para volver a lo último, lanzá `Pages` con `ref` = `main`.

## Bitácora de operación

Anotá acá (o en la herramienta que use el equipo) lo que corresponda. Sirve de evidencia para auditorías y para detectar tendencias.

| Fecha | Qué | Resultado | Quién |
|---|---|---|---|
| — | Verificador de acceso anónimo tras la primera publicación | pendiente | — |

## Registro de pruebas de restauración

| Fecha | Respaldo usado | Proyecto destino | Conteos coinciden | Perfiles revinculados | Observaciones |
|---|---|---|---|---|---|
| — | pendiente (tarea 5.3) | `tablero-practica` | — | — | — |
