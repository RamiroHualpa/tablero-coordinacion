# Diseño: publicacion-y-operacion

## Contexto

Secciones 11 y 12 de `docs/arquitectura.md`. Cierra el roadmap: hace que el sistema sea público, que sobreviva a las limitaciones del plan gratuito y que lo puedan usar y operar personas que no son quien lo programó. No agrega funcionalidad de producto; agrega workflows, scripts de verificación, una migración mínima y documentación.

## Estructura

```
.github/workflows/  pages.yml · keepalive.yml · backup.yml        (ci.yml es del change 1)
herramientas/       verificar_build.mjs · verificar_workflows.mjs · verificar_acceso_anonimo.mjs · armar_migraciones.py
supabase/migrations/20261213000100_ping.sql
docs/               guia-supabase.md · guia-tutor.md · guia-coordinacion.md · operacion.md · seguridad.md
```

No toca `app/src/`, `skill/` ni las migraciones de otros changes. Se implementa al final porque las guías describen lo que dejan los changes 5 y 8 a 12; los workflows y la guía de Supabase pueden prepararse antes.

## Decisiones técnicas

1. **Pages desde Actions, no desde una rama.** `actions/upload-pages-artifact` + `actions/deploy-pages` con `permissions: contents: read, pages: write, id-token: write`. Se dispara con `workflow_run` del CI en `main` (solo si concluyó en éxito) y con `workflow_dispatch` (con un `ref` opcional para volver a una versión anterior). No usa `pull_request_target` ni corre con secretos desde forks.
2. **Dos builds, un sitio.** `npm run build` con `VITE_BASE=/tablero-coordinacion/` y `npm run build:demo` con `VITE_MODO=demo VITE_BASE=/tablero-coordinacion/demo/`; el segundo se copia en `dist/demo/`. Un archivo `.nojekyll` evita el procesamiento de Jekyll. Con `HashRouter` no hace falta `404.html`.
3. **La clave anon es una variable, no un secreto.** `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` van como variables de repositorio: se inyectan en el bundle y cualquiera puede leerlas en el sitio, por diseño (RLS protege los datos). Tratarlas como secreto da falsa sensación de protección y complica la depuración. Lo que sí es secreto: `SUPABASE_DB_URL` y cualquier clave privada.
4. **Guardia del artefacto.** `verificar_build.mjs` recorre `dist/` y falla si encuentra: la cadena `service_role`; un JWT (tres segmentos base64url) cuyo payload tenga `role` distinto de `anon`; correos fuera de `example.*`; archivos `.env`, `.map` con rutas locales absolutas o `salidas/`. Es la última red contra el error más grave (publicar la clave de servicio).
5. **CSP por `<meta>`.** GitHub Pages no permite cabeceras propias. Se inyecta en `index.html` una política con `default-src 'self'`, `script-src 'self'`, `connect-src 'self' <URL de Supabase>`, `img-src 'self' data:` y `style-src 'self' 'unsafe-inline'` (Mantine usa estilos en línea), más `referrer` en `no-referrer`. `frame-ancestors` no es posible por meta; se documenta el límite. El demo no permite ninguna conexión externa. La política se genera en el build a partir de la variable, no a mano.
6. **Verificación posterior simple.** Un paso final con `curl` comprueba 200 y el título; no hay pruebas end-to-end contra producción. La reversión es relanzar el workflow con un commit anterior.
7. **Migración de `ping()`.** El keepalive necesita una llamada que toque la base y no lea datos. Se agrega `ping()` (`LANGUAGE sql STABLE`, `SELECT now()`) con `GRANT EXECUTE` a `anon` y `authenticated`. Es la única excepción a «anon no recibe nada»; el verificador de acceso anónimo la incluye en su lista de permitidas. Se numera con fecha posterior a las migraciones del change 3 y 4 y 7 (`20261213…`); si colisionara, se renumera.
8. **Keepalive.** `keepalive.yml`: `cron: '17 9 * * 1'` (lunes, fuera de la hora en punto) y `workflow_dispatch`. Hace `curl` a `/rest/v1/rpc/ping` con tres reintentos espaciados y falla con código distinto de cero si no obtiene 200. No imprime URL ni clave. GitHub desactiva los workflows programados tras 60 días sin actividad en el repositorio: se documenta el recordatorio mensual en lugar de depender de una acción de terceros.
9. **Respaldo cifrado con `age`.** El repositorio es público y los artefactos de Actions de un repositorio público se pueden descargar con una cuenta de GitHub, así que un volcado sin cifrar sería una filtración de datos de alumnos. `backup.yml` hace `pg_dump --schema=public --no-owner --no-privileges` con cliente PostgreSQL de la versión del servidor (instalado desde el repositorio oficial de PostgreSQL en el runner, sin tocar la PC), lo cifra con `age -r <clave pública>` y sube `respaldo-AAAA-MM-DD.sql.age` con retención de 28 días. La clave privada la guarda quien administra, nunca GitHub. Se descartó cifrar con una contraseña guardada como secreto: un secreto filtrado desde Actions descifraría todos los respaldos.
10. **Conexión por el pooler de sesión.** Los runners de GitHub tienen IPv4 y la conexión directa de Supabase es IPv6; se usa la cadena del pooler de sesión (puerto 5432 del pooler) como secreto `SUPABASE_DB_URL`. El workflow enmascara el valor con `::add-mask::`.
11. **Alcance del respaldo.** Solo el esquema `public` (catálogo, hechos, gestión, perfiles). `auth.users` no se respalda: en un proyecto nuevo hay que reinvitar a los usuarios y volver a vincular los perfiles por UUID; se documenta con un procedimiento. Un respaldo completo con `auth` queda para cuando se use plan de pago.
12. **Guía de Supabase en pasos con verificación.** Cada paso termina con «qué deberías ver». Dos caminos de migración: archivo consolidado (`armar_migraciones.py`, que concatena `supabase/migrations/*.sql` en orden, con encabezado de versión y hashes, dentro de una transacción y con un guardia que detiene la ejecución si `public.perfil` ya existe) y CLI por `npx` con `--db-url` (sin Docker, no se instala nada). Primer administrador con un `INSERT` en el editor SQL protegido con `WHERE NOT EXISTS (SELECT 1 FROM perfil WHERE rol = 'admin')`, porque el change 3 no crea perfiles automáticamente.
13. **Verificador de acceso anónimo.** `verificar_acceso_anonimo.mjs` (Node, sin dependencias, `fetch`): con la URL y la clave anon, lista las tablas esperadas, intenta `GET` de cada una y espera 401/403 o cero filas, intenta `POST` de registro (`/auth/v1/signup`) y espera rechazo, e invoca las funciones de alcance y espera error de permiso (excepto `ping`). Sale con código 1 ante la primera filtración. Se corre a mano tras publicar y se documenta en la lista de seguridad.
14. **Verificación de workflows.** `verificar_workflows.mjs` analiza los YAML (con `yaml`, ya presente en el monorepo o agregado como dependencia de desarrollo) y falla si falta `permissions`, si hay `pull_request_target`, si una acción de terceros no está fijada por hash de 40 caracteres, o si un paso imprime variables sensibles. Las acciones oficiales de `actions/*` también se fijan por hash (con el tag como comentario) para uniformar la regla.
15. **Guías atadas al código.** Una prueba de documentación (Vitest) extrae de las guías los comandos de la skill (`python -m relevamiento <comando>`) y los nombres de vistas del menú y comprueba que existen en `skill/` y en el registro de vistas; evita que las guías envejezcan en silencio. Cada guía declara la versión del sistema.
16. **Dos proyectos de Supabase.** Producción y práctica (el plan gratuito permite dos). El seed sintético solo va al de práctica; el verificador y la guía obligan a revisar el nombre del proyecto antes de ejecutar nada.
17. **Marco legal solo como pendiente.** La checklist enumera lo que debe decidir la institución (aviso de privacidad, registro de la base, plazo de conservación). No afirma cumplimiento de la ley 25.326.
18. **Nada requiere instalar servicios en la PC.** Los scripts son Node o Python estándar; los workflows corren en GitHub; las pruebas de los scripts usan fixtures sintéticos (incluidos JWT falsos generados en la prueba).

