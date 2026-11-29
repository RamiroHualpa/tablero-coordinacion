# Change 11: planificacion-y-simulador

## Por qué

Son las dos decisiones que más pesan en la coordinación y hoy se toman a ojo: **cuándo** tomar un parcial común y **cuántos TP exigir** para habilitarlo, y **qué pasaría** si se cambia una condición de regularidad o de promoción cuando la deserción es alta. Con los datos que ya trae la ingesta y el evaluador de reglas, ambas preguntas se pueden responder en pantalla y en segundos, sin planillas, y dejar la decisión registrada.

## Qué cambia

- **Planificación de evaluaciones**: para una materia, una fecha candidata y una exigencia de TP, muestra el porcentaje de alumnos habilitados por comisión, hoy y proyectado a esa fecha con el ritmo reciente de entregas, con la base de cálculo y los supuestos a la vista.
- **Tabla «cuántos TP pedir»**: para cada cantidad exigida, el porcentaje de habilitados por comisión y total, hoy y proyectado.
- **Comparación de fechas**: 2 o 3 fechas candidatas lado a lado con la diferencia respecto de la primera.
- **Simulador de condiciones**: clona las reglas del dictado, permite cambiar parámetros (cantidad de TP, notas mínimas, ponderaciones, actividades incluidas, aprobación mínima), y muestra el delta por comisión (condiciones y estado final) sin guardar nada.
- **Proponer el cambio**: registra en la bitácora una propuesta con el resumen del cambio y su efecto, y permite copiar o descargar las reglas simuladas para cargarlas en Administración.
- **Registrar la decisión** de fecha y exigencia en la bitácora desde Planificación.
- Los escenarios se reflejan en la URL (Planificación) para compartirlos por link.

## Impacto

- **Depende de**: change 6 (evaluador de reglas, esquema, vectores, plantillas), change 3 (tablas, RLS), change 8 (layout, filtros, `useDetalleDictado`, motor local, `GraficoBase`, `TablaDatos`, estados). Escribe en `bitacora` (tabla de la sección 5).
- **Lo usan**: change 10 (muestra las propuestas y decisiones en la bitácora) y change 13 (la guía de coordinación explica estos flujos).
- **Carpetas que toca**: solo `app/src/vistas/planificacion/` (con el módulo de cálculo `calculo/`, que también importa el simulador) y `app/src/vistas/simulador/`, más `docs/planificacion-y-simulador.md`. No edita el change 8 ni importa de las carpetas de los changes 9, 10 y 12. Agrega `ajv` a `app/package.json` solo si no está.
- **Menú**: `orden` 30 (Planificación) y 31 (Simulador).

## Fuera de alcance

- Guardar escenarios con nombre y compartirlos como vistas (lo ofrece el change 12 para el explorador; acá el escenario vive en la URL y en el JSON copiado).
- Modificar reglas reales: se hace en Administración (change 9). El simulador nunca escribe en `dictado`.
- Predicción estadística de abandono o de rendimiento por alumno (v2); la proyección es un modelo simple de tasas, con supuestos visibles.
- Resultados o probabilidades por alumno: todo se muestra agregado por comisión; no hay puntajes de personas.
- Optimizar automáticamente la fecha o la cantidad de TP: la herramienta responde «qué pasa si», no recomienda.
- Calendarios de la facultad, feriados y superposición con otras materias.
- Notificar o enviar la propuesta a otras personas.
