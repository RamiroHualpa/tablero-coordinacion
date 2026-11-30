# Seguridad: checklist, configuración del repositorio y respuesta a incidentes

Versión del sistema: 0.1.0

Este documento es para quien administra el sistema y para la revisión institucional. El repositorio es **público**: la seguridad se tiene que poder **verificar**, no suponer. Por eso cada control indica cómo se comprueba y qué resultado se espera, y está marcado como **automático** (lo ejecuta la CI o un workflow, y falla a la vista) o **manual** (lo revisa una persona, con una periodicidad).

Principio de diseño: la clave pública (`anon`) es pública y cualquiera puede leerla del sitio. Los datos están protegidos por las reglas de la propia base (RLS por fila), no por esconder esa clave. Lo realmente secreto es la clave `service_role`, la contraseña de la base, la clave privada de los respaldos y las credenciales de Moodle de cada tutor.

## Checklist de controles

Convención: cada control es un ítem que empieza con `- **[automático]**` o `- **[manual]**`. Los automáticos nombran el script, la prueba o el workflow que los ejecuta. Los manuales indican quién los revisa y cada cuánto. Todos dicen qué resultado se espera. Una prueba automática (`herramientas/pruebas_js/documentacion.test.mjs`) lo exige.

### Base de datos y acceso

- **[automático]** Todas las tablas del esquema `public` tienen RLS activada y las vistas usan `security_invoker`. Se comprueba en la CI con `supabase/pruebas/auditoria-de-tablas.test.ts` (corre con `npm test`). Esperado: la prueba pasa; una tabla nueva sin RLS la hace fallar.
- **[automático]** Cada rol ve y escribe solo lo que su alcance permite, y `anon` no tiene ningún privilegio. Se comprueba en la CI con `supabase/pruebas/rls-lectura.test.ts` y `supabase/pruebas/rls-escritura.test.ts`. Esperado: ambas pasan.
- **[automático]** No hay creación automática de perfiles ni autoservicio: una cuenta sin perfil activo no ve nada. Se comprueba en la CI con `supabase/pruebas/registro-cerrado.test.ts`. Esperado: la prueba pasa.
- **[manual]** El registro de usuarios está desactivado en el proyecto de Supabase real y no hay proveedores externos activos (Authentication). Cómo: revisar el panel y correr `herramientas/verificar_acceso_anonimo.mjs`, que intenta registrar un usuario. Esperado: el registro es rechazado. Responsable: administración del sistema. Periodicidad: tras cada cambio de Auth y cada trimestre.
- **[manual]** La lista de **Redirect URLs** de Authentication contiene solo `https://ramirohualpa.github.io/tablero-coordinacion/` (y, si hace falta, `http://localhost:5173/**`). Cómo: revisar el panel. Esperado: ninguna otra entrada. Responsable: administración del sistema. Periodicidad: cada trimestre.
- **[manual]** Tras cada publicación real, la clave pública no lee ni escribe datos. Cómo: correr `herramientas/verificar_acceso_anonimo.mjs` contra el proyecto de producción (ver `guia-supabase.md`, paso 9). Esperado: OK en todas las tablas y funciones; la única función permitida es `ping`. Responsable: administración del sistema. Periodicidad: tras cada publicación y se anota en la bitácora de operación.
- **[manual]** Los perfiles y alcances vigentes corresponden a personas que siguen en el equipo. Cómo: vista **Administración**, página Usuarios. Esperado: nadie activo que ya no participe; los tutores solo con alcance de comisión. Responsable: coordinación de carrera. Periodicidad: cada trimestre y en cada baja.

### Secretos y publicación

