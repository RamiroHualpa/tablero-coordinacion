# Indicadores y alertas

Guía del cálculo de indicadores, la clasificación de alumnos y las alertas automáticas (change 7). Las definiciones salen de la sección 6 de [`arquitectura.md`](arquitectura.md); las specs están en `openspec/changes/indicadores-y-alertas/`. Todo se calcula **en SQL, dentro de la base**, al terminar cada ingesta: el tablero lee los resultados y no los recalcula.

## Cómo se dispara el cálculo

```
ingestar_snapshot ──► recalcular_indicadores(comision)  ──► clasificación de alumnos (estado_alumno)
   (por comisión          │                                  indicador_comision (una fila por comisión y fecha)
    aplicada)             ├─► indicador_dictado / indicador_carrera (agregados ponderados)
                          └─► alertas de la comisión, del dictado y de la carrera
                  └──► evaluar_frescura()  ──► frescura de todas las comisiones y cierre de alertas de ámbitos cerrados
```

Cada llamada va en su propio sub-bloque: si el cálculo falla, la carga queda aplicada y la respuesta de la RPC trae el aviso `INDICADORES_NO_ACTUALIZADOS` (ver [`ingesta.md`](ingesta.md)). El siguiente corte lo corrige, porque el cálculo es idempotente.

- **Momento de referencia `T`**: la `fecha_corte` del último snapshot aplicado de la comisión, no la hora del servidor. Todos los plazos se miden en **días enteros** contra `T`. Una comisión sin snapshot aplicado no tiene clasificación ni indicadores.
- **Fecha de la fila**: el día de Buenos Aires de `T` (UTC−3 fijo; Argentina no tiene horario de verano desde 2009 y así no se depende de la base de zonas horarias). Dos cargas del mismo día dejan una sola fila.
- **Reloj**: el cálculo recibe `p_ahora` (por omisión `now()`) para la frescura, la apertura y el cierre de alertas; las pruebas lo fijan.
- **Sin cambios en los hechos**: el cálculo solo escribe `estado_alumno` (columnas de clasificación), `indicador_comision`, `indicador_dictado`, `indicador_carrera` y `alerta`.

## Umbrales

Los valores por defecto los fija `umbrales_por_defecto()`; `dictado.umbrales` los sobrescribe clave por clave y `umbrales_efectivos(dictado)` devuelve el resultado. Una restricción CHECK de `dictado.umbrales` (`validar_umbrales`) rechaza claves desconocidas, valores que no son números (o `tipos_cadencia` que no es una lista de textos), negativos y pares incoherentes: `desercion_aviso` mayor que `desercion_critica`, `frescura_aviso_dias` mayor que `frescura_critica_dias`, `correccion_aviso_dias` mayor que `correccion_critica_dias` y `entrega_baja_critica_pct` mayor que `entrega_baja_pct`. Los pares se comparan sobre los valores **efectivos**: subir solo el aviso por encima de la crítica por defecto se rechaza; hay que subir los dos.

| Clave | Por defecto | Significado |
|---|---:|---|
| `dias_activo` | 14 | días sin abrir la materia (o sin entregar) que todavía cuentan como activo |
| `riesgo_racha` | 2 | vencidas seguidas sin entregar que ponen en riesgo |
| `riesgo_dias_aula` | 7 | días sin abrir la materia, con campus reciente, que ponen en riesgo |
| `campus_reciente_dias` | 7 | días sin entrar al campus que cuentan como «entra al campus» |
| `riesgo_dias_pendiente` | 14 | días sin abrir con alguna vencida sin entregar que ponen en riesgo |
| `inactivo_dias` | 21 | días sin abrir (más de) que pueden volver inactivo |
| `inactivo_ultimas` | 2 | últimas vencidas que no se entregaron para ser inactivo |
| `inactivo_nunca_abrio_dias` | 21 | días desde el inicio sin abrir nunca la materia |
| `ventana_matricula_inicial_dias` | 21 | días desde el inicio que fijan la base de la deserción |
| `tipos_cadencia` | `["tp","cierre_unidad"]` | tipos de actividad que cuentan como vencidas |
| `desercion_aviso` / `desercion_critica` | 0,10 / 0,15 | umbrales de la alerta de deserción |
| `frescura_aviso_dias` / `frescura_critica_dias` | 7 / 14 | días sin cargar |
| `correccion_aviso_dias` / `correccion_critica_dias` | 10 / 20 | espera máxima de corrección |
| `entrega_baja_pct` / `entrega_baja_critica_pct` | 0,50 / 0,25 | proporción de entregas |
| `entrega_baja_dias_previos` | 3 | ventana previa al vencimiento |
| `saturacion_pct` / `saturacion_min_alumnos` | 0,90 / 8 | saturación |

Cambiar umbrales no recalcula solo: el tablero llama a `recalcular_dictado(dictado)` después de guardarlos.

