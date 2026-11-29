# Change 7: indicadores-y-alertas

## Why

Coordinación necesita saber cuándo una comisión se está vaciando o se quedó sin datos, aunque nadie abra el tablero ese día. Hoy «activo», «en riesgo» y «deserción» son criterios sueltos de un informe heredado de `tup-campus-navigator`, calculados en memoria para un tutor. Hace falta fijarlos como definiciones exactas, parametrizables por dictado, calculadas en la base al terminar cada ingesta y con alertas que se abren y se cierran solas sin pisar lo que coordinación decide.

## What Changes

- **Umbrales** con valores por defecto y combinación con `dictado.umbrales`, validados.
- **Clasificación de alumnos** (activo, en riesgo, inactivo) con definiciones exactas, calculada en SQL y guardada en `estado_alumno` para la serie, con una columna `clasificacion` única que el tablero lee sin recalcular; los alumnos con acceso `sin_dato` quedan aparte.
- **Funciones SQL** `recalcular_indicadores(comision)` y `recalcular_indicadores_dictado(dictado)`, invocadas por `ingestar_snapshot` al final de cada carga.
- **Tabla `indicador_comision`** completada (una fila por comisión y fecha) y tablas nuevas `indicador_dictado` e `indicador_carrera` con agregados ponderados.
- **`gestionar_alerta(...)`**: función atómica con la que coordinación cambia estado, responsable y notas de una alerta; valida las transiciones y registra la bitácora (la consume el change 10).
- **Alertas automáticas**: deserción (aviso desde 10 %, crítica desde 15 %), datos sin frescura, corrección demorada, entrega baja a 3 días del vencimiento y saturación; apertura y cierre automáticos que no pisan `en_revision`, responsable ni notas.
- **Pruebas con PGlite** y datos sintéticos que cruzan cada umbral.

## Capabilities

### New Capabilities

- `umbrales-de-indicadores`: valores por defecto, combinación por dictado y validación.
- `clasificacion-de-alumnos`: definiciones exactas de activo, en riesgo e inactivo.
- `indicadores-de-comision`: cálculo y almacenamiento por comisión, dictado y carrera, y su invocación tras la ingesta.
- `alertas-automaticas`: tipos, niveles, ciclo de vida de las alertas y su gestión atómica (`gestionar_alerta`).

### Modified Capabilities

(ninguna: las tablas `indicador_comision`, `alerta` y `estado_alumno` las crea el change 3; este change agrega columnas y funciones en migraciones propias)

## Impact

- **Depende de**: change 3 (tablas, RLS, funciones de alcance, arnés de pruebas con PGlite) y change 4 (la RPC `ingestar_snapshot` que invoca el cálculo y llena `snapshot`, `resultado`, `inscripcion` y `estado_alumno`).
- **Lo usan**: change 8 (panorama, comisión y cargas), change 10 (gestión de alertas y bitácora), change 11 (planificación) y change 12 (explorador).
- **Código**: migraciones `supabase/migrations/20261203*.sql` y pruebas `supabase/pruebas/indicadores*.test.ts`. Sin cambios en `app/`.
- **Base de datos**: esquema interno `calculo` (no expuesto por PostgREST), funciones en `public`, columnas nuevas en `indicador_comision`, `alerta` y `estado_alumno`, tablas `indicador_dictado` e `indicador_carrera` con RLS.
- **Rendimiento**: recalcular una comisión de 40 alumnos y 40 actividades en menos de 1 segundo en PGlite; el cálculo es por conjuntos, sin bucles por alumno.

## Fuera de alcance

- Envío de alertas por correo u otro canal (v1.1, `pg_cron` más Edge Function).
- Programar el cálculo de frescura sin ingesta (se expone la función y se documenta cómo llamarla; programarla es del change 13).
- Pantallas de indicadores y de gestión de alertas (changes 8 y 10).
- Predicción estadística de abandono: v1 usa reglas explícitas.
- Rankings o puntajes de personas: la clasificación es un estado con motivos, nunca un número comparable.
- Cálculo de condiciones académicas (habilitado, regular, promoción): lo hace el motor de reglas del change 6 en el navegador.