- **[automático]** Ningún secreto ni dato personal real se versiona. Se comprueba en la CI con `herramientas/guardia_datos` (job `guardia-datos` de `.github/workflows/ci.yml`), que revisa emails que no sean `example.*`, claves con prefijos conocidos y archivos `.env` o `salidas/`. Esperado: la guardia termina sin hallazgos.
- **[automático]** El sitio construido no contiene `service_role`, ni un JWT con rol distinto de `anon`, ni archivos `.env`, ni correos reales. Se comprueba antes de publicar con `herramientas/verificar_build.mjs` (paso del workflow `.github/workflows/pages.yml`). Esperado: la verificación pasa; si no, no se publica nada.
- **[automático]** Los workflows declaran permisos mínimos, no usan `pull_request_target`, fijan las acciones por hash de 40 caracteres y no imprimen variables sensibles. Se comprueba con `herramientas/verificar_workflows.mjs`. Esperado: la verificación pasa.
- **[manual]** La clave `service_role` no está en GitHub ni en el repositorio. Cómo: revisar **Settings → Secrets and variables → Actions** (secretos y variables) y buscar «service_role» en el código del repositorio. Esperado: solo existen `SUPABASE_DB_URL` como secreto y las variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `PAGES_HABILITADO`, `RESPALDO_HABILITADO` y `BACKUP_AGE_RECIPIENT`. Responsable: administración del sistema. Periodicidad: cada trimestre.
- **[manual]** La contraseña de la base y la clave privada de los respaldos están guardadas en un gestor de contraseñas y la clave privada tiene una copia fuera de línea. Esperado: ambas se pueden recuperar. Responsable: administración del sistema. Periodicidad: cada trimestre, junto con la prueba de restauración.
- **[manual]** Cada tutor guarda su `.env` solo en su carpeta `.relevamiento` y no lo comparte. Esperado: nadie lo tiene en un repositorio, nube compartida o chat. Responsable: coordinación de carrera. Periodicidad: al incorporar a cada tutor y cada cuatrimestre.

### Configuración del repositorio

- **[manual]** La rama `main` está protegida: exige que la CI pase y no admite empujes directos. Cómo: **Settings → Branches** (o **Rules → Rulesets**). Esperado: la regla existe y aplica también a administradores. Responsable: administración del repositorio. Periodicidad: al configurar y cada trimestre.
- **[manual]** El escaneo de secretos con **protección de empuje** está activado. Cómo: **Settings → Code security**. Esperado: «Secret scanning» y «Push protection» activos. Responsable: administración del repositorio. Periodicidad: al configurar y cada trimestre.
- **[manual]** Dependabot está activo para npm, pip y GitHub Actions (alertas y actualizaciones). Cómo: **Settings → Code security**. Esperado: se reciben propuestas y se atienden. Responsable: administración del repositorio. Periodicidad: se revisa cada mes.
- **[manual]** GitHub Pages usa como origen **GitHub Actions** y los permisos por defecto de Actions son de solo lectura. Cómo: **Settings → Pages** y **Settings → Actions → General**. Esperado: ambos ajustes como se indica. Responsable: administración del repositorio. Periodicidad: cada trimestre.
- **[manual]** Los workflows de pull requests de personas externas requieren aprobación antes de ejecutarse. Cómo: **Settings → Actions → General → Fork pull request workflows**. Esperado: aprobación requerida y sin secretos para forks. Responsable: administración del repositorio. Periodicidad: cada trimestre.

### Disponibilidad y recuperación

- **[automático]** La base no se pausa por inactividad. Lo ejecuta el workflow `.github/workflows/keepalive.yml` cada lunes, que falla a la vista si no obtiene respuesta. Esperado: ejecución semanal en verde.
- **[automático]** Se genera un respaldo cifrado cada semana con `.github/workflows/backup.yml`, que aborta si falta la clave pública y nunca sube un volcado sin cifrar. Esperado: ejecución semanal en verde con un artefacto `.sql.age`.
- **[manual]** Los workflows programados no fueron desactivados por GitHub tras 60 días sin actividad. Cómo: pestaña **Actions**. Esperado: `Keepalive` y `Respaldo` con ejecuciones recientes. Responsable: administración del sistema. Periodicidad: cada mes.
- **[manual]** La restauración de un respaldo funciona. Cómo: seguir `operacion.md` sobre el proyecto de práctica. Esperado: los conteos coinciden y los perfiles se revinculan. Responsable: administración del sistema. Periodicidad: cada trimestre.

### Datos personales

