# Tareas: publicacion-y-operacion

## 1. Verificadores

- [ ] 1.1 Implementar `herramientas/verificar_build.mjs`: recorre `dist/` y falla ante `service_role`, JWT con rol distinto de `anon`, correos fuera de `example.*`, `.env`, mapas con rutas absolutas o `salidas/`.
- [ ] 1.2 Implementar `herramientas/verificar_workflows.mjs`: exige `permissions`, prohíbe `pull_request_target`, exige acciones fijadas por hash de 40 caracteres y detecta impresión de variables sensibles.
- [ ] 1.3 Implementar `herramientas/verificar_acceso_anonimo.mjs`: lectura de cada tabla, registro de usuario y funciones con la clave anon; excepción para `ping`; código de salida distinto de cero ante la primera filtración.
- [ ] 1.4 Implementar `herramientas/armar_migraciones.py`: concatena `supabase/migrations/*.sql` en orden dentro de una transacción, con encabezado de versión y hash de cada archivo y guardia que se detiene si `public.perfil` ya existe.
- [ ] 1.5 Pruebas con fixtures sintéticos: JWT falsos generados en la prueba (anon y service_role), workflows de ejemplo correctos e incorrectos, servidor HTTP simulado que devuelve filas o rechazos, armado de migraciones con orden, hashes y guardia.

## 2. Base y mantenimiento

- [ ] 2.1 Agregar `supabase/migrations/20261213000100_ping.sql` con `ping()` y sus permisos; probarla con PGlite junto con la matriz de permisos del change 3 (`anon` solo ejecuta `ping`).
- [ ] 2.2 Escribir `.github/workflows/keepalive.yml` (cron semanal, reintentos, sin imprimir secretos, falla visible).
- [ ] 2.3 Escribir `.github/workflows/backup.yml` (cliente PostgreSQL de la versión del servidor, `pg_dump` del esquema `public`, cifrado con `age`, subida con retención de 28 días, aborto si falta la clave pública).
- [ ] 2.4 Pasar `verificar_workflows.mjs` sobre los tres workflows y documentar cómo disparar cada uno a mano.

## 3. Publicación

- [ ] 3.1 Escribir `.github/workflows/pages.yml`: `workflow_run` del CI y `workflow_dispatch` con `ref`, build real y build demo, `.nojekyll`, guardia del artefacto, despliegue y comprobación posterior.
- [ ] 3.2 Implementar la generación de la política de contenido (`<meta>` de CSP y `referrer`) en el build a partir de la URL de Supabase, con una variante para el demo, y probarla con una prueba que lee el `index.html` construido.
- [ ] 3.3 Comprobar con el build real y el build demo en el navegador local que Mantine y ECharts funcionan con la política y que el demo no hace pedidos de red externos.
- [ ] 3.4 Documentar la reversión (relanzar con un commit anterior) y los tres errores comunes de la primera publicación.

## 4. Guías

- [ ] 4.1 Escribir `docs/guia-supabase.md`: cuenta y proyecto, claves (qué copiar y qué no), migraciones por los dos caminos, configuración de Auth, primer administrador con el `INSERT` protegido, variables y secretos en GitHub, Pages, proyecto de práctica, verificador de acceso anónimo; con «qué deberías ver» en cada paso.
- [ ] 4.2 Escribir `docs/guia-tutor.md`: instalación, `.env` en `~/.relevamiento/`, comandos, errores frecuentes (incluida «comisión no catalogada»), qué se sube y qué no, qué hacer sin conexión.
- [ ] 4.3 Escribir `docs/guia-coordinacion.md`: lectura del Panorama y filtros cruzados, decisiones guiadas (fecha del parcial, cuántos TP, cambio de condición, alerta al 15 %), bitácora, Explorador y exportación, Administración, glosario y límites de interpretación.
- [ ] 4.4 Escribir `docs/operacion.md`: keepalive, respaldo y restauración (incluida la limitación de `auth`), vigilancia de tamaño, reactivación de un proyecto pausado, workflows desactivados, actualización de dependencias, baja de personas.
- [ ] 4.5 Escribir `docs/seguridad.md`: checklist con controles automáticos y manuales, configuración del repositorio, rotación de claves, respuesta a incidentes, pendientes institucionales.
- [ ] 4.6 Implementar la prueba de documentación que verifica comandos y nombres de vistas citados y que cada control de la checklist declara si es automático o manual.

## 5. Cierre

- [ ] 5.1 Recorrer la guía de Supabase de punta a punta en un proyecto de práctica con seed sintético y registrar los desvíos en las guías.
- [ ] 5.2 Ejecutar el verificador de acceso anónimo contra el proyecto de práctica y contra el de producción antes del primer uso real.
- [ ] 5.3 Probar la restauración de un respaldo en el proyecto de práctica y registrar el resultado en `docs/operacion.md`.
- [ ] 5.4 Revisión final: sin secretos ni datos reales en el repositorio, `service_role` ausente del código y del sitio, todas las verificaciones verdes.
