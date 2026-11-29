# Tareas: base-del-proyecto

## 1. Archivos raíz y estructura

- [x] 1.1 Crear las carpetas de `docs/arquitectura.md` sección 10 con `.gitkeep` donde estén vacías; verificar con un `ls` que figuran las ocho carpetas y `app/src/vistas/`.
- [x] 1.2 Escribir `.gitignore` y `.editorconfig` según la spec; verificar con `git check-ignore -v salidas/x.json .env a.local.json` y que `.env.example` no se ignora.
- [x] 1.3 Agregar `LICENSE` (MIT, titular y año de los supuestos) y `THIRD_PARTY_NOTICES.md` con las secciones «Código portado» y «Dependencias directas»; verificar que el aviso nombra a Juan Ignacio Sarmiento y `tup-campus-navigator`.
- [x] 1.4 Escribir `README.md` (propósito, carpetas, comandos de verificación, restricción de `C:\Python Scripts`, enlace a la arquitectura); verificar ejecutando cada comando que cita.

## 2. Espacios de trabajo de npm

- [x] 2.1 Crear el `package.json` raíz (privado, workspaces `app`, `contrato`, `supabase`, scripts agregados `lint`, `typecheck`, `test`, `build`, motor `node >=22`); verificar que `npm ci` genera un único `package-lock.json`.
- [x] 2.2 Crear `contrato/package.json` (`@tablero/contrato`) con `tsconfig` estricto, `src/index.ts` que exporta la constante del nombre del contrato y una prueba que la verifica; verificar con `npm test -w contrato`.
- [x] 2.3 Crear `supabase/package.json` (`@tablero/supabase`) con Vitest y `--passWithNoTests`; verificar que `npm test -w supabase` termina en 0.
- [x] 2.4 Configurar ESLint plano con `typescript-eslint` en la raíz compartido por los tres espacios; verificar con `npm run lint` sin errores.

## 3. Armazón del tablero

- [x] 3.1 Crear `app/` con Vite, React, TypeScript estricto, Mantine y `base: './'`; verificar que `npm run build -w app` genera `app/dist/index.html`.
- [x] 3.2 Crear `app/src/nucleo/` (tema con esquema claro/oscuro, proveedores, enrutador con `HashRouter` y registro `rutas.ts`) y las carpetas `componentes/`, `datos/`, `vistas/`; verificar que la raíz muestra la página «en construcción» con la versión.
- [x] 3.3 Agregar la página «no encontrada» y las pruebas de humo (raíz, ruta desconocida, rutas sin duplicados) con Vitest y Testing Library; verificar con `npm test -w app`.
- [x] 3.4 Agregar `app/.env.example` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` vacías y documentarlas en el README; verificar que `.env.example` queda versionable.

## 4. Armazón de la skill

- [x] 4.1 Crear `skill/pyproject.toml` (hatchling, Python ≥ 3.11, cero dependencias de ejecución, extras `dev` con pytest, ruff, mypy; configuración de las tres herramientas); verificar con `pip install -e "skill[dev]"` ejecutado desde `C:\Python Scripts\tablero-coordinacion`.
- [x] 4.2 Crear `skill/src/relevamiento/{__init__,__main__,cli}.py` con `--version` y los seis subcomandos reservados que terminan con código 2; verificar con pruebas de `cli.main(argv)` para versión, subcomando reservado y subcomando inexistente.
- [x] 4.3 Verificar `ruff check`, `ruff format --check`, `mypy` y `pytest` en `skill/` con código 0.

## 5. Guardia de datos personales

- [x] 5.1 Crear `herramientas/pyproject.toml` y el paquete `guardia_datos` con la enumeración de archivos (Git y recorrido de respaldo); verificar con pruebas sobre un repositorio temporal creado en la prueba.
- [x] 5.2 Implementar las reglas `email`, `jwt`, `token`, `asignacion-secreta` y `archivo-prohibido`, con enmascarado de la salida; verificar con casos positivos y negativos por regla (datos armados en memoria, nunca guardados como archivos).
- [x] 5.3 Implementar la lista de permitidos con validación de motivo y ruta existente y los códigos de salida 0, 1 y 2; verificar con pruebas de configuración inválida.
- [x] 5.4 Escribir `herramientas/verificar.py` (ruff, mypy y pytest por proyecto Python existente) y documentar el hook `pre-commit` opcional; verificar ejecutando ambos desde `C:\Python Scripts\tablero-coordinacion`.
- [x] 5.5 Agregar la prueba que asegura que `THIRD_PARTY_NOTICES.md` conserva el aviso de `tup-campus-navigator`; verificar que falla si se borra la sección.

## 6. Integración continua y publicación

- [x] 6.1 Escribir `.github/workflows/ci.yml` con los trabajos `python` (matriz 3.11 y 3.14), `typescript` (Node 22 con caché de npm) y `guardia-datos`; verificar el YAML con `actionlint` si está disponible o una ejecución real en una rama de prueba. (Ejecución real en `main`, commit 4326c85: CI en verde.)
- [x] 6.2 Escribir `.github/workflows/pages.yml` condicionado por `vars.PAGES_HABILITADO` y con `workflow_dispatch` de compilación sin despliegue; verificar que, sin la variable, el trabajo de despliegue figura como omitido. (En 4326c85 `compilar` y `desplegar` quedaron `skipped`.)
- [x] 6.3 Empujar el repositorio y comprobar que la CI queda en verde con los armazones, y que un commit de prueba con un email no `example.*` hace fallar la guardia (revertirlo después). (CI en verde. La prueba del email se hizo en local con el archivo en el índice, código 1, y no se empujó: en un repo público el email quedaría en el historial aunque se revierta.)

## 7. Cierre del change

- [x] 7.1 Revisar que ningún archivo contenga datos reales ejecutando la guardia sobre todo el repositorio; verificar código 0.
- [x] 7.2 Verificar de punta a punta, en un clon limpio, la secuencia documentada del README: `npm ci`, verificaciones de TypeScript, instalación de Python y `python herramientas/verificar.py`.