- **[automático]** Los documentos y herramientas del repositorio no contienen datos personales reales. Lo ejecuta `herramientas/guardia_datos` sobre `docs/` y `herramientas/` dentro de la CI. Esperado: sin hallazgos.
- **[manual]** El proyecto de práctica solo contiene datos sintéticos y el de producción no contiene datos de prueba. Cómo: revisar el nombre del proyecto y una muestra de las tablas. Esperado: sin alumnos reales en la práctica ni ficticios en producción. Responsable: administración del sistema. Periodicidad: cada mes.

## Configuración del repositorio, paso a paso

Se hace una sola vez (y se revisa según el checklist). Todo en GitHub, con permisos de administración.

1. **Protección de la rama principal.** **Settings → Branches → Add rule** (o **Rules → Rulesets → New branch ruleset**) para `main`: marcá «Require a pull request before merging» (o, si trabaja una sola persona, al menos «Require status checks to pass» con la CI) y «Do not allow bypassing». Esperado: un empuje directo a `main` es rechazado.
2. **Escaneo de secretos.** **Settings → Code security** (o «Advanced Security»): activá «Secret scanning» y «Push protection». Esperado: un intento de empujar una clave reconocible es bloqueado.
3. **Dependabot.** En la misma pantalla activá «Dependabot alerts» y «Dependabot security updates». Las actualizaciones periódicas de versiones se configuran con un archivo `.github/dependabot.yml` para los ecosistemas npm, pip y github-actions, que se agrega por pull request.
4. **GitHub Pages.** **Settings → Pages → Source: GitHub Actions** (ver `guia-supabase.md`, paso 7).
5. **Permisos de Actions.** **Settings → Actions → General → Workflow permissions**: «Read repository contents and packages permissions». Cada workflow pide solo lo que necesita.

**Si el escaneo bloquea un empuje:** no lo fuerces ni lo «esquives». Quitá el secreto del archivo y, **si la clave ya existía en algún lado, rotala igual** (ver abajo): borrar el archivo no alcanza porque queda en el historial y en copias.

## Rotación de claves y respuesta a incidentes

**Reglas generales:** actuá rápido, rotá antes de investigar, anotá qué pasó y cuándo en la bitácora de operación y avisá a las personas indicadas. Una clave expuesta se considera comprometida aunque no haya señales de uso.

### Se expuso la clave `service_role`

Es el caso más grave: salta todas las protecciones.

1. **Rotala en el acto:** en Supabase, **Project Settings → API** (o «JWT Keys»), regenerá las claves de API / el secreto JWT **[a confirmar]**. Esto también invalida las claves `anon` y los inicios de sesión actuales.
2. Actualizá la variable `VITE_SUPABASE_ANON_KEY` con la nueva clave `anon` y relanzá el workflow `Pages`.
3. Revisá los registros de acceso (Supabase → **Logs**) del periodo de exposición y mirá si hay lecturas o escrituras inesperadas.
4. Pedí a los tutores que vuelvan a ejecutar `python -m relevamiento configurar` con la nueva clave pública.
5. Avisá a la coordinación de carrera y al responsable institucional de datos (ver «Pendientes institucionales»).

### Se expuso la clave `anon`

No es un secreto, así que no hace falta rotarla por haberse visto. Lo que sí hay que hacer: correr `herramientas/verificar_acceso_anonimo.mjs` y confirmar que la base no filtra nada con ella. Solo se rota si el verificador marca algún ERROR.

### Se expuso la contraseña de la base (o `SUPABASE_DB_URL`)

1. En Supabase, **Project Settings → Database → Reset database password**. Guardá la nueva en el gestor.
2. Actualizá el secreto `SUPABASE_DB_URL` en GitHub (**Settings → Secrets and variables → Actions**) con la nueva cadena del pooler de sesión.
3. Lanzá `Respaldo` a mano para comprobar la conexión.
4. Revisá los registros de acceso a la base.

### Se expuso un token o la contraseña de Moodle de un tutor

