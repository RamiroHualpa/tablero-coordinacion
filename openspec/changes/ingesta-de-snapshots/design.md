# Design: ingesta-de-snapshots

## Context

Los hechos (`alumno`, `inscripcion`, `resultado`, `resultado_historial`, `estado_alumno`, `snapshot`) no admiten escritura de ningún rol del tablero (change 3); la única vía es una función `security definer` propiedad del dueño de las tablas. No hay Edge Functions. La skill llama a la RPC por PostgREST con el JWT del usuario (`supabase.rpc('ingestar_snapshot', {p_snapshot, p_opciones})`). El esquema y los ejemplos del contrato vienen del change 2; las funciones de alcance, del 3. Ver `proposal.md` para el motivo.

## Goals / Non-Goals

**Goals:**
- Una carga atómica, idempotente y con orden, por conjuntos y rápida.
- Contrato público estable: firma, forma de respuesta, códigos de error.
- Que el historial conserve cada cambio de un resultado sin duplicar lo que no cambió.

**Non-Goals:**
- Reemplazar la validación del cliente: la RPC no revalida el esquema completo ni el hash.
- Procesamiento asíncrono: el tope de 8 s de `statement_timeout` se respeta subiendo una comisión por llamada.

## Decisiones

### Contrato público de la RPC (lo consumen los changes 5, 7 y 8)

```
public.ingestar_snapshot(p_snapshot jsonb, p_opciones jsonb default '{}'::jsonb) returns jsonb
  language plpgsql  security definer  set search_path = public, pg_temp
  grant execute to authenticated;   revoke from public, anon
```

Llamada desde supabase-js: `rpc('ingestar_snapshot', { p_snapshot, p_opciones })`. Siempre responde HTTP 200 con un objeto; los errores de dominio no son excepciones SQL.

Opciones reconocidas: `permitir_padron_reducido` (booleano). Cualquier otra clave se ignora.

Respuesta correcta:
```json
{ "ok": true, "version_rpc": 1, "duplicado": false,
  "snapshots": [ { "snapshot_id": "uuid", "comision_id": "uuid", "moodle_group_id": 7822, "duplicado": false,
                   "resumen": { "alumnos": {"total":25,"nuevos":0,"bajas_nuevas":1,"reincorporados":0},
                                "resultados": {"total":750,"nuevos":0,"cambiados":14,"sin_cambios":736},
                                "actividades": {"total":30,"nuevas":0,"actualizadas":0,"sin_clasificar":0},
                                "docentes": 1, "comision_nueva": false, "avisos": [], "duracion_ms": 120 } } ],
  "avisos": [ { "codigo": "INDICADORES_NO_ACTUALIZADOS", "mensaje": "…" } ] }
```
`duplicado` de la raíz es verdadero solo si todas las comisiones lo son.

Respuesta de error: `{ "ok": false, "version_rpc": 1, "codigo": "…", "mensaje": "…", "detalles": [ … ] }`.

### Códigos de error (estables)

| Código | Cuándo | `detalles` |
|---|---|---|
| `NO_AUTENTICADO` | sin identidad | — |
| `SIN_PERFIL` | sin perfil activo | — |
| `SIN_PERMISO` | rol sin capacidad `ingestar` | — |
| `SNAPSHOT_DEMASIADO_GRANDE` | > 5 MiB | `{bytes, maximo}` |
| `CONTRATO_DESCONOCIDO` | `contrato` ≠ `seguimiento.snapshot` | — |
| `VERSION_NO_SOPORTADA` | mayor no soportada o menor mayor a la conocida | `{soportadas: ["1.0"]}` |
| `FORMA_INVALIDA` | falta, tipo, enumeración, duplicados, referencias | hasta 20 `{ruta, problema}` |
| `FECHA_CORTE_FUTURA` | `fecha_corte` > ahora + 10 min | `{maximo}` |
| `CAMPUS_NO_REGISTRADO`, `DICTADO_NO_REGISTRADO` | no existen | — |
| `DICTADO_INCONSISTENTE` | materia, periodo o carrera no coinciden | `{campo}` |
| `DICTADO_CERRADO` | dictado cerrado | — |
| `SIN_ALCANCE` | alguna comisión fuera del alcance | — (no revela ids) |
| `COMISION_NO_REGISTRADA` | grupo nuevo sin alcance de dictado | `{moodle_group_id}` |
| `SNAPSHOT_OBSOLETO` | `fecha_corte` ≤ último aplicado | `{ultima_fecha_corte}` |
| `PADRON_REDUCIDO` | activos < 50 % de las inscripciones activas (≥ 10) | `{activos_antes, activos_ahora}` |
| `ERROR_INTERNO` | excepción no prevista | `{sqlstate}` |

