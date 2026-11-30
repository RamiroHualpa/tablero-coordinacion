# Diseño: indicadores-y-alertas

## Contexto

La sección 6 de `docs/arquitectura.md` define los indicadores en prosa. El change 3 ya creó `indicador_comision`, `alerta`, `estado_alumno`, las funciones de alcance (`comisiones_alcanzadas()`, `dictados_alcanzados()`, `carreras_alcanzadas()`, `tiene_capacidad()`, `tiene_alcance()`) y el arnés de PGlite (`supabase/pruebas/arnes.ts`). El change 4 llena `snapshot`, `inscripcion`, `resultado` y `estado_alumno`. Este diseño fija las definiciones exactas y cómo se calculan sin salir de PostgreSQL.

## Decisiones

### 1. Migraciones (prefijo reservado por el change 3: `20261203…`)

| Archivo | Contenido |
|---|---|
| `20261203000100_umbrales.sql` | `umbrales_por_defecto()`, `umbrales_efectivos(uuid)`, `validar_umbrales(jsonb)`, CHECK en `dictado.umbrales` |
| `20261203000200_columnas_de_calculo.sql` | `ALTER TABLE … ADD COLUMN IF NOT EXISTS` en `estado_alumno`, `indicador_comision` y `alerta`; tablas `indicador_dictado` e `indicador_carrera` |
| `20261203000300_clasificacion.sql` | esquema `calculo`; `calculo.clasificar(p_comision, p_ahora)` |
| `20261203000400_indicadores.sql` | `calculo.indicadores_comision`, `calculo.agregar_dictado`, `calculo.agregar_carrera`, `recalcular_indicadores`, `recalcular_indicadores_dictado`, `recalcular_dictado`, `evaluar_frescura` |
| `20261203000500_alertas.sql` | `calculo.sincronizar_alerta` y los evaluadores por tipo |
| `20261203000600_permisos_y_rls.sql` | `REVOKE`/`GRANT` de funciones, RLS y políticas de las dos tablas nuevas, índices |
| `20261203000700_gestionar_alerta.sql` | `gestionar_alerta(uuid, jsonb, text)` y sus permisos |

Todas son idempotentes (`IF NOT EXISTS`, `CREATE OR REPLACE`).

### 2. Columnas agregadas

- `estado_alumno`: `clasificacion` y `motivos` ya existen (nulas) desde el change 3 y este change las completa; agrega `es_activo bool`, `es_en_riesgo bool`, `es_inactivo bool`, `nunca_abrio bool` y `racha_sin_entregar int`. Los accesos (`acceso_materia`, `acceso_campus`) también vienen del change 3 y los llena el change 4.
- `indicador_comision`: `fecha_corte timestamptz`, `sin_dato_acceso int`, `base_inicial int`, `desertores int`, `base_tardia bool`, `entregas_esperadas int`, `entregas_hechas int`.
- `alerta`: `detalle jsonb`, `condicion_vigente bool not null default true`, `evaluada_en timestamptz`, `cerrada_automaticamente bool not null default false`.
- `indicador_dictado(dictado_id, fecha, matriculados, activos, en_riesgo, inactivos, bajas, base_inicial, desertores, tasa_desercion, entregas_esperadas, entregas_hechas, entregas_al_dia, correccion_pendiente, espera_max_dias, frescura_horas, comisiones_con_datos, comisiones_totales, calculado_en, uk(dictado_id, fecha))` e `indicador_carrera` con `carrera_id` y las mismas columnas.

### 3. Esquema `calculo` y permisos

Las funciones internas viven en `calculo` (no expuesto por PostgREST: solo `public` lo está), con `REVOKE ALL ON SCHEMA calculo FROM PUBLIC, anon, authenticated`. Las públicas son `SECURITY DEFINER` con `SET search_path = public, calculo, pg_temp`:

| Función | Quién ejecuta |
|---|---|
| `recalcular_indicadores(p_comision uuid, p_ahora timestamptz default now())` | `service_role` y funciones definidoras (la RPC de ingesta) |
| `recalcular_indicadores_dictado(p_dictado uuid, p_ahora default now())` | ídem |
| `evaluar_frescura(p_ahora default now())` | ídem; también apta para un trabajo programado |
| `recalcular_dictado(p_dictado uuid)` | `authenticated`, con `tiene_capacidad('catalogo_escribir')` y dictado en `dictados_alcanzados()` |
| `gestionar_alerta(p_alerta uuid, p_cambios jsonb, p_nota text default null)` | `authenticated`, con `tiene_capacidad('gestion_escribir')` y alcance sobre el ámbito de la alerta (decisión 7b) |
| `umbrales_efectivos(p_dictado uuid)` | `authenticated` (la interfaz de administración los muestra) |

