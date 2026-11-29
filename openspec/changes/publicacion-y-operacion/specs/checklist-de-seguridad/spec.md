# Checklist de seguridad

## ADDED Requirements

### Requirement: Checklist verificable
`docs/seguridad.md` SHALL contener una lista de controles agrupados por tema, cada uno marcado como automático (con el script o paso de CI que lo verifica) o manual (con quién lo revisa y cada cuánto), que cubra RLS y pruebas por rol, `service_role`, registro cerrado, redirecciones, datos reales y secretos, rama principal y permisos de Actions.

#### Scenario: Revisión previa a publicar
- **WHEN** la persona responsable repasa la lista antes de la primera publicación
- **THEN** cada control indica cómo comprobarlo y qué resultado se espera

#### Scenario: Control sin dueño
- **WHEN** se agrega un control a la lista
- **THEN** la prueba de documentación exige que indique si es automático o manual y, si es manual, la periodicidad

### Requirement: Controles automáticos en CI
El CI SHALL ejecutar `herramientas/verificar_workflows.mjs`, que falla si un workflow carece de bloque `permissions`, usa `pull_request_target`, referencia una acción de terceros sin fijarla por hash de commit, o imprime variables sensibles; y SHALL ejecutar la guardia de datos personales del change 1 sobre `docs/` y `herramientas/`.

#### Scenario: Acción sin fijar
- **WHEN** un workflow usa `acciones/de-terceros@v1` en vez de un hash de commit
- **THEN** la verificación falla indicando archivo y línea

#### Scenario: Workflow correcto
- **WHEN** todos los workflows declaran permisos mínimos y fijan sus acciones
- **THEN** la verificación pasa

### Requirement: Configuración del repositorio
La guía SHALL pedir activar en el repositorio la protección de la rama principal (CI obligatorio y sin empujes directos), el escaneo de secretos con protección de empuje, Dependabot para npm, pip y GitHub Actions, y GitHub Pages con origen en Actions.

#### Scenario: Secreto empujado por error
- **WHEN** alguien intenta empujar un archivo con una clave reconocible
- **THEN** la protección de empuje lo bloquea y la guía explica qué hacer (rotar la clave, no solo borrar el archivo)

### Requirement: Rotación y respuesta a incidentes
`docs/seguridad.md` SHALL describir cómo actuar si se expone una clave (anon, `service_role`, contraseña de base, token de Moodle, clave de cifrado de respaldos), si se sospecha acceso indebido a datos y cuando una persona deja la coordinación o la tutoría (desactivar perfil y revisar alcances), con pasos ordenados y a quién avisar.

#### Scenario: Se expuso la contraseña de la base
- **WHEN** ocurre la exposición
- **THEN** la guía indica restablecerla en el panel de Supabase, actualizar el secreto `SUPABASE_DB_URL` y revisar el registro de accesos

#### Scenario: Baja de un tutor
- **WHEN** un tutor deja la materia
- **THEN** la guía indica desactivar su perfil, quitar sus alcances y revisar su último ingreso

### Requirement: Datos personales y marco institucional
La checklist SHALL registrar las decisiones de minimización (sin email ni DNI, solo alcance necesario, caché purgada al salir) y SHALL listar como pendientes de definición institucional el aviso de privacidad para tutores y alumnos, la inscripción de la base ante la autoridad de protección de datos y el plazo de conservación de los datos, sin afirmar cumplimiento legal.

#### Scenario: Lectura por la facultad
- **WHEN** la facultad revisa el documento
- **THEN** encuentra qué datos se tratan, con qué finalidad, quién accede y qué decisiones quedan abiertas

### Requirement: Prueba de humo posterior a publicar
Tras cada publicación real SHALL poder ejecutarse `herramientas/verificar_acceso_anonimo.mjs` contra el proyecto de producción para confirmar que la clave anon no lee ni escribe datos.

#### Scenario: Verificación posterior
- **WHEN** se ejecuta el verificador después de publicar
- **THEN** informa OK por tabla y funciones y el resultado puede adjuntarse a la bitácora de operación