Avisos (`ok` verdadero): `MATRIZ_INCOMPLETA` (resultados no informados), `INDICADORES_NO_ACTUALIZADOS`.

### Orden de verificaciones

1. Identidad → perfil → capacidad. 2. Tamaño. 3. Contrato y versión. 4. Forma mínima (función interna `_ingesta_forma(p jsonb) → jsonb[]`, sin tocar tablas). 5. Fecha de corte. 6. Campus y dictado → consistencia → estado. 7. Alcance y resolución de cada comisión. 8. Bloqueo asesor por comisión (`pg_advisory_xact_lock(hashtextextended(comision_id::text, 4))`, en orden de `comision_id` para evitar interbloqueos entre documentos con varias comisiones). 9. Idempotencia por `(comision_id, hash)`. 10. Orden (`SNAPSHOT_OBSOLETO`). 11. Padrón reducido. 12. Escritura.

Los pasos 1 a 8 no escriben nada ni dejan rastro; los rechazos de 10 a 12 sí registran una fila `rechazado` por comisión (nunca antes del paso 8, para no filtrar existencia de comisiones ajenas).

### Escritura (paso 12)

Un bloque `BEGIN … EXCEPTION WHEN OTHERS` (subtransacción) envuelve todo; si falla, se revierte y se responde `ERROR_INTERNO` con `sqlstate` (nunca el mensaje de PostgreSQL, que puede contener valores). Los datos del snapshot se cargan **una vez** a una tabla temporal por comisión (`_ing_alumnos`, `_ing_resultados`) con `jsonb_to_recordset` / `jsonb_array_elements`; todo lo demás son sentencias por conjuntos:

1. `actividad`: `INSERT … ON CONFLICT (dictado_id, cmid) DO NOTHING` para nuevas (con los valores por defecto sin clasificar); `UPDATE` de columnas de origen solo si `tiene_alcance('dictado', dictado_id)` y solo filas con diferencia.
2. `comision` (si es nueva y hay alcance de dictado) y `docente_comision` (borrar los ausentes, upsert del resto).
3. `snapshot` (estado `aplicado`, resumen provisorio) para obtener `snapshot_id`.
4. `alumno`: upsert con `RETURNING`. 5. `inscripcion`: upsert (estado según `activo_en_moodle`) y `UPDATE` de ausentes a `baja`.
6. `resultado_historial` ← estado anterior de los resultados que cambian (`IS DISTINCT FROM` en los 6 campos); luego `UPDATE` de esos resultados; luego `INSERT` de los que no existen. Los tres pasos leen la misma tabla temporal, así que el historial toma el valor previo antes de que el `UPDATE` lo pise.
7. `estado_alumno`: una fila por alumno, con `acceso_materia` y `acceso_campus` tal como vienen del contrato (`registrado`, `nunca`, `sin_dato`) y sus fechas, contando sobre `resultado` ⨝ `actividad` (incluidas). `clasificacion` y `motivos` quedan nulos: los completa el change 7.
8. Completar `snapshot.resumen` con las cantidades acumuladas (`GET DIAGNOSTICS ROW_COUNT`).
9. Enganche de indicadores (decisión 8): al final de cada comisión, `recalcular_indicadores` y `evaluar_frescura` en un sub-bloque con captura de excepción.

La función sólo usa SQL con parámetros ligados a variables PL/pgSQL; ningún texto del documento se concatena en SQL dinámico.

### Decisiones técnicas