### 4. Momento y huso

`T` es la `fecha_corte` del snapshot `aplicado` más reciente. La fecha de la fila es `((T at time zone 'UTC') - interval '3 hours')::date`, huso fijo UTC−3: Argentina no tiene horario de verano desde 2009 y así no se depende de la base de zonas horarias de PGlite. Todas las diferencias son en días enteros (`floor(extract(epoch from a - b) / 86400)`).

### 5. Clasificación, en SQL por conjuntos

Una sola consulta con CTE, sin bucles:

1. `ult`: la fila de `estado_alumno` del último snapshot por inscripción activa, con accesos.
2. `venc`: actividades vencidas del dictado (incluida, visible, tipo ∈ `tipos_cadencia`, `vence ≤ T`), con `rn = row_number() over (order by vence desc, cmid desc)`.
3. `res`: producto inscripciones × `venc`, con `entregada = exists(resultado entregada)`.
4. `racha`: por inscripción, el menor `rn` entregado menos 1 (o la cantidad de vencidas si ninguna fue entregada). Es la cantidad de no entregadas desde la más reciente.
5. `ultimas_sin_entrega`: `bool_and(not entregada)` sobre `rn ≤ inactivo_ultimas`.
6. `entrega_reciente`: `exists` de una `entregada_en ≥ T − dias_activo`, y de otra `≥ T − inactivo_dias` para el caso sin vencidas.
7. Banderas finales con la definición de la spec. Se escribe con un único `UPDATE … FROM`.

El producto inscripciones × vencidas es a lo sumo 40 × 40 por comisión: no necesita índices adicionales más allá de los de `resultado(comision_id)` y `resultado(actividad_id)` del change 3.

### 6. Deserción: por qué esa base

Dividir por «matriculados actuales» subestimaría la deserción (los que se fueron ya no están en el denominador); dividir por «matriculados al inicio» sí la mide, como pide la arquitectura. Pero el sistema se adopta con el cuatrimestre empezado: las bajas anteriores al primer snapshot no son visibles. La base es entonces `max(inicio + ventana, primer snapshot)` y `base_tardia = true` lo declara. La interfaz debe mostrar «medida desde la primera carga» cuando es verdadero. Los que ingresan después de `B` se excluyen del numerador y del denominador para que la tasa no suba ni baje por altas tardías.

### 7. Alertas: máquina de estados

`calculo.sincronizar_alerta(clave, tipo, ambito, ambito_id, nivel_o_null, valor, umbral, detalle, ahora)`, una sola función que usan todos los tipos. `L` es la fila más reciente con esa `clave` (por `abierta_en`).

| Condición | `L` | Acción |
|---|---|---|
| se cumple, nivel N | no existe o `resuelta` | insertar `abierta` |
| se cumple | `abierta` / `en_revision` | actualizar `nivel`, `valor`, `umbral`, `detalle`, `evaluada_en`, `condicion_vigente = true` (estado, responsable y notas intactos) |
| se cumple | `descartada` vigente | actualizar valores; si sube de `aviso` a `critica`, pasar a `abierta` |
| se cumple | `descartada` no vigente | insertar `abierta` nueva |
| no se cumple | `abierta` sin responsable ni notas | `resuelta`, `cerrada_en = ahora`, `cerrada_automaticamente`, `condicion_vigente = false` |
| no se cumple | `abierta` gestionada, `en_revision`, `descartada` | solo `condicion_vigente = false` y `evaluada_en` |
| no se cumple | `resuelta` o sin fila | nada |

La unicidad parcial de `clave` del change 3 (solo vivas: `abierta`, `en_revision`) protege contra duplicados aun ante una carrera; el bloqueo `FOR UPDATE` sobre la comisión la evita en la práctica. Las filas `descartada` no están en el índice único: puede haber varias históricas, la lógica usa la más reciente.

Por qué `abierta` con responsable o notas no se cierra sola: asignar un responsable es un acto de gestión. La alerta queda visible con la marca «ya no se cumple» hasta que alguien la resuelve.

### 7b. `gestionar_alerta`: la gestión humana de la máquina de estados

Este change es dueño de la máquina de estados y por eso lo es también de la única vía que el tablero usa para cambiarla. `gestionar_alerta(p_alerta, p_cambios, p_nota)` es `SECURITY DEFINER` con `SET search_path = public, calculo, pg_temp` y `REVOKE` de `public` y `anon`. `p_cambios` es un objeto con las claves opcionales `estado`, `responsable_id` (puede ser `null` para quitarlo) y `notas`; las claves ausentes no se tocan.

