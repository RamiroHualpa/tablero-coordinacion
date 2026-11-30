## 1. Umbrales

- [x] 1.1 Migración `20261203000100_umbrales.sql`: `umbrales_por_defecto()`, `umbrales_efectivos(uuid)` y `validar_umbrales(jsonb)` (inmutable)
- [x] 1.2 CHECK en `dictado.umbrales` con `cardinality(validar_umbrales(umbrales)) = 0`
- [x] 1.3 Pruebas PGlite: valores por defecto, sobrescritura parcial, clave desconocida, aviso mayor que crítica, número negativo (`indicadores.umbrales.test.ts`; el CHECK exige valores efectivos coherentes, ver Supuestos)

## 2. Columnas y tablas de cálculo

- [x] 2.1 Migración `20261203000200_columnas_de_calculo.sql`: columnas nuevas de `estado_alumno`, `indicador_comision` y `alerta` con `IF NOT EXISTS`
- [x] 2.2 Tablas `indicador_dictado` e `indicador_carrera` con unicidad por ámbito y fecha
- [x] 2.3 Pruebas: la migración se aplica dos veces sin error y sobre el esquema del change 3 (`indicadores.umbrales.test.ts`: dos veces seguidas y sobre las migraciones de los changes 3 y 4)

## 3. Clasificación de alumnos

- [x] 3.1 Esquema `calculo` sin acceso para `anon` y `authenticated`
- [x] 3.2 `calculo.clasificar(p_comision, p_ahora)`: días sin abrir según `acceso_materia` (`registrado`, `nunca` con `nunca_abrio`, `sin_dato` aparte), vencidas, racha, activo, en riesgo, inactivo, motivos y la `clasificacion` única (baja, inactivo, en riesgo, activo, nulo)
- [x] 3.3 Escritura de `clasificacion`, `motivos` y las banderas en `estado_alumno` del último snapshot (incluida `baja` para las inscripciones en baja)
- [x] 3.4 Constructor de datos de prueba `construirComision` con fechas relativas a `T` (`supabase/pruebas/indicadores.ts`)
- [x] 3.5 Pruebas: una por condición y por borde (14 y 21 días justos, racha cortada, borrador, `vence` nulo, nunca abrió a 20 y 25 días, inactivo que entregó reciente, `sin_dato` con y sin entrega reciente, `clasificacion` en cada caso y en baja, sin ranking), y recalcular no modifica los hechos (`indicadores.clasificacion.test.ts`)

## 4. Indicadores y agregados

- [x] 4.1 `recalcular_indicadores`: fila de `indicador_comision` con matriculados, bajas, deserción con base inicial y `base_tardia`, entregas al día, corrección pendiente, espera máxima y frescura; `ON CONFLICT` por comisión y fecha; bloqueo `FOR UPDATE`
- [x] 4.2 Agregados ponderados por dictado y por carrera (solo dictados activos) con `comisiones_con_datos` y `comisiones_totales`
- [x] 4.3 `recalcular_indicadores_dictado`, `recalcular_dictado` (con capacidad y alcance) y `evaluar_frescura`
- [x] 4.4 Pruebas: dos de veinte, base tardía, ingreso posterior a `B`, tasa ponderada 7/40, sin actividades con fecha, tres cuartos al día, espera de once días, dos cargas el mismo día, idempotencia con `p_ahora` fijo (`indicadores.calculo.test.ts`)
- [x] 4.5 Prueba de rendimiento: comisión de 40 por 40 en menos de 1 segundo (`indicadores.rendimiento.test.ts`: 164 ms el primer recálculo de 40 por 40 en esta máquina)

## 5. Alertas

- [x] 5.1 `calculo.sincronizar_alerta` con la máquina de estados del diseño
- [x] 5.2 Evaluadores de `desercion` (comisión, dictado y carrera), `sin_datos_frescos`, `correccion_demorada`, `entrega_baja` y `saturacion`, con niveles por umbral y comparaciones numéricas exactas
- [x] 5.3 Cierre por comisión o dictado cerrado
- [x] 5.3b Migración `20261203000700_gestionar_alerta.sql`: `gestionar_alerta(p_alerta, p_cambios, p_nota)` con permisos, validación de transiciones, unicidad de la clave viva y bitácora en la misma transacción
- [x] 5.3c En la misma migración, `gestionar_alertas(p_alertas uuid[], p_cambios, p_nota)`: todas o ninguna, tope 200 (`LOTE_DEMASIADO_GRANDE`), informa la primera alerta que falló
- [x] 5.4 Pruebas de umbrales (5 %, 10 %, 15 % con base 20), frescura (8, 15 días, nunca cargó), corrección a 11 días, entrega baja a 2 y 10 días, saturación 19 de 20 y 4 de 4, detalle sin datos personales (`indicadores.alertas.test.ts`)
- [x] 5.5 Pruebas de ciclo de vida: apertura única, reevaluación sin duplicar, cierre automático, `en_revision` intacta, `abierta` con responsable intacta, `descartada` suprimida, reabierta al agravarse, recurrencia con otro `id`, que `responsable_id` y `notas` nunca cambian (`indicadores.alertas.test.ts`)

## 6. Permisos y RLS

- [x] 6.1 Migración `20261203000600_permisos_y_rls.sql`: `REVOKE`/`GRANT` de funciones, RLS de `indicador_dictado` e `indicador_carrera` con `dictados_alcanzados()` y `carreras_alcanzadas()`, índices por ámbito y fecha
- [x] 6.2 Pruebas por rol: `authenticated` no ejecuta `recalcular_indicadores`, tutor sin filas de dictado ni carrera, coordinación de materia sin filas de carrera, coordinación de carrera con ambas, `recalcular_dictado` rechaza a un tutor (`indicadores.rls.test.ts`)
- [x] 6.2b Pruebas de `gestionar_alerta`: asignar y pasar a revisión con su entrada automática, cada transición válida e inválida, reabrir con clave viva, `RESPONSABLE_INVALIDO`, `CAMBIO_VACIO`, alerta fuera de alcance, tutor y `lectura` sin permiso, nota humana, y reversión completa si falla la bitácora; `gestionar_alertas` con una alerta fuera de alcance (ninguna cambia) y con 201 alertas; `UPDATE` directo sobre `alerta` rechazado (`indicadores.gestion.test.ts`)
- [x] 6.3 Incluir las dos tablas nuevas y las seis funciones en la prueba de auditoría de tablas del change 3 (`auditoria-de-tablas.test.ts`, matriz y privilegios)

## 7. Integración y cierre

- [x] 7.1 Prueba de punta a punta con `ingestar_snapshot` y los cortes sintéticos del change 2: los perfiles de abandono quedan inactivos y los al día no (`indicadores.integracion.test.ts`; un abandono con `sin_dato` queda aparte, ver Supuestos)
- [x] 7.2 Verificar que la RPC del change 4 llama a `recalcular_indicadores` y `evaluar_frescura` y que un fallo del cálculo no revierte la carga (`indicadores.integracion.test.ts` e `ingesta.registro.test.ts`)
- [x] 7.3 Documentar en `docs/indicadores.md` las definiciones, los umbrales y cómo programar `evaluar_frescura` (`docs/indicadores.md`)
- [x] 7.4 Ejecutar toda la suite de PGlite con `npm test` desde `supabase/` (sin instalar ningún servicio) (766 pruebas en `supabase/`, todas en verde)
