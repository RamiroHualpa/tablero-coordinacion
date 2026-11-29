# Change 6: reglas-academicas

## Why

Las condiciones de cursada (habilitado al parcial, regular, promocionado, nota final) cambian de materia en materia y de cuatrimestre en cuatrimestre, y coordinación quiere responder «¿y si pedimos 5 TP en vez de 6?» sin tocar código ni esperar un recálculo en el servidor. Hoy esas reglas viven en planillas y en la cabeza de cada tutor, con interpretaciones distintas (qué es «aprobado», qué pasa si falta una nota, qué se hace con una actividad opcional).

Este change define un lenguaje declarativo chico, un evaluador en TypeScript sin dependencias y un conjunto de vectores de prueba que fijan la semántica exacta. Así la regla es una sola, la calculan igual el tablero, el simulador y la planificación, y se puede explicar por qué un alumno no cumple («le falta: tp_u4»).

## What Changes

- **Lenguaje de reglas v1** (sección 7 del documento rector) con su JSON Schema propio en `contrato/reglas/reglas.schema.json`: operadores `todas`, `alguna`, `al_menos`, `no`, `aprobada`, `entregada`, `nota_min`, `cantidad_aprobadas`, `condicion`.
- **Un operador nuevo**: `desaprobada` (resultado definitivo negativo, distinto de «todavía no aprobada»), necesario para «va al RTPI» y «oral incorrecta».
- **Extensiones de `nota_final`**: componente `promedio` de varias actividades, `sobre` (escala del resultado), `faltantes` (`invalida` o `cero`) y `redondeo` con cuatro modos.
- **Evaluador TypeScript puro** en `app/src/reglas/`: `validarReglas`, `evaluar`, `evaluarVarios`, con explicación de cada condición que da falso.
- **Semántica exacta** de «aprobada», de los faltantes y de las actividades no incluidas.
- **Vectores de prueba** en `contrato/reglas/vectores/` (JSON, independientes del lenguaje) y un corredor en vitest.
- **Plantillas iniciales** en `contrato/reglas/plantillas/` con las reglas reales de Prog I Mendoza, Prog II TUPaD, Prog III y Prog IV TUPaD.

## Capabilities

### New Capabilities

- `lenguaje-de-reglas`: estructura del documento, operadores, JSON Schema y validación estática.
- `evaluacion-de-condiciones`: evaluador puro, semántica de cada operador, faltantes, actividades no incluidas y explicación.
- `nota-final-y-estado`: cálculo de la nota ponderada, promedio, redondeo y estado final.
- `plantillas-de-materias`: plantillas iniciales de Prog I a IV con su catálogo sugerido.
- `vectores-de-prueba`: formato, cobertura mínima y corredor de los vectores.

### Modified Capabilities

(ninguna)

## Impact

- **Depende de**: change 2 (`contrato-de-datos`: enumeraciones de `entrega` y `correccion`, forma de `resultado` y carpeta `contrato/`) y change 1 (armazón de `app/` y vitest).
- **Lo usan**: change 8 (condiciones en la vista de comisión y alumno), change 9 (editor de reglas y validación al guardar), change 11 (planificación y simulador) y change 12 (explorador).
- **Código**: `app/src/reglas/**`, `contrato/reglas/**`.
- **Base de datos**: `dictado.reglas jsonb` ya existe en el modelo (change 3); este change define qué contiene y no agrega tablas. El catálogo de actividades necesita dos columnas que se piden al change 3 (ver Supuestos del diseño).
- **Dependencias**: ninguna en tiempo de ejecución. En desarrollo, `ajv` (ya previsto en el armazón) para validar contra el JSON Schema.

## Fuera de alcance

- La interfaz del editor de reglas, el simulador y la planificación (changes 9 y 11): aquí solo se entrega el motor.
- Reglas con condiciones temporales («entregó antes del vencimiento», «a la fecha de corte»): v1 evalúa el estado de hoy.
- Lógica trivalente (verdadero, falso, indeterminado): v1 es bivaluada y explica los motivos.
- Reemplazo de un parcial por su recuperatorio (operador `mejor_de`): se documenta como mejora v1.1.
- Persistir resultados de evaluaciones: se calculan en el navegador cada vez.
- Un evaluador en Python o SQL (los vectores quedan listos para portarlo).