1. **Errores de dominio como valor, no como excepción.** PostgREST traduce excepciones a HTTP 4xx con un formato que depende de la versión; un objeto `{ok:false, codigo}` es estable y permite registrar la fila `rechazado` (una excepción revertiría el registro). Alternativa descartada: `RAISE EXCEPTION` con `ERRCODE` propio.
2. **Hash declarado por el cliente.** La función usa `generado.hash` como clave de idempotencia sin recalcular (PostgreSQL no puede reproducir JCS sobre `jsonb`). Debe cumplir `^[0-9a-f]{64}$` (si no, `FORMA_INVALIDA`). La idempotencia es por comisión, así que un hash mal declarado solo afecta a quien lo envía. Ver change 2.
3. **Catálogo descubierto: actividades nuevas `incluida = false`.** Decisión del change. Motivos: (a) `incluida` filtra lo que cuentan los indicadores y las reglas, no lo que se guarda: todos los resultados se almacenan igual, así que clasificar después recalcula todo con los datos ya cargados, sin volver a relevar; (b) un cuestionario o foro nuevo no debe distorsionar la deserción ni las entregas al día sin que coordinación lo haya decidido; (c) cargar un dictado completo con `incluida = true` por defecto contaría como «vencidas sin entregar» actividades que no son entregables. El costo es que el tablero nace «vacío» de indicadores hasta clasificar; se mitiga con `resumen.actividades.sin_clasificar` y un aviso visible en la vista de cargas (change 8) y en administración (change 9). `clasificada` distingue «todavía no revisada» de «excluida a propósito». Alternativa descartada: heurística por título (`TP…` → `tp`); se evalúa como mejora v1.1.
4. **Qué no se crea.** Campus y dictado deben existir (los administra coordinación): crear dictados desde un snapshot permitiría a cualquier tutor sembrar basura y definir alcances por accidente. Comisiones nuevas solo con alcance de dictado, porque ese alcance es el que da derecho a administrar el dictado; un tutor recibe un alcance de comisión del administrador, y ese alcance es el que le permite subir.
5. **Un tutor no pisa datos de origen de actividades.** Con vistas distintas del curso (actividades ocultas para un usuario), dos tutores podrían alternar títulos o `visible`. Solo quien ve el dictado completo actualiza las columnas de origen; los demás agregan actividades nuevas.
6. **Bajas: dos motivos, sin borrar.** `suspendido_en_moodle` (vino con `activo_en_moodle` falso) y `ausente_del_snapshot` (existía y ya no figura). La reincorporación reactiva la misma inscripción. Es la base de «bajas» en la tasa de deserción del change 7.
7. **Protección `PADRON_REDUCIDO`.** Un fallo parcial de la API de Moodle (permisos, timeouts) produciría un snapshot con pocos alumnos y una ola de bajas falsas. El umbral (50 %, desde 10 inscripciones activas) y la excepción por opción hacen que sea difícil equivocarse y posible corregir lo legítimo (fin de cursada, depuración masiva).
8. **Enganche con el change 7.** Al final de la escritura de cada comisión aplicada (nunca en duplicados), `IF to_regprocedure('public.recalcular_indicadores(uuid, timestamptz)') IS NOT NULL THEN` y, dentro de un sub-bloque `BEGIN … EXCEPTION WHEN OTHERS`, `PERFORM public.recalcular_indicadores(comision_id)` seguido de `PERFORM public.evaluar_frescura()` (ambos con `p_ahora` por defecto; la comprobación de `evaluar_frescura(timestamptz)` es análoga). Las firmas las fija el change 7: `recalcular_indicadores(p_comision uuid, p_ahora timestamptz default now())` y `evaluar_frescura(p_ahora timestamptz default now())`, definidoras e idempotentes; pueden asumir que el último `snapshot` aplicado de la comisión y sus `estado_alumno` ya existen. Si el sub-bloque falla, solo se revierte el sub-bloque: la carga queda aplicada, se agrega a `snapshot.resumen.avisos` y a la respuesta el aviso `INDICADORES_NO_ACTUALIZADOS` con el SQLSTATE (nunca el mensaje).
9. **`estado_alumno` cuenta solo actividades incluidas.** Se calcula al momento de la carga con la clasificación vigente. Cuando coordinación reclasifica, los hechos (`resultado`) no cambian y el change 7 recalcula indicadores desde los hechos; `estado_alumno` queda como foto histórica de ese corte. `dias_sin_abrir = floor((fecha_corte − ultimo_acceso_materia) / 1 día)` solo si `acceso_materia = registrado`; con `nunca` o `sin_dato` es nulo.
10. **Resultados ausentes no se tocan.** El contrato exige matriz completa (change 2), pero la función no lo supone: un resultado no informado deja el valor guardado y suma un aviso. Evita borrar o degradar hechos por un snapshot defectuoso.
11. **Historial = estado anterior.** Cada cambio guarda lo que había (con `vigente_desde` y `vigente_hasta`); la primera carga no genera historial. Evita duplicar 90 000 filas al inicio y permite reconstruir la línea de tiempo completa uniendo historial y vigente.
12. **Tiempos.** Objetivo servidor: 25 × 30 en < 300 ms; 500 × 100 en < 5 s (por debajo de los 8 s de `statement_timeout` de `authenticated` en Supabase). Pruebas PGlite con holgura: 2 s y 10 s. Más de ~40 000 resultados por llamada es el límite práctico; la skill sube una comisión por llamada.
13. **Datos personales fuera de mensajes.** Los mensajes de error usan rutas (`/comisiones/0/alumnos/12`) y tipos de problema, nunca valores. `snapshot.errores` guarda lo mismo.
14. **Migraciones.** `20261202000100_ingesta_funciones_internas.sql` (`_ingesta_forma` y auxiliares, sin `EXECUTE` para nadie), `20261202000200_ingestar_snapshot.sql` (función pública y permisos). Si la función requiere un índice adicional (por ejemplo `inscripcion(comision_id, estado)`), lo agrega en `20261202000050_ingesta_indices.sql`.

