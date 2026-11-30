# Rendimiento del tablero (change 8, tarea 8.2)

Mediciones del build demo (`npm -w app run build:demo`) servido en local con un servidor estático, con el seed sintético
(3 materias, 12 comisiones, 178 alumnos, 10 cortes semanales). Fecha: 2026-11-30.

## Metas

| Medida | Meta | Resultado |
|---|---|---|
| Contenido útil del Panorama (KPI y mapa de calor visibles) | < 2 s | 0,48 a 0,66 s (tres cargas) |
| Primer gráfico de ECharts dibujado | — | 0,50 a 0,71 s |
| Filtrar con un clic en el mapa hasta que cambian los KPI | < 200 ms | 45 a 251 ms (seis mediciones, mediana ≈ 135 ms) |

## Cómo se midió

- **Carga**: la página se abre en un `iframe` del mismo origen y se toma el tiempo hasta que aparece el KPI
  «Matriculados» con su número, la primera celda del mapa y el primer contenedor de ECharts.
- **Filtrado**: se hace clic por código en la celda de una comisión y se mide hasta que cambia el número de
  «Matriculados» (por ejemplo, de 218 a 21).
- El panel del navegador estaba oculto, lo que ralentiza los temporizadores de la página: los valores son una
  cota pesimista. La única medición por encima de 200 ms (251 ms) fue la primera de su comisión.

## Tamaños del build

| Archivo | Tamaño | gzip |
|---|---|---|
| `index` (aplicación) | 727 kB (690 kB en el change 8) | 224 kB |
| `echarts` (se carga aparte, al dibujar el primer gráfico) | 621 kB | 211 kB |
| `seed` (solo en el build demo) | 1,49 MB | 233 kB |
| CSS | 253 kB | 37 kB |
| Vistas de los changes 9 a 12 (se cargan al abrirlas) | Explorador 143 kB, Alertas 35 kB, Planificación 33 kB; editor de reglas 431 kB | 47, 12, 11 y 140 kB |

El build real no incluye el seed y el demo no incluye supabase-js (lo verifica `app/src/nucleo/builds.test.ts`).
Pendiente para el change 13: medir el build real contra un proyecto de Supabase.