1. El tutor cambia su contraseña de Moodle y, en su perfil del campus, reinicia sus claves de seguridad (tokens) **[a confirmar, depende del campus]**.
2. Si el archivo `.env` estuvo en un lugar compartido, repite `python -m relevamiento configurar`.
3. Se avisa a quien administra el campus.

### Se expuso la clave privada de los respaldos

1. Generá un par nuevo con `age-keygen` (ver `operacion.md`), actualizá `BACKUP_AGE_RECIPIENT` y lanzá `Respaldo`.
2. Los respaldos anteriores quedan cifrados con una clave comprometida: **borralos** de GitHub Actions (Artifacts) y de donde los hayas guardado.
3. Trataló como una posible exposición de datos de alumnos y avisá como en el caso siguiente.

### Se sospecha un acceso indebido a datos

1. Desactivá los perfiles involucrados (vista **Administración**, página Usuarios) y, si hace falta, bloqueá o eliminá la cuenta en Authentication → Users.
2. Cambiá las credenciales que puedan estar afectadas (contraseñas, claves) según los casos anteriores.
3. Revisá en Supabase **Logs** y en Authentication el último ingreso de cada cuenta.
4. Anotá hechos y fechas (qué se vio, cuándo, quién lo informó) sin copiar datos personales.
5. **A quién avisar, en este orden:** administración del sistema, coordinación de carrera y el responsable institucional de datos (a definir, ver abajo). Las obligaciones de aviso a las personas afectadas o a la autoridad las determina la institución.

### Baja de un tutor o de alguien de coordinación

1. Desactivá su perfil en la vista **Administración** y quitá sus alcances.
2. Revisá su último ingreso en Authentication → Users.
3. Pedile que borre la carpeta `.relevamiento` de su PC.
4. Si tenía acceso a secretos del repositorio o a la clave privada de respaldos, rotalos.

## Decisiones de minimización de datos

| Decisión | Detalle |
|---|---|
| Sin correo ni DNI | La skill no lee ni sube email, DNI ni teléfono de alumnos; el contacto se hace por el campus |
| Solo lo necesario | Se guardan identificador de Moodle, apellido y nombres, accesos y resultados por actividad; no mensajes ni contenido de entregas |
| Alcance mínimo | Cada perfil ve solo su comisión, materia o carrera; la regla la impone la base (RLS) |
| Sin rankings | No hay puntajes ni listas ordenadas de personas, ni de alumnos ni de docentes |
| Sin datos en el navegador | La caché local se purga al cerrar sesión; nada de alumnos va a la URL ni al almacenamiento permanente |
| Sin datos en el repositorio | Fixtures y seed son sintéticos, con correos `@example.edu` |
| Respaldos cifrados | Los volcados se cifran antes de subirse; la clave privada no está en GitHub |

Finalidad: calcular entregas, correcciones y alertas de deserción por comisión para decisiones de coordinación. Quién accede: según el rol y el alcance asignado por la administración.

## Pendientes institucionales

Estos puntos **no los resuelve el sistema ni este repositorio**: los tiene que definir la institución. Nada de lo que sigue afirma que el tratamiento cumpla con la ley 25.326 de protección de los datos personales ni con otra norma; esa evaluación corresponde al área legal de la facultad.

- [ ] **Aviso de privacidad** para tutores y alumnos: qué datos se tratan, para qué, quién accede y cómo ejercer sus derechos.
- [ ] **Inscripción de la base de datos** ante la autoridad de protección de datos personales, si corresponde según el análisis legal de la institución.
- [ ] **Plazo de conservación** de los datos (cuánto tiempo se guardan los snapshots y el historial) y procedimiento de eliminación.
- [ ] **Responsable institucional de la base** y canal para avisarle de incidentes.
- [ ] **Ubicación de los datos:** el proveedor aloja la base en la región elegida al crear el proyecto; la institución debe evaluar si esa ubicación es aceptable para este tipo de datos.
- [ ] **Autorización de uso del campus:** confirmar que el uso de los tokens de Moodle para esta finalidad está permitido por quienes administran cada campus.
- [ ] **Base de las decisiones de coordinación:** acordar que los indicadores son insumos para decidir y no evaluaciones de personas.
