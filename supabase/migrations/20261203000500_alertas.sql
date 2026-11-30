-- Change 7 (indicadores-y-alertas): alertas automáticas.
--
-- Una sola función, `calculo.sincronizar_alerta`, aplica la máquina de estados a todos los tipos:
-- abre sin duplicar, actualiza sin pisar lo que coordinación decidió y cierra sola solo lo que nadie
-- gestionó. Las funciones de cálculo NUNCA tocan `responsable_id` ni `notas`, y solo cambian
-- `estado` en dos casos: `abierta` → `resuelta` (cierre automático) y `descartada` → `abierta`
-- (escalamiento de aviso a crítica). `detalle` lleva solo recuentos, claves de actividad y banderas.
--
-- Todas las comparaciones con un umbral son numéricas exactas (numeric), inclusivas donde la spec
-- dice «desde» (deserción, entrega baja, saturación) y estrictas donde dice «supera» (frescura,
-- corrección).

-- Sincroniza una condición con su alerta. `p_nivel` nulo significa «la condición no se cumple».
-- L es la fila más reciente con esa clave (por `abierta_en`; ante un empate, la viva).
--
--   se cumple, L no existe o `resuelta`                      → insertar `abierta`
--   se cumple, L `abierta` / `en_revision`                   → actualizar valores (estado y gestión intactos)
--   se cumple, L `descartada` con condición vigente          → actualizar valores; de aviso a crítica pasa a `abierta`
--   se cumple, L `descartada` sin condición vigente          → insertar `abierta` nueva
--   no se cumple, L `abierta` sin responsable ni notas       → `resuelta`, cierre automático
--   no se cumple, L `abierta` gestionada / `en_revision` / `descartada` → solo `condicion_vigente = false`
--   no se cumple, L `resuelta` o inexistente                 → nada
CREATE OR REPLACE FUNCTION calculo.sincronizar_alerta(
  p_clave text, p_tipo text, p_ambito text, p_ambito_id uuid,
  p_nivel text, p_valor numeric, p_umbral numeric, p_detalle jsonb, p_ahora timestamptz)
RETURNS void
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_l public.alerta%ROWTYPE;
BEGIN
  SELECT * INTO v_l
    FROM public.alerta
   WHERE clave = p_clave
   ORDER BY abierta_en DESC, (estado IN ('abierta', 'en_revision')) DESC, id
   LIMIT 1
     FOR UPDATE;

  IF p_nivel IS NOT NULL THEN
    IF NOT FOUND OR v_l.estado = 'resuelta' OR (v_l.estado = 'descartada' AND NOT v_l.condicion_vigente) THEN
      INSERT INTO public.alerta
        (clave, tipo, nivel, ambito, ambito_id, valor, umbral, estado, abierta_en, detalle, condicion_vigente, evaluada_en)
      VALUES
        (p_clave, p_tipo, p_nivel, p_ambito, p_ambito_id, p_valor, p_umbral, 'abierta', p_ahora, p_detalle, true, p_ahora);
    ELSIF v_l.estado IN ('abierta', 'en_revision') THEN
      UPDATE public.alerta
         SET nivel = p_nivel, valor = p_valor, umbral = p_umbral, detalle = p_detalle,
             evaluada_en = p_ahora, condicion_vigente = true
       WHERE id = v_l.id;
    ELSIF v_l.nivel = 'aviso' AND p_nivel = 'critica' THEN
      -- Descartada que se agrava: vuelve a abrirse.
      UPDATE public.alerta
         SET nivel = p_nivel, valor = p_valor, umbral = p_umbral, detalle = p_detalle,
             evaluada_en = p_ahora, estado = 'abierta', cerrada_en = NULL, cerrada_automaticamente = false
       WHERE id = v_l.id;
    ELSE
      UPDATE public.alerta
         SET nivel = p_nivel, valor = p_valor, umbral = p_umbral, detalle = p_detalle, evaluada_en = p_ahora
       WHERE id = v_l.id;
    END IF;
  ELSIF FOUND THEN
    IF v_l.estado = 'abierta' AND v_l.responsable_id IS NULL AND coalesce(btrim(v_l.notas), '') = '' THEN
      UPDATE public.alerta
         SET estado = 'resuelta', cerrada_en = p_ahora, cerrada_automaticamente = true,
             condicion_vigente = false, evaluada_en = p_ahora
       WHERE id = v_l.id;
    ELSIF v_l.estado IN ('abierta', 'en_revision', 'descartada') THEN
      UPDATE public.alerta
         SET condicion_vigente = false, evaluada_en = p_ahora
       WHERE id = v_l.id;
    END IF;
  END IF;
