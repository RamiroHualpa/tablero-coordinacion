# Change 13: publicacion-y-operacion

## Por qué

Un tablero que solo anda en la PC de quien lo programó no sirve a la coordinación. Para que lo use gente que no programa hace falta: una dirección pública estable, una base de datos que no se duerma a los 7 días del plan gratuito ni se pierda, instrucciones que una persona sin experiencia pueda seguir para crear su propio proyecto de Supabase, y guías cortas para las dos audiencias reales (tutores que corren la skill, coordinación que lee el tablero). Además el repositorio es público, así que la seguridad se tiene que poder verificar con una lista y con controles automáticos, no por confianza.

## Qué cambia

- **Publicación en GitHub Pages**: workflow `pages.yml` que construye el tablero real con la base `/tablero-coordinacion/` y el demo en `/demo/`, con las variables de build de Supabase, y verifica el resultado.
- **Guía paso a paso de Supabase**: crear cuenta y proyecto (a cargo de la persona), correr las migraciones, configurar Auth (sin registro, redirecciones permitidas), crear el primer administrador, cargar las variables en GitHub y comprobar que todo funciona; incluye un verificador de acceso anónimo.
- **Mantenimiento programado**: `keepalive.yml` semanal que evita la pausa del proyecto gratuito y `backup.yml` semanal que hace un respaldo cifrado de la base, con la guía de restauración.
- **Guías para personas**: `docs/guia-tutor.md` (instalar y correr la skill), `docs/guia-coordinacion.md` (usar el tablero para decidir) y `docs/operacion.md` (qué vigilar y cómo recuperar).
- **Checklist de seguridad**: `docs/seguridad.md` con controles automáticos y manuales (RLS, sin datos reales, sin `service_role`, registro cerrado, protección de la rama, secretos) y los scripts que los verifican en CI.

## Impacto

- **Depende de**: todos los anteriores. En particular change 1 (CI y estructura), change 3 (migraciones, RLS), change 5 (comandos de la skill) y changes 8 a 12 (qué documentar), y change 8 (variables `VITE_*` y build demo).
- **Archivos que crea o edita**: `.github/workflows/pages.yml`, `keepalive.yml`, `backup.yml`; `docs/guia-supabase.md`, `guia-tutor.md`, `guia-coordinacion.md`, `operacion.md`, `seguridad.md`; `herramientas/` (verificación de build, de workflows y de acceso anónimo; armado del SQL consolidado); y una única migración propia `supabase/migrations/20261213000100_ping.sql` con `ping()` para el keepalive. No toca `app/src/`, `skill/` ni las migraciones de otros changes.
- **Lo usan**: toda persona que opere o use el sistema.
- **Costos**: ninguno (planes gratuitos de GitHub y Supabase). Límites relevantes: 500 MB de base, pausa a los 7 días sin actividad, correos de Auth limitados sin SMTP propio.

## Fuera de alcance

- Crear la cuenta o el proyecto de Supabase, o cargar secretos en GitHub: lo hace la persona (la guía lo acompaña, el repo no puede hacerlo).
- Dominio propio, CDN, WAF o cualquier servicio pago.
- Programación de relevamientos (la frecuencia sugerida se documenta; la automatización del lado Moodle es del change 5).
- Monitoreo avanzado, métricas y alertas de infraestructura más allá de los correos de fallo de GitHub Actions.
- Respaldo del esquema `auth` o migración de usuarios entre proyectos (se documenta la limitación).
- Envío de alertas por correo (v1.1).
- Marco legal institucional: la checklist señala los puntos a definir con la facultad (aviso de privacidad, registro de la base), no los resuelve.