## Clasificación de alumnos

Se calcula sobre las inscripciones activas del último snapshot y se guarda en las filas de `estado_alumno` de ese snapshot, así que la serie conserva la de cada semana. El tablero **lee** `clasificacion`; no la recalcula.

- **Días sin abrir la materia**: con `acceso_materia = registrado`, `T` menos el último acceso (parte entera). Con `nunca`, `T` menos el inicio del periodo (0 si `T` es anterior) y el alumno queda `nunca_abrio`. Con `sin_dato`, nulo. Los días sin entrar al campus siguen la misma regla y son nulos con `nunca` o `sin_dato`.
- **Actividad vencida**: incluida, visible, de un tipo de `tipos_cadencia`, con `vence` no nulo y menor o igual a `T`. Sin fecha no cuenta (no se puede distinguir «no entregó» de «todavía no vencía»); por eso un dictado sin actividades clasificadas no tiene rachas ni alertas de entrega al día. No entregada es no tener resultado o tener `entrega` distinta de `entregada` (el borrador no cuenta).
- **Racha**: vencidas sin entregar contadas desde la más reciente hacia atrás hasta la primera entregada.
- **Activo** (no inactivo): abrió la materia dentro de `dias_activo`, o entregó algo (cualquier actividad incluida) dentro de `dias_activo`.
- **En riesgo** (no inactivo): racha mayor o igual a `riesgo_racha`; o entró al campus dentro de `campus_reciente_dias` pero hace más de `riesgo_dias_aula` que no abre la materia; o más de `riesgo_dias_pendiente` días sin abrir con al menos una vencida sin entregar.
- **Inactivo**: más de `inactivo_dias` sin abrir y sin entregar ninguna de las últimas `inactivo_ultimas` vencidas (si no hay vencidas, sin ninguna entrega en los últimos `inactivo_dias` días); o nunca abrió pasados `inactivo_nunca_abrio_dias` del inicio.
- **Sin dato de acceso** (`acceso_materia = sin_dato`): nunca activo, inactivo ni `nunca_abrio`, entregue lo que entregue; solo puede estar en riesgo por racha. Cuenta como matriculado y en `sin_dato_acceso`. Evita falsos desertores cuando Moodle no informa los accesos.

`clasificacion` es única: `baja` si la inscripción está en baja, si no `inactivo`, si no `en_riesgo`, si no `activo`, y nulo si no cumple ninguna condición o está sin dato. Un alumno puede ser activo y estar en riesgo a la vez (`es_activo` y `es_en_riesgo` verdaderas, `clasificacion = en_riesgo`). Las banderas `es_activo`, `es_en_riesgo`, `es_inactivo`, `nunca_abrio`, `racha_sin_entregar` y los `motivos` (`racha`, `campus_sin_materia`, `mucho_sin_abrir_con_pendiente`, `sin_abrir_inactivo`, `nunca_abrio`, `sin_dato_acceso`) explican el porqué. **No hay ranking**: la clasificación es un estado con motivos, nunca un número comparable entre personas.

## Indicadores por comisión

`indicador_comision` tiene una fila por `(comision_id, fecha)`:

| Columna | Definición |
|---|---|
| `matriculados` | inscripciones activas |
| `activos`, `en_riesgo`, `inactivos` | recuentos por `clasificacion` (un alumno cuenta una sola vez; el activo que está en riesgo cuenta en `en_riesgo`) |
| `bajas` | inscripciones en `baja` |
| `sin_dato_acceso` | matriculados con `acceso_materia = sin_dato` (no suman a `activos` ni a `inactivos`) |
| `base_inicial` | inscripciones con `primera_vez_visto` hasta `B = max(inicio + ventana, primer snapshot aplicado)` |
| `desertores` | de la base, las que están en baja o activas e inactivas |
| `tasa_desercion` | `desertores / base_inicial` (nulo con base 0) |
| `base_tardia` | verdadero si el primer snapshot es posterior a `inicio + ventana`: la deserción se mide «desde la primera carga» |
| `entregas_esperadas`, `entregas_hechas`, `entregas_al_dia` | matriculados por vencidas, las entregadas entre ellas y su cociente (nulo sin vencidas) |
| `correccion_pendiente`, `espera_max_dias` | resultados de actividades incluidas entregados y pendientes de corrección, y la mayor espera en días con un decimal |
| `frescura_horas`, `fecha_corte`, `snapshot_id` | horas entre `p_ahora` y `T`, y el corte que se calculó |

La base se fija en `B` porque dividir por los matriculados actuales subestimaría la deserción (los que se fueron ya no están en el denominador). Los que ingresan después de `B` quedan fuera del numerador y del denominador. Al adoptar el sistema con el cuatrimestre empezado, las bajas anteriores al primer snapshot no son visibles; `base_tardia` lo declara y la interfaz debe mostrar «medida desde la primera carga».