## Entidades

No agrega tablas. Agrega la función `public.ping()`. Usa secretos y variables de GitHub: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (variables), `SUPABASE_DB_URL` (secreto), `BACKUP_AGE_RECIPIENT` (variable, clave pública).

## Riesgos

- **Workflows programados desactivados** por inactividad del repositorio: recordatorio mensual y la falla visible del keepalive cuando se retoma.
- **Clave privada de respaldo perdida**: respaldos irrecuperables; la guía pide guardarla en dos lugares (gestor de contraseñas y copia fuera de línea) y probar la restauración cada trimestre.
- **Correos de Auth limitados** en el plan gratuito con SMTP integrado: se documenta configurar SMTP propio si se invita a muchas personas (el límite exacto hay que verificarlo en la documentación vigente de Supabase al implementar).
- **Cambios en las condiciones del plan gratuito** (pausa, límites, retención): la guía de operación cita dónde mirar y evita fijar números que cambian, salvo los usados por el diseño.
- **CSP demasiado estricta** que rompa Mantine o ECharts: se prueba en el build real con el navegador antes de publicar y se ajusta la política generada.
- **Pooler vs. conexión directa**: error común; el mensaje de falla del respaldo lo explica.

## Supuestos

- Los changes 1 y 3 son los únicos con contenido estable al redactar este diseño; se asume del change 1 un `ci.yml` con nombre de workflow `CI`, un `app/` con scripts `build` y `build:demo` (este último lo agrega el change 8) y la guardia de datos personales reutilizable.
- El nombre del repositorio es `RamiroHualpa/tablero-coordinacion`, de donde sale la base `/tablero-coordinacion/` y la URL `https://ramirohualpa.github.io/tablero-coordinacion/`.
- La variable de base se llama `VITE_BASE` y `app/vite.config.ts` la lee (change 8, tarea 1.1).
- Las migraciones de los changes 3, 4 y 7 usan prefijos de fecha `20261201…`, `20261202…` y `20261203…`; `ping()` (este change) usa `20261213…`, prefijo propio que no choca con ninguno de los anteriores.
- La skill se invoca con `python -m relevamiento <comando>` y su `.env` está en `~/.relevamiento/.env` (change 5).
- El primer administrador se crea con un `INSERT` manual en el editor SQL porque el change 3 no crea perfiles automáticamente.
- GitHub Actions gratuito alcanza para estos tres workflows semanales o por evento; el repositorio es público (minutos ilimitados).
- `age` está disponible en el runner `ubuntu-latest` por `apt`; si no, se instala una versión fijada por hash.