1. Identidad y capacidad (`SIN_PERMISO`); luego `SELECT … FOR UPDATE` de la alerta y `tiene_alcance(ambito, ambito_id)`: si no existe o no hay alcance, el mismo código `ALERTA_NO_ENCONTRADA` (no revela ids).
2. `CAMBIO_VACIO` si no hay claves reconocidas; `RESPONSABLE_INVALIDO` si el responsable no está en `perfiles_del_alcance()` o su perfil no está activo.
3. Transición con la tabla de la spec (`TRANSICION_INVALIDA`); resolver o descartar fija `cerrada_en = now()` y `cerrada_automaticamente = false`; reabrir los limpia y vuelve a comprobar la unicidad de la `clave` viva (`ALERTA_VIGENTE_DUPLICADA` en vez de dejar escapar la violación del índice).
4. `UPDATE` de la alerta y `INSERT` en `bitacora`: una entrada con `automatica = true` y texto generado a partir de códigos («Estado: abierta → en_revision», «Responsable asignado», «Notas actualizadas»), sin nombres ni contenido de notas, y, si hay `p_nota`, otra con `automatica = false`. `fecha` es la de Buenos Aires (UTC−3) y `autor_id = id_usuario()`.
5. Responde `{ok: true, alerta: {...}}` con la fila resultante.

Los códigos son valores y no excepciones, como en la ingesta (change 4), para que la interfaz los traduzca. Las funciones de cálculo siguen sin tocar `responsable_id` ni `notas`; la sincronización lee el estado que dejó `gestionar_alerta`. El change 3 no concede escritura directa sobre `alerta`: esta función es el único camino, así que la validación de transiciones y la bitácora siempre se cumplen. Para las acciones en lote del change 10 existe `gestionar_alertas(p_alertas uuid[], p_cambios jsonb, p_nota text default null)`, que aplica el mismo cambio a todas en una sola transacción: si una falla (alcance, transición), no se aplica ninguna y responde `{ok: false, codigo, alerta}` con la primera que falló. Tope: 200 alertas por llamada (`LOTE_DEMASIADO_GRANDE`).

### 8. Frescura sin ingestas

Sin carga nadie ejecuta el cálculo, y justamente ahí hay que avisar. Dos mecanismos: (a) cada ingesta llama a `evaluar_frescura(p_ahora)` para todas las comisiones activas, de modo que una comisión que carga mantiene al día el aviso de las demás; (b) la función es invocable por un trabajo programado o por el flujo semanal de `keepalive.yml` (change 13). En ambos casos la tabla `indicador_comision` conserva solo `frescura_horas` de la última fila; la vista del tablero recalcula la frescura en el navegador con `fecha_corte` para no mostrar un número viejo.

### 9. Pruebas con PGlite

Archivos: `supabase/pruebas/indicadores.test.ts` (umbrales, clasificación, indicadores), `alertas.test.ts` (ciclo de vida) y `indicadores-rls.test.ts`. Un constructor de datos `construirComision({alumnos, actividades, inicio, corte})` inserta con privilegios de dueño, en la comisión del catálogo sintético del change 3, inscripciones, actividades y resultados con fechas relativas a `T`; así cada caso describe en una línea qué alumno está en cuál situación. El reloj se fija con `p_ahora`.

Casos que cruzan umbrales (base 20): 1 desertor (5 %, sin alerta), 2 (10 %, `aviso`, inclusivo), 3 (15 %, `critica`, inclusivo); mezcla de bajas e inactivos; umbral propio del dictado (`desercion_aviso: 0.2` con `desercion_critica: 0.3`); base tardía; alumno ingresado después de `B`. Clasificación: un caso por cada condición de activo, riesgo e inactivo y cada borde (14 y 21 días justos, racha de 2 cortada por una entrega, borrador, `vence` nulo, nunca abrió a 20 y a 25 días del inicio). Agregados: tasa ponderada 7/40. Alertas: apertura única, reevaluación sin duplicar, cierre automático, `en_revision` intacta, `abierta` con responsable intacta, `descartada` suprimida y reabierta al agravarse, recurrencia con otro `id`, frescura a 8 y 15 días y comisión que nunca cargó, corrección demorada a 11 días, entrega baja con vencimiento a 2 y a 10 días, saturación con 19 de 20 y 4 de 4. Seguridad: `authenticated` no ejecuta `recalcular_indicadores`; tutor sin filas en `indicador_dictado`; coordinación de materia sin filas en `indicador_carrera`; `recalcular_dictado` rechaza a un tutor.

