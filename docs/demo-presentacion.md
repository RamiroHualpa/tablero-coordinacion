# Demo de presentación

El demo publicado (`/tablero-coordinacion/demo/`) sirve para mostrar el tablero a coordinación y a los equipos
docentes y pedir aprobación o cambios antes de conectarlo con datos reales. Funciona entero en el navegador, sin
Supabase ni usuarios: el selector de perfil (Administración, Coordinación, Tutor) cambia lo que se ve.

## Qué datos muestra

**Todos los datos son ficticios.** Alumnos, docentes, comisiones, ids de Moodle y correos (`@example.edu`) salen
del generador sintético (`herramientas/generador_sintetico/`) con semilla fija. Ningún nombre, correo, DNI, legajo
ni id corresponde a una persona real.

Lo que sí se tomó de la realidad son **cifras agregadas** (conteos y porcentajes, sin ningún dato personal) de
comisiones de la TUP del segundo cuatrimestre de 2026, para que el demo «se vea como» una cursada real:

| Materia | Real (agregado) | Demo |
|---|---|---|
| Programación I | 2 comisiones de 47 y 53 alumnos; 13 a 25 % nunca entregó un TP; la entrega cae del 70-80 % a menos del 20 % en la segunda mitad | 4 comisiones de 45 a 53; deserción del dictado ≈ 21 % (alertas críticas) |
| Programación II | 2 comisiones de 34 y 35; 0 a 3 % nunca entregó; fuerte caída de entregas a mitad de cursada | 4 comisiones de 32 a 36; deserción ≈ 12 % |
| Programación III | 1 comisión de 33; 97 % de entrega; 3 % de abandono | 3 comisiones de 30 a 34; deserción ≈ 8 % |
| Programación IV | 15 comisiones de 23 a 25; 85 a 97 % de entrega; menos del 3 % sin entregar nada | 6 comisiones de 22 a 25 (una nunca cargó datos); deserción ≈ 4 % |
| Corrección | mediana de 0,2 a 0,9 días por comisión; p90 de 3,5 días; máximo de 10,5 | la mayoría corrige en 1-2 días; algunas comisiones con la cola atrasada (alertas de corrección demorada) |

Las cifras reales se calcularon fuera del repositorio y no se versionan: en el repositorio solo queda la
configuración resultante (`PRESENTACION` en `app/scripts/generar_cortes_demo.py`).

Simplificaciones conocidas del demo (no son hallazgos del tablero):

- Cada materia tiene 12 actividades (4 TP, 2 parciales, recuperatorio, integrador, cuestionarios y foros); las
  cursadas reales tienen 10 o más TP por materia.
- Las cuatro materias usan las mismas reglas de ejemplo (habilitado al 2.º parcial con TP 1 a 3; promoción con
  parciales ≥ 60 y TPI aprobado). Las reglas reales de cada materia están en `contrato/reglas/plantillas/` y se
  cargan en Administración.
- Hay un solo campus; el tablero real admite varios.
- Para mostrar todos los estados, dos comisiones dejan de cargar datos (desactualizadas), una nunca cargó y hay un
  snapshot rechazado.

## Dos seeds

| Archivo | Para qué | Cómo se regenera |
|---|---|---|
| `app/src/datos/demo/seed-presentacion.json` | el demo publicado (`npm run build:demo`) | `npm run seed:generar:presentacion -w app` |
| `app/src/datos/demo/seed.json` | las pruebas de la aplicación (más chico y estable) | `npm run seed:generar -w app` |

Los dos se generan igual: el generador emite 10 cortes semanales y se ingestan con la RPC real sobre PGlite con
las migraciones reales, así que la clasificación, los indicadores y las alertas son los del cálculo real.
`app/src/datos/demo/seed.test.ts` comprueba en los dos que son sintéticos, la integridad referencial y las
cantidades, y en el de presentación que Programación I tiene la deserción más alta.

## Publicación

Mientras el repositorio no tenga las variables de Supabase, el workflow `Pages` publica **solo el demo**, con una
portada en `/tablero-coordinacion/` que lleva a `/tablero-coordinacion/demo/` (`herramientas/sitio/solo-demo.html`).
Hace falta, una sola vez: **Settings → Pages → Source: GitHub Actions** y la variable de repositorio
`PAGES_HABILITADO = true`. Cuando se carguen `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`, la siguiente
publicación pone el tablero real en la raíz y deja el demo en `/demo/`.
