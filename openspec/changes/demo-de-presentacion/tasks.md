# Tareas: demo-de-presentacion

## 1. Generador

- [x] 1.1 Opciones `alumnos` y `perfiles` por dictado y `demoras` en la configuración, validadas, con valores por defecto que no cambian `chico` ni `volumen`
- [x] 1.2 Pruebas de las opciones nuevas (`herramientas/tests/test_generador_calibracion.py`)

## 2. Seed de presentación

- [x] 2.1 Conjunto `presentacion` en `app/scripts/generar_cortes_demo.py` calibrado con cifras agregadas reales
- [x] 2.2 `generar-seed.test.ts` parametrizado por conjunto y script `seed:generar:presentacion`
- [x] 2.3 El build demo carga `seed-presentacion.json`; `seed.json` sigue igual para las pruebas
- [x] 2.4 `seed.test.ts` corre las mismas comprobaciones sobre los dos seeds y verifica el contraste de deserción

## 3. Publicación

- [x] 3.1 `pages.yml` publica solo el demo cuando faltan las dos variables de Supabase, con portada sin scripts
- [x] 3.2 Prueba del workflow (`verificar_workflows.test.mjs`)
- [x] 3.3 Habilitar Pages (origen GitHub Actions) y `PAGES_HABILITADO = true`, y comprobar el sitio publicado

## 4. Documentación

- [x] 4.1 `docs/demo-presentacion.md` y enlace en el README
  (2026-11-30: Pages habilitado por la API, PAGES_HABILITADO=true; publicado en https://ramirohualpa.github.io/tablero-coordinacion/ con raíz y /demo/ en 200)