### Pruebas (PGlite, arnés del change 3)

- Ayudantes: `registrarCatalogoPara(db, snapshot, {carrera?})` (crea carrera, materia, periodo, campus y dictado a partir de los ejemplos de `contrato/ejemplos/validos/`), `cargarCatalogo` (para el conjunto sintético) y `escalarSnapshot(snapshot, n)` (replica alumnos con identificadores desplazados para las pruebas de volumen).
- Casos: cada ejemplo válido ingesta bien y es idempotente; serie de 4 cortes del conjunto sintético (historial, bajas, reincorporación, `estado_alumno`); un caso por código de error; alcance por rol (tutor propio, tutor ajeno, coordinación de materia, de carrera, lectura, sin perfil); todos los ejemplos inválidos nunca dan `ERROR_INTERNO`; no hay datos personales en `errores`; simultaneidad simulada (dos llamadas en sesiones distintas) y falla inyectada a mitad de la escritura para comprobar el todo o nada; tiempos.

## Risks / Trade-offs

- [Una función grande en PL/pgSQL es difícil de mantener] → funciones internas chicas con nombre claro, cada una cubierta por pruebas; el contrato público no cambia al refactorizar.
- [`statement_timeout` de 8 s en Supabase] → una comisión por llamada; medición con volumen en pruebas; si hiciera falta, la RPC acepta `p_opciones.lote` en un cambio MENOR de la RPC (fuera de v1).
- [Hash declarado por el cliente puede ser falso] → impacto limitado a la comisión del que lo declara; la skill y el contrato verifican el hash antes de subir.
- [Coordinación debe clasificar actividades antes de ver indicadores] → es lo que evita números engañosos; el aviso `sin_clasificar` y la pantalla de administración lo hacen visible. Plantillas de clasificación por materia quedan para v1.1.
- [Un tutor no puede corregir títulos de actividades] → son datos de Moodle; los corrige quien ve el curso completo.
- [Las bajas por ausencia dependen de que el snapshot sea completo] → `PADRON_REDUCIDO` y la matriz completa del contrato.
- [PGlite es monousuario y no prueba bien la concurrencia real] → la prueba de simultaneidad verifica el efecto de idempotencia con dos llamadas seguidas y revisa que el bloqueo asesor se tome; el comportamiento bajo carga real se valida en el chequeo manual de la guía (change 13).

## Supuestos

- La skill sube un snapshot por comisión y espera la respuesta antes de subir el siguiente.
- `version_rpc` vale 1 y sube solo si cambia la forma de la respuesta.
- Las comisiones en estado `cerrada` siguen aceptando cargas y no se reabren.
- Se acepta un fallo de registro de rechazos duplicados (un reintento fallido deja otra fila `rechazado`); el volumen es insignificante.
- Las versiones soportadas son `1.0` (lista fija en la función, ampliable con una migración).
- Un alumno que está en dos comisiones del mismo documento se procesa una vez por comisión.
- Los hechos de comisiones dadas de baja de Moodle (grupo borrado) quedan en la base sin cambios.
- La clave `anon` no puede llamar a la RPC; solo `authenticated`.