`indicador_dictado` e `indicador_carrera` (una fila por ámbito y fecha) toman de cada comisión activa su última fila con fecha menor o igual a la del cálculo y **suman los recuentos**; las tasas se calculan sobre las sumas, nunca promediando tasas (base 10 con 1 desertor y base 30 con 6 dan 7 / 40 = 0,175, no 0,15). Registran `comisiones_con_datos` y `comisiones_totales`, la mayor espera y la mayor frescura. La carrera agrega solo dictados activos.

## Alertas

| Tipo | Ámbito | Se abre cuando | Nivel | `valor` / `umbral` |
|---|---|---|---|---|
| `desercion` | comisión, dictado, carrera | `desertores >= desercion_aviso * base_inicial` | `critica` desde `desercion_critica` | tasa / umbral cruzado |
| `sin_datos_frescos` | comisión activa | `frescura` **supera** `frescura_aviso_dias` | `critica` por encima de `frescura_critica_dias` | días / umbral en días; nulo sin cargas |
| `correccion_demorada` | comisión | `espera_max_dias` **supera** `correccion_aviso_dias` | `critica` por encima de `correccion_critica_dias` | días / umbral |
| `entrega_baja` | comisión y actividad | tarea `assign` incluida y visible que vence en los próximos `entrega_baja_dias_previos` días y con proporción de entregas **menor** que `entrega_baja_pct` | `critica` por debajo de `entrega_baja_critica_pct` | proporción / umbral |
| `saturacion` | comisión | al menos `saturacion_min_alumnos` matriculados y `en_riesgo / matriculados >= saturacion_pct` | `aviso` | proporción / umbral |

Las comparaciones son con aritmética numérica exacta (nunca con flotantes): dos desertores de una base de 20 son exactamente el 10 % y abren el aviso. Una comisión que nunca cargó abre `sin_datos_frescos` con valor nulo y detalle `{"nunca": true}` una vez transcurridos `frescura_aviso_dias` días del inicio del periodo (y `critica` pasados `frescura_critica_dias`). La saturación señala una probable actividad sin fecha de entrega o un dato roto, no un problema de los alumnos. Las alertas de carrera usan los umbrales por defecto; una carrera con un solo dictado duplica la alerta del dictado.

La clave es `tipo:ambito:id` (y `:actividad_id` en `entrega_baja`), única entre las alertas vivas. `detalle` lleva solo recuentos, el identificador de la actividad y banderas (`base`, `desertores`, `bajas`, `inactivos`, `base_tardia`; `nunca`; `pendientes`; `entregaron`, `matriculados`, `dias_para_vencer`; `en_riesgo`): **nunca** nombres, identificadores de Moodle ni textos de personas.

### Ciclo de vida

`L` es la alerta más reciente con esa clave. Cada evaluación hace una sola cosa:

| Condición | `L` | Acción |
|---|---|---|
| se cumple | no existe o `resuelta` | abrir una alerta nueva (otro `id`) |
| se cumple | `abierta` o `en_revision` | actualizar nivel, valor, umbral, detalle y `evaluada_en`; estado, responsable y notas intactos |
| se cumple | `descartada` con condición vigente | actualizar los valores; de aviso a crítica vuelve a `abierta` |
| se cumple | `descartada` sin condición vigente | abrir una alerta nueva |
| no se cumple | `abierta` sin responsable ni notas | pasa a `resuelta` (`cerrada_automaticamente`) |
| no se cumple | `abierta` gestionada, `en_revision` o `descartada` | solo `condicion_vigente = false` (la interfaz muestra «la condición ya no se cumple») |
| no se cumple | `resuelta` o ninguna | nada |

El cálculo nunca cambia `responsable_id` ni `notas`. Cuando una comisión o un dictado pasa a cerrado, sus alertas vivas se evalúan como condición no cumplida con estas mismas reglas (en la próxima evaluación de la comisión o en `evaluar_frescura`).

### Gestión humana: `gestionar_alerta` y `gestionar_alertas`

Nadie escribe `alerta` directamente: el tablero usa

```sql
public.gestionar_alerta(p_alerta uuid, p_cambios jsonb, p_nota text DEFAULT NULL) RETURNS jsonb
public.gestionar_alertas(p_alertas uuid[], p_cambios jsonb, p_nota text DEFAULT NULL) RETURNS jsonb
```

`p_cambios` es un objeto con las claves opcionales `estado`, `responsable_id` (`null` lo quita) y `notas`; las ausentes no se tocan. Transiciones permitidas: `abierta` a `en_revision`, `resuelta` o `descartada`; `en_revision` a `abierta`, `resuelta` o `descartada`; `descartada` a `abierta`. Una `resuelta` no cambia de estado (sí admite notas y responsable). Resolver o descartar fija `cerrada_en` y deja `cerrada_automaticamente` en falso; reabrir los limpia.