END;
$$;

-- Deserción de un ámbito (comisión, dictado o carrera): `aviso` desde `desercion_aviso` de la base
-- inicial, `critica` desde `desercion_critica`; ambos inclusivos y con aritmética exacta.
CREATE OR REPLACE FUNCTION calculo.alerta_desercion(
  p_ambito text, p_ambito_id uuid, p_vigente boolean, p_base integer, p_desertores integer,
  p_bajas integer, p_inactivos integer, p_tardia boolean, p_u jsonb, p_ahora timestamptz)
RETURNS void
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_aviso numeric := (p_u ->> 'desercion_aviso')::numeric;
  v_critica numeric := (p_u ->> 'desercion_critica')::numeric;
  v_nivel text;
  v_umbral numeric;
BEGIN
  IF p_vigente AND coalesce(p_base, 0) > 0 AND p_desertores > 0 THEN
    IF p_desertores >= v_critica * p_base THEN
      v_nivel := 'critica'; v_umbral := v_critica;
    ELSIF p_desertores >= v_aviso * p_base THEN
      v_nivel := 'aviso'; v_umbral := v_aviso;
    END IF;
  END IF;
  PERFORM calculo.sincronizar_alerta(
    'desercion:' || p_ambito || ':' || p_ambito_id, 'desercion', p_ambito, p_ambito_id, v_nivel,
    CASE WHEN coalesce(p_base, 0) > 0 THEN p_desertores::numeric / p_base END, v_umbral,
    jsonb_build_object('base', p_base, 'desertores', p_desertores, 'bajas', p_bajas,
                       'inactivos', p_inactivos, 'base_tardia', p_tardia),
    p_ahora);
END;
$$;