Prueba de punta a punta (depende del change 4): cargar con `ingestar_snapshot` los cortes del conjunto sintético `chico` del change 2 y comprobar que los alumnos que `perfiles.json` marca como abandono quedan inactivos en el último corte y los marcados al día no.

## Riesgos

- **Falsos inactivos por datos faltantes**: el contrato distingue `nunca` de `sin_dato`; los alumnos `sin_dato` no se cuentan como activos ni como inactivos y se informan aparte (`sin_dato_acceso`). Si toda una comisión viniera `sin_dato`, quedaría sin activos ni inactivos y con `sin_dato_acceso = matriculados`: una señal visible, sin falsos desertores.
- **Costo de recalcular todas las comisiones por ingesta**: solo se recalcula la comisión cargada; los agregados y la frescura recorren filas de resumen, no hechos.
- **Alertas «en revisión» que nunca se cierran**: la interfaz del change 10 las muestra con la marca de condición no vigente para que coordinación las cierre.

## Supuestos

- **Llamada desde la RPC (change 4)**: `ingestar_snapshot` llama `recalcular_indicadores(comision_id)` y `evaluar_frescura()` (con `p_ahora` por defecto) como último paso de cada comisión aplicada, dentro de un sub-bloque `BEGIN … EXCEPTION`: un fallo del cálculo no revierte la carga (el snapshot queda aplicado) y se registra en `snapshot.resumen.avisos` y en la respuesta como `INDICADORES_NO_ACTUALIZADOS`. Las firmas definitivas son las de la tabla de la decisión 3.
- **`estado_alumno` (change 4)**: se escribe una fila por alumno del snapshot (incluidas las bajas, que reciben `clasificacion = baja`), con `acceso_materia` y `acceso_campus` (`registrado`, `nunca`, `sin_dato`) y las fechas nulas salvo con `registrado`.
- **Bajas (change 4)**: una inscripción pasa a `baja` cuando el alumno desaparece del snapshot o viene con `activo_en_moodle = false`; `primera_vez_visto` es la `fecha_corte` del primer snapshot en que apareció.
- **Contrato (change 2)**: `acceso_materia` y `acceso_campus` distinguen `registrado`, `nunca` y `sin_dato`: `nunca` equivale a «nunca abrió»; `sin_dato` nunca se trata como activo ni como inactivo y queda aparte.
- **Tipos de actividad**: la cadencia depende de que coordinación haya clasificado las actividades (`tipo` ∈ `tp`, `cierre_unidad`). Un dictado sin clasificar no tiene vencidas y, por eso, no tiene alertas de racha ni de entrega al día hasta que se clasifique.
- **`tipo` y `nivel` de `alerta`** no tienen restricción CHECK en el change 3; si la tuvieran, se amplía la lista con los cinco tipos de este change.
- **Huso**: UTC−3 fijo para la fecha de la fila.
- **Capacidad `catalogo_escribir`** existe en `rol_capacidad` (change 3) y la tienen admin y coordinación de carrera.
- **Los umbrales por dictado** los edita el tablero (change 9) y luego llama a `recalcular_dictado`.
- **Las alertas de carrera** (`desercion:carrera:<id>`) las ve quien tenga alcance de carrera (política de `alerta` por `tiene_alcance`); una carrera con un solo dictado duplica la alerta del dictado, y eso es esperado.

### Supuestos tomados al implementar