La respuesta es siempre un objeto: `{ "ok": true, "alerta": {…} }` (en lote, `"alertas": […]`) o `{ "ok": false, "codigo": "…" }` (en lote, además `"alerta": "<id de la primera que falló>"`). Los errores de dominio no son excepciones:

| Código | Cuándo |
|---|---|
| `NO_AUTENTICADO` / `SIN_PERFIL` / `SIN_PERMISO` | sin identidad, sin perfil activo, o rol sin la capacidad `gestion_escribir` (tutor, lectura) |
| `ALERTA_NO_ENCONTRADA` | no existe **o** está fuera del alcance (el mismo código: no revela identificadores) |
| `CAMBIO_VACIO` | `p_cambios` sin claves reconocidas, o que no modifica nada |
| `ESTADO_INVALIDO`, `NOTAS_INVALIDAS` | valor mal formado |
| `RESPONSABLE_INVALIDO` | no es un perfil activo visible para quien llama (`perfiles_del_alcance()`) |
| `TRANSICION_INVALIDA` | la transición no está en la tabla |
| `ALERTA_VIGENTE_DUPLICADA` | reabrir una `descartada` cuando ya hay una `abierta` o `en_revision` con la misma clave |
| `LOTE_VACIO`, `LOTE_DEMASIADO_GRANDE` | lote vacío o de más de 200 alertas |

Cada llamada con cambios inserta en `bitacora`, en la misma transacción, una entrada automática sin datos personales («Estado: abierta → en_revision; Responsable asignado; Notas actualizadas»: códigos, sin nombres ni contenido de notas) y, si `p_nota` tiene texto, otra con `automatica = false`. Si algo falla, nada se escribe. El lote aplica el mismo cambio a todas las alertas o a ninguna.

## Permisos

| Función | Quién la ejecuta |
|---|---|
| `recalcular_indicadores(comision, p_ahora)`, `recalcular_indicadores_dictado(dictado, p_ahora)`, `evaluar_frescura(p_ahora)` | `service_role` y el dueño (la RPC de ingesta). **Nunca** `anon` ni `authenticated` |
| `recalcular_dictado(dictado)` | `authenticated` con la capacidad `catalogo_escribir` y alcance sobre el dictado (`SIN_PERMISO` o `DICTADO_NO_ENCONTRADO` si no) |
| `gestionar_alerta`, `gestionar_alertas` | `authenticated` con `gestion_escribir` y alcance sobre el ámbito de la alerta |
| `umbrales_efectivos(dictado)` | `authenticated`; nulo si el dictado no le es visible |
| `umbrales_por_defecto()`, `validar_umbrales(jsonb)` | `authenticated` (las usa la restricción CHECK) |

Las funciones internas viven en el esquema `calculo`, que no expone PostgREST ni usan `anon` o `authenticated`. Las públicas son `SECURITY DEFINER` con `search_path = public, calculo, pg_temp`. `indicador_comision` se lee con alcance de comisión; `indicador_dictado` con alcance de dictado o carrera; `indicador_carrera` con alcance de carrera. Un tutor no lee agregados de dictado ni de carrera; coordinación de materia no lee agregados de carrera. Nadie escribe estas tablas por la API.

## Cómo programar `evaluar_frescura`

Sin cargas nadie ejecuta el cálculo, y justamente ahí hay que avisar. `evaluar_frescura()` se ejecuta en cada ingesta (así una comisión que carga mantiene al día el aviso de las demás) y se puede llamar además desde un trabajo programado. Programarlo es del change 13; las dos formas previstas:

- **`pg_cron`** (extensión de Supabase, se activa desde el panel): `select cron.schedule('evaluar-frescura', '0 9 * * *', $$select public.evaluar_frescura()$$);`
- **Flujo semanal de `keepalive.yml`**: una llamada HTTP `POST {SUPABASE_URL}/rest/v1/rpc/evaluar_frescura` con la clave `service_role` guardada como secreto del repositorio (nunca en el código).

La tabla `indicador_comision` conserva solo la `frescura_horas` de la última fila; el tablero recalcula la frescura en el navegador con `fecha_corte` para no mostrar un número viejo.

## Pruebas

`supabase/pruebas/indicadores*.test.ts` (PGlite, sin servicios): `indicadores.ts` arma una comisión con fechas relativas a `T` (`construirComision`), y los archivos cubren umbrales y migraciones, clasificación, indicadores y agregados, alertas, gestión, permisos y RLS, la prueba de punta a punta con la RPC de ingesta y los cortes sintéticos, y el rendimiento (`indicadores.rendimiento.test.ts`, comisión de 40 por 40 en menos de 1 segundo). Ver [`supabase/pruebas/README.md`](../supabase/pruebas/README.md).
