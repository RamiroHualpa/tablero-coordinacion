# Despliegue en Pages

## ADDED Requirements

### Requirement: Publicación automática del tablero
El workflow `pages.yml` SHALL construir el tablero y publicarlo en GitHub Pages cuando el workflow de CI de la rama principal termine con éxito o cuando se lo lance a mano, con permisos mínimos (`contents: read`, `pages: write`, `id-token: write`) y sin ejecutar código de ramas de terceros.

#### Scenario: Cambio aprobado en la rama principal
- **WHEN** el CI de `main` termina en verde
- **THEN** `pages.yml` construye, verifica y publica la versión correspondiente a ese mismo commit

#### Scenario: CI en rojo
- **WHEN** el CI de `main` falla
- **THEN** no se publica nada y la versión anterior sigue en línea

#### Scenario: Pull request de un fork
- **WHEN** se abre un pull request desde un fork
- **THEN** ningún workflow de publicación se ejecuta con secretos ni con permisos de escritura

### Requirement: Base path y enrutado
El build real SHALL usar la base `/tablero-coordinacion/` y el build de demostración la base `/tablero-coordinacion/demo/`, ambos con `HashRouter`, de modo que ninguna ruta requiera reescrituras del servidor ni `404.html`, y el artefacto SHALL incluir un archivo `.nojekyll`.

#### Scenario: Abrir una ruta interna
- **WHEN** se abre `https://<usuario>.github.io/tablero-coordinacion/#/materia/<id>`
- **THEN** la aplicación carga y resuelve la ruta sin error 404

#### Scenario: Recursos con la base correcta
- **WHEN** se inspecciona el HTML construido
- **THEN** todas las referencias a scripts y estilos incluyen el prefijo de base del build correspondiente

### Requirement: Variables de build de Supabase
El build real SHALL recibir `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` desde variables de repositorio de GitHub (no secretos, porque la clave anon es pública por diseño) y SHALL fallar si faltan; el build de demostración SHALL no recibirlas.

#### Scenario: Variables ausentes
- **WHEN** el repositorio no tiene definida alguna de las dos variables
- **THEN** el job de build falla con un mensaje que indica cuál falta y cómo definirla

#### Scenario: Build demo
- **WHEN** se construye el demo
- **THEN** corre con `VITE_MODO=demo` y el artefacto no contiene la URL de Supabase

### Requirement: Verificación del artefacto antes de publicar
Antes de publicar, el workflow SHALL ejecutar `herramientas/verificar_build.mjs` sobre el resultado y SHALL abortar si encuentra una cadena con forma de JWT cuyo rol no sea `anon`, la cadena `service_role`, un correo fuera de `example.*` o el archivo `.env`.

#### Scenario: Clave equivocada
- **WHEN** alguien configura por error la clave `service_role` como variable de build
- **THEN** la verificación detecta el rol en el JWT, aborta y no se publica

#### Scenario: Build limpio
- **WHEN** el artefacto solo contiene la clave anon
- **THEN** la verificación pasa y se continúa con la publicación

### Requirement: Política de seguridad de contenido
El `index.html` construido SHALL incluir una política de seguridad de contenido (`<meta http-equiv="Content-Security-Policy">`) que limite scripts a `'self'` y conexiones a `'self'` y al dominio de Supabase de la variable de build, y una política de `referrer` sin envío de origen.

#### Scenario: Conexión a otro dominio
- **WHEN** el código intenta conectarse a un dominio distinto de Supabase y del propio sitio
- **THEN** el navegador lo bloquea por la política

#### Scenario: Demo sin conexión externa
- **WHEN** se construye el demo
- **THEN** la política no permite ningún dominio externo de conexión

### Requirement: Verificación posterior y reversión
Tras publicar, el workflow SHALL comprobar que la URL pública responde 200 y contiene el título de la aplicación, y la documentación SHALL describir cómo volver a una versión anterior volviendo a lanzar el workflow sobre un commit previo.

#### Scenario: Sitio caído tras publicar
- **WHEN** la comprobación posterior no obtiene 200
- **THEN** el workflow termina en error y GitHub notifica a quien administra el repositorio

#### Scenario: Volver atrás
- **WHEN** se lanza el workflow a mano indicando un commit anterior
- **THEN** se publica ese commit
