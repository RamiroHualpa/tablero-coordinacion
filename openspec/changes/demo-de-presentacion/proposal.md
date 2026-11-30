# Change 14: demo-de-presentacion

## Por qué

Antes de crear el proyecto de Supabase y conectar datos reales, coordinación necesita ver el tablero funcionando
para aprobarlo o pedir cambios. El demo existente se pensó para las pruebas (3 materias, 12 comisiones parejas de
unos 20 alumnos) y no se parece a una cursada real; además el workflow de publicación exige las variables de
Supabase, así que hoy no se puede publicar nada.

## Qué cambia

- **Seed de presentación**: un segundo seed (`seed-presentacion.json`) con las 4 materias y 17 comisiones, con
  tamaños, abandono y demora de corrección calibrados con cifras AGREGADAS de comisiones reales de la TUP (sin
  datos personales). Es el que carga el build demo; `seed.json` queda para las pruebas de la aplicación.
- **Generador sintético**: opciones de calibración por dictado (rango de alumnos y pesos de perfiles) y demoras de
  corrección configurables, con valores por defecto que dejan idénticos los conjuntos existentes.
- **Publicación solo del demo**: sin variables de Supabase, `pages.yml` publica el demo en `/demo/` y una portada
  sin scripts en la raíz que lleva al demo.
- **Documentación**: `docs/demo-presentacion.md` (qué es real y qué no, simplificaciones, cómo regenerar).

## Impacto

- **Depende de**: change 2 (generador), change 8 (modo demo y su seed) y change 13 (workflow de Pages).
- **Archivos**: `herramientas/generador_sintetico/{configuracion,modelo}.py`, `app/scripts/` (generación de seeds),
  `app/src/datos/demo/` (seed nuevo, arranque y pruebas), `.github/workflows/pages.yml`,
  `herramientas/sitio/solo-demo.html`, `docs/demo-presentacion.md`.
- **Tamaño**: el seed de presentación pesa 3,5 MB (≈ 600 kB comprimido) y se descarga solo en el demo.

## Fuera de alcance

- Versionar las cifras reales usadas para calibrar: se calculan fuera del repositorio; solo queda la configuración.
- Reglas reales por materia en el demo: las cuatro usan las mismas reglas de ejemplo.
