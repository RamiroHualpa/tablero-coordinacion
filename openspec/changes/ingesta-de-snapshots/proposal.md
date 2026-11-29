# Change 4: ingesta-de-snapshots

## Why

Los datos de Moodle solo pueden entrar a la base por un camino, porque ningún usuario del tablero tiene permiso de escritura sobre los hechos (change 3). Ese camino debe ser una sola función que, con el JWT de quien sube, compruebe que puede hacerlo, rechace lo que no sea un snapshot coherente, no duplique cargas repetidas, conserve el historial de lo que cambió y deje registro de cada carga. Sin Edge Functions (no hay Deno en la PC), esa función es una RPC de PostgreSQL probada entera con PGlite. Los changes de la skill (5), los indicadores (7) y la pantalla de cargas (8) dependen de su firma, de sus códigos de error y de sus efectos.

## What Changes

- **`ingestar_snapshot(p_snapshot jsonb, p_opciones jsonb)`**: función `security definer` que valida identidad, rol, versión y forma mínima, resuelve campus, dictado y comisiones, verifica el alcance del usuario, y escribe todo en una sola transacción o nada.
- **Idempotencia y orden**: un snapshot ya aplicado (mismo `generado.hash` en la misma comisión) es un no-op que informa el snapshot existente; un snapshot más viejo que el último aplicado se rechaza; las cargas simultáneas de una misma comisión se serializan.
- **Catálogo descubierto**: las actividades nuevas se crean sin clasificar y excluidas de los indicadores hasta que coordinación las clasifica; las comisiones nuevas solo las crea quien tiene alcance sobre el dictado; campus y dictado deben estar registrados.
- **Hechos y serie**: alta y actualización de alumnos e inscripciones, bajas por suspensión o por ausencia, `resultado` vigente con `resultado_historial` solo cuando algo cambió y una fila de `estado_alumno` por alumno y snapshot.
- **Registro de cargas**: fila en `snapshot` con resumen (cantidades, tiempos, avisos) y, ante un rechazo, fila `rechazado` con los códigos de error.
- **Enganche de indicadores**: al terminar cada comisión llama a `recalcular_indicadores(comision_id)` y `evaluar_frescura()` si existen (change 7), en un bloque que registra el fallo en el resumen del snapshot sin revertir la carga.
- **Códigos de error estables** y forma de respuesta única, y pruebas con PGlite sobre los ejemplos del change 2.

## Capabilities

### New Capabilities

- `recepcion-de-snapshots`: firma, autenticación, autorización, validación mínima, límites y forma de la respuesta de la RPC.
- `idempotencia-y-orden`: reconocimiento de cargas repetidas, rechazo de cargas obsoletas y serialización de cargas concurrentes.
- `catalogo-descubierto`: qué se crea, qué se actualiza y qué se rechaza del catálogo a partir de un snapshot.
- `hechos-y-serie`: escritura de alumnos, inscripciones, resultados, historial y estado por snapshot.
- `registro-de-cargas`: fila de `snapshot` con resumen, rechazos registrados y visibilidad.
- `enganche-de-indicadores`: invocación del recálculo al terminar la carga y tolerancia a su falla.

### Modified Capabilities

Ninguna.

## Impact

- **Crea**: `supabase/migrations/20261202*.sql` (la función y sus auxiliares internas), `supabase/pruebas/ingesta.*.test.ts`, ayudantes de prueba (`registrarCatalogoPara`, `escalarSnapshot`), `docs/ingesta.md`.
- **Depende de**: change 3 (tablas, funciones de alcance, arnés) y change 2 (esquema, ejemplos, hash, catálogo sintético).
- **Lo usan**: change 5 (la skill llama a la RPC con el JWT del usuario y traduce los códigos de error), change 7 (se engancha al final de cada carga y lee `estado_alumno` y `resultado`), change 8 (vista «Cargas» lee `snapshot`) y change 13 (guía de operación).
- **Contrato público de la RPC** (estable): nombre, argumentos, forma de la respuesta y códigos de error del diseño de este change.
- **Rendimiento**: una comisión típica (25 alumnos × 30 actividades) en menos de 300 ms en el servidor; el límite de `statement_timeout` de Supabase para usuarios autenticados es de 8 s.

## Fuera de alcance

- Validación completa del contrato (JSON Schema y reglas de coherencia): la hace la skill con `contrato_tablero`; la RPC repite solo lo necesario para proteger la integridad de la base.
- Cálculo de indicadores, deserción y alertas (change 7).
- Persistir el bloque `extensiones` (v1 lo ignora) y datos que el contrato no define.
- Subida por lotes grandes o en segundo plano, colas y reintentos del lado servidor: el reintento es del cliente y es seguro por idempotencia.
- Crear campus, periodos, materias o dictados a partir de un snapshot: los administra coordinación (change 9).
- Auditoría de quién consultó qué (solo se registra quién subió cada carga).