-- Datos sin frescura de una comisión. Con carga: supera `frescura_aviso_dias` (aviso) o
-- `frescura_critica_dias` (crítica). Sin ninguna carga: una vez transcurridos esos días desde el
-- inicio del periodo (valor nulo y detalle `{"nunca": true}`). Una comisión o dictado cerrado no
-- cumple la condición.
CREATE OR REPLACE FUNCTION calculo.alerta_frescura(p_comision uuid, p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_dictado uuid;
  v_vigente boolean;
  v_inicio timestamptz;
  v_corte timestamptz;
  v_u jsonb;
  v_aviso numeric;
  v_critica numeric;
  v_horas numeric;
  v_dias numeric;
  v_nivel text;
  v_umbral numeric;
  v_valor numeric;
  v_nunca boolean;
BEGIN
  SELECT c.dictado_id, (c.estado = 'activa' AND d.estado = 'activo'), calculo.inicio_ts(p.inicio)
    INTO v_dictado, v_vigente, v_inicio
    FROM public.comision c
    JOIN public.dictado d ON d.id = c.dictado_id
    JOIN public.periodo p ON p.id = d.periodo_id
   WHERE c.id = p_comision;
  IF v_dictado IS NULL THEN
    RETURN;
  END IF;
  v_u := calculo.umbrales(v_dictado);
  v_aviso := (v_u ->> 'frescura_aviso_dias')::numeric;
  v_critica := (v_u ->> 'frescura_critica_dias')::numeric;
  SELECT u.fecha_corte INTO v_corte FROM calculo.ultimo_snapshot(p_comision) u;
  v_nunca := v_corte IS NULL;

  IF v_vigente THEN
    IF NOT v_nunca THEN
      v_horas := greatest(0, extract(epoch FROM (p_ahora - v_corte)) / 3600);
      v_valor := v_horas / 24;
      IF v_horas > v_critica * 24 THEN
        v_nivel := 'critica'; v_umbral := v_critica;
      ELSIF v_horas > v_aviso * 24 THEN
        v_nivel := 'aviso'; v_umbral := v_aviso;
      END IF;
    ELSE
      v_dias := extract(epoch FROM (p_ahora - v_inicio)) / 86400;
      IF v_dias >= v_critica THEN
        v_nivel := 'critica'; v_umbral := v_critica;
      ELSIF v_dias >= v_aviso THEN
        v_nivel := 'aviso'; v_umbral := v_aviso;
      END IF;
    END IF;
  END IF;
  PERFORM calculo.sincronizar_alerta(
    'sin_datos_frescos:comision:' || p_comision, 'sin_datos_frescos', 'comision', p_comision, v_nivel,
    v_valor, v_umbral, jsonb_build_object('nunca', v_nunca), p_ahora);
END;
$$;

-- Todas las alertas de una comisión a partir de su última fila de `indicador_comision`: deserción,
-- datos sin frescura, corrección demorada, entrega baja y saturación. Sin fila (o con la comisión o
-- el dictado cerrados) ninguna condición se cumple y las alertas vivas se cierran con las mismas
-- reglas del cierre automático.
CREATE OR REPLACE FUNCTION calculo.alertas_de_comision(p_comision uuid, p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_dictado uuid;
  v_vigente boolean;
  v_u jsonb;
  v_i public.indicador_comision%ROWTYPE;
  v_tiene boolean;
  v_nivel text;
  v_umbral numeric;
  v_aviso numeric;
  v_critica numeric;
  v_matriculados integer;
  v_claves text[] := '{}';
  v_fila record;
  v_proporcion_aviso numeric;
  v_proporcion_critica numeric;
BEGIN
  SELECT c.dictado_id, (c.estado = 'activa' AND d.estado = 'activo')
    INTO v_dictado, v_vigente
    FROM public.comision c
    JOIN public.dictado d ON d.id = c.dictado_id
   WHERE c.id = p_comision;
  IF v_dictado IS NULL THEN
    RETURN;
  END IF;
  v_u := calculo.umbrales(v_dictado);
  SELECT * INTO v_i FROM public.indicador_comision WHERE comision_id = p_comision ORDER BY fecha DESC LIMIT 1;
  v_tiene := FOUND AND v_i.fecha_corte IS NOT NULL;
  v_vigente := v_vigente AND v_tiene;

  -- Deserción.
  PERFORM calculo.alerta_desercion(
    'comision', p_comision, v_vigente, v_i.base_inicial, v_i.desertores, v_i.bajas, v_i.inactivos,
    coalesce(v_i.base_tardia, false), v_u, p_ahora);

  -- Datos sin frescura (no depende de que haya fila).
  PERFORM calculo.alerta_frescura(p_comision, p_ahora);

  -- Corrección demorada: la espera máxima SUPERA el umbral.
  v_nivel := NULL; v_umbral := NULL;
  IF v_vigente AND v_i.espera_max_dias IS NOT NULL THEN
    v_aviso := (v_u ->> 'correccion_aviso_dias')::numeric;
    v_critica := (v_u ->> 'correccion_critica_dias')::numeric;
    IF v_i.espera_max_dias > v_critica THEN
      v_nivel := 'critica'; v_umbral := v_critica;
    ELSIF v_i.espera_max_dias > v_aviso THEN
      v_nivel := 'aviso'; v_umbral := v_aviso;
    END IF;
  END IF;
  PERFORM calculo.sincronizar_alerta(
    'correccion_demorada:comision:' || p_comision, 'correccion_demorada', 'comision', p_comision, v_nivel,
    v_i.espera_max_dias, v_umbral, jsonb_build_object('pendientes', v_i.correccion_pendiente), p_ahora);

  -- Saturación: casi todo el padrón en riesgo suele ser una actividad sin fecha o un dato roto.
  v_nivel := NULL; v_umbral := NULL;
  IF v_vigente AND v_i.matriculados >= (v_u ->> 'saturacion_min_alumnos')::numeric
     AND v_i.en_riesgo >= (v_u ->> 'saturacion_pct')::numeric * v_i.matriculados THEN
    v_nivel := 'aviso'; v_umbral := (v_u ->> 'saturacion_pct')::numeric;
  END IF;
  PERFORM calculo.sincronizar_alerta(
    'saturacion:comision:' || p_comision, 'saturacion', 'comision', p_comision, v_nivel,
    CASE WHEN coalesce(v_i.matriculados, 0) > 0 THEN v_i.en_riesgo::numeric / v_i.matriculados END, v_umbral,
    jsonb_build_object('matriculados', v_i.matriculados, 'en_riesgo', v_i.en_riesgo), p_ahora);

  -- Entrega baja: una alerta por tarea que vence dentro de `entrega_baja_dias_previos` días.
  IF v_vigente THEN
    v_matriculados := v_i.matriculados;
    v_proporcion_aviso := (v_u ->> 'entrega_baja_pct')::numeric;
    v_proporcion_critica := (v_u ->> 'entrega_baja_critica_pct')::numeric;
    FOR v_fila IN
      SELECT a.id AS actividad_id,
             calculo.dias_entre(a.vence, v_i.fecha_corte) AS dias_para_vencer,
             (SELECT count(*)
                FROM public.resultado r
                JOIN public.inscripcion i ON i.id = r.inscripcion_id AND i.estado = 'activa'
               WHERE r.actividad_id = a.id AND r.comision_id = p_comision AND r.entrega = 'entregada') AS entregaron
        FROM public.actividad a
       WHERE a.dictado_id = v_dictado AND a.modulo = 'assign' AND a.incluida AND a.visible
         AND a.vence > v_i.fecha_corte
         AND a.vence <= v_i.fecha_corte + ((v_u ->> 'entrega_baja_dias_previos')::float8 * interval '1 day')
       ORDER BY a.vence, a.id
    LOOP
      v_nivel := NULL; v_umbral := NULL;
      IF v_matriculados > 0 THEN
        IF v_fila.entregaron < v_proporcion_critica * v_matriculados THEN
          v_nivel := 'critica'; v_umbral := v_proporcion_critica;
        ELSIF v_fila.entregaron < v_proporcion_aviso * v_matriculados THEN
          v_nivel := 'aviso'; v_umbral := v_proporcion_aviso;
        END IF;
      END IF;
      v_claves := array_append(v_claves, 'entrega_baja:comision:' || p_comision || ':' || v_fila.actividad_id);
      PERFORM calculo.sincronizar_alerta(
        'entrega_baja:comision:' || p_comision || ':' || v_fila.actividad_id, 'entrega_baja', 'comision',
        p_comision, v_nivel,
        CASE WHEN v_matriculados > 0 THEN v_fila.entregaron::numeric / v_matriculados END, v_umbral,
        jsonb_build_object('actividad_id', v_fila.actividad_id, 'entregaron', v_fila.entregaron,
                           'matriculados', v_matriculados, 'dias_para_vencer', v_fila.dias_para_vencer),
        p_ahora);
    END LOOP;
  END IF;
  -- Las alertas de entrega baja de tareas que ya no cumplen la ventana (vencieron, se ocultaron,
  -- se desmarcaron) dejan de cumplirse.
  FOR v_fila IN
    SELECT DISTINCT a.clave
      FROM public.alerta a
     WHERE a.tipo = 'entrega_baja' AND a.ambito = 'comision' AND a.ambito_id = p_comision
       AND a.condicion_vigente AND NOT (a.clave = ANY (v_claves))
     ORDER BY a.clave
  LOOP
    PERFORM calculo.sincronizar_alerta(v_fila.clave, 'entrega_baja', 'comision', p_comision, NULL, NULL, NULL, NULL, p_ahora);
  END LOOP;
END;
$$;

-- Deserción del dictado (agregado ponderado de sus comisiones activas) con los umbrales del dictado.
CREATE OR REPLACE FUNCTION calculo.alerta_desercion_dictado(p_dictado uuid, p_fecha date, p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_i public.indicador_dictado%ROWTYPE;
  v_activo boolean;
BEGIN
  SELECT (d.estado = 'activo') INTO v_activo FROM public.dictado d WHERE d.id = p_dictado;
  IF v_activo IS NULL THEN
    RETURN;
  END IF;
  SELECT * INTO v_i FROM public.indicador_dictado WHERE dictado_id = p_dictado AND fecha = p_fecha;
  PERFORM calculo.alerta_desercion(
    'dictado', p_dictado, v_activo AND FOUND, v_i.base_inicial, v_i.desertores, v_i.bajas, v_i.inactivos,
    coalesce(v_i.base_tardia, false), calculo.umbrales(p_dictado), p_ahora);
END;
$$;

-- Deserción de la carrera. Un agregado de varios dictados no tiene umbrales propios: usa los valores
-- por defecto.
CREATE OR REPLACE FUNCTION calculo.alerta_desercion_carrera(p_carrera uuid, p_fecha date, p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_i public.indicador_carrera%ROWTYPE;
BEGIN
  SELECT * INTO v_i FROM public.indicador_carrera WHERE carrera_id = p_carrera AND fecha = p_fecha;
  PERFORM calculo.alerta_desercion(
    'carrera', p_carrera, FOUND, v_i.base_inicial, v_i.desertores, v_i.bajas, v_i.inactivos,
    coalesce(v_i.base_tardia, false), public.umbrales_por_defecto(), p_ahora);
END;
$$;

-- Cierre por baja del ámbito: toda alerta viva de una comisión cerrada (o de una comisión o dictado
-- cuyo dictado está cerrado) se evalúa como condición no cumplida, con las reglas de cierre automático.
CREATE OR REPLACE FUNCTION calculo.cerrar_alertas_de_ambitos_cerrados(p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_fila record;
BEGIN
  FOR v_fila IN
    SELECT DISTINCT a.clave, a.tipo, a.ambito, a.ambito_id
      FROM public.alerta a
     WHERE a.condicion_vigente
       AND a.estado IN ('abierta', 'en_revision', 'descartada')
       AND ((a.ambito = 'comision'
             AND EXISTS (SELECT 1 FROM public.comision c JOIN public.dictado d ON d.id = c.dictado_id
                          WHERE c.id = a.ambito_id AND (c.estado = 'cerrada' OR d.estado = 'cerrado')))
            OR (a.ambito = 'dictado'
                AND EXISTS (SELECT 1 FROM public.dictado d WHERE d.id = a.ambito_id AND d.estado = 'cerrado')))
     ORDER BY a.clave
  LOOP
    PERFORM calculo.sincronizar_alerta(v_fila.clave, v_fila.tipo, v_fila.ambito, v_fila.ambito_id,
                                       NULL, NULL, NULL, NULL, p_ahora);
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION calculo.sincronizar_alerta(text, text, text, uuid, text, numeric, numeric, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.alerta_desercion(text, uuid, boolean, integer, integer, integer, integer, boolean, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.alerta_frescura(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.alertas_de_comision(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.alerta_desercion_dictado(uuid, date, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.alerta_desercion_carrera(uuid, date, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.cerrar_alertas_de_ambitos_cerrados(timestamptz) FROM PUBLIC, anon, authenticated;