- **Recuentos por clasificación**: `activos`, `en_riesgo` e `inactivos` cuentan por la columna `clasificacion` (partición: un alumno cuenta una sola vez; el activo que además está en riesgo cuenta en `en_riesgo`). Las banderas `es_activo` y `es_en_riesgo` pueden coexistir en el alumno, pero no se suman dos veces en los indicadores.
- **Validación de pares contra los valores efectivos**: `desercion_aviso: 0.2` (o `0.3`) solo, con la crítica por defecto en 0,15, no pasa el CHECK, como pide el escenario «Aviso mayor que crítica». La spec se corrigió para que sus ejemplos respeten esa regla: sobrescribir un solo umbral usa `{"desercion_aviso": 0.12}` y el recálculo tras cambiar umbrales usa `{"desercion_aviso": 0.2, "desercion_critica": 0.3}`.
- **Núcleo de umbrales sin visibilidad**: el cálculo lee los umbrales con `calculo.umbrales(dictado)`, que combina `umbrales_por_defecto()` con `dictado.umbrales` sin comprobar quién llama (la ingesta de un tutor recalcula el agregado de dictados que no ve). `public.umbrales_efectivos(dictado)` es el mismo valor con la comprobación de `dictados_visibles()` para usuarios autenticados.
- **Seis funciones públicas para `authenticated`**: además de `recalcular_dictado`, `gestionar_alerta`, `gestionar_alertas` y `umbrales_efectivos`, `umbrales_por_defecto()` y `validar_umbrales(jsonb)` son ejecutables por `authenticated` porque la restricción CHECK de `dictado.umbrales` se evalúa con los privilegios de quien actualiza. Las seis son `SECURITY DEFINER` con `search_path` fijo.
- **Códigos de dominio como valores**: `recalcular_dictado` responde `{ok: false, codigo}` (`SIN_PERMISO`, `DICTADO_NO_ENCONTRADO`) en lugar de lanzar una excepción. Las funciones de gestión suman `NO_AUTENTICADO` y `SIN_PERFIL` (los mismos de la ingesta), `ESTADO_INVALIDO`, `NOTAS_INVALIDAS` y `LOTE_VACIO`. Un cambio que no modifica nada (mismo responsable y mismas notas) responde `CAMBIO_VACIO`; pedir el estado en el que ya está la alerta es `TRANSICION_INVALIDA` (solo valen las transiciones de la tabla).
- **Plazos en días enteros**: todo plazo medido contra `T` es un entero de días (`floor`): «14 días justos» es 14 (activo), «más de 21» es 22 o más. Las entregas recientes (`dias_activo`, `inactivo_dias`) usan la misma regla.
- **Frescura**: `valor` y `umbral` de `sin_datos_frescos` están en días (y `indicador_comision.frescura_horas` en horas). La condición es estricta («supera»); la de «nunca cargó» es inclusiva («una vez transcurridos») y escala a `critica` al cumplirse `frescura_critica_dias` desde el inicio del periodo.
- **Columnas extra de los agregados**: `indicador_dictado` e `indicador_carrera` agregan `sin_dato_acceso` y `base_tardia` (verdadero si alguna comisión lo es); `indicador_comision.sin_dato_acceso` es `NOT NULL DEFAULT 0`. Los agregados suman solo comisiones activas (de dictados activos en el caso de la carrera).
- **Alertas de dictado y carrera**: solo la de deserción. Las de carrera usan los umbrales por defecto. En `detalle`, `bajas` e `inactivos` son los de la fila de indicadores (todas las bajas y los inactivos actuales), mientras que `desertores` es el recuento de la base.
- **Deserción sin desertores**: nunca abre alerta aunque el umbral sea 0.
- **Cierre por ámbito cerrado**: `recalcular_indicadores` cierra las alertas de una comisión cerrada y `evaluar_frescura` cierra las de cualquier tipo de comisiones y dictados cerrados, aunque no se recalculen. `evaluar_frescura` también rehace los agregados con su última fecha para que `frescura_horas` no quede viejo.
- **Clasificación**: las inscripciones en baja quedan con las banderas en falso, `racha_sin_entregar` nula y `motivos` vacío; el cálculo completa `dias_sin_abrir` también para `nunca` (días desde el inicio), que la ingesta deja nulo. `motivos` incluye `nunca_abrio` siempre que el acceso a la materia es `nunca` y `sin_abrir_inactivo` solo por la condición de días. Un alumno `sin_dato` sin riesgo queda con `clasificacion` nula.
- **Corrección pendiente**: cuenta los resultados de actividades incluidas de la comisión sin mirar el estado de la inscripción, como dice la spec.
- **Base de la deserción**: `B` y la ventana se miden en instantes (medianoche de Buenos Aires del día `inicio + ventana`); un primer snapshot ese mismo día pero después de la medianoche ya es «tardío».
- **Gestión en lote**: elimina repetidos conservando el orden, bloquea las filas en orden de `id` y procesa en el orden pedido, así que «la primera que falló» es la primera del lote; revierte con un sub-bloque con excepción propia (`AG001`).
- **Pruebas del change 4 ajustadas**: las pruebas que suponían que las funciones de cálculo no existían ahora las quitan dentro de la prueba (`ingesta.hechos.test.ts`) o las reemplazan por falsas (`ingesta.registro.test.ts`); la regla «ninguna columna de condición derivada» de la ingesta exceptúa `es_en_riesgo`, que escribe este change. El caso con la RPC y las funciones reales está en `indicadores.integracion.test.ts`.
- **Clasificación de abandono en el conjunto sintético**: los alumnos de perfil abandono con `acceso_materia = sin_dato` (hay uno en `chico`) no pueden ser inactivos por la regla de la spec; la prueba de punta a punta los verifica aparte.
