-- Change 7 (indicadores-y-alertas): indicadores por comisión, agregados ponderados y las funciones
-- públicas de recálculo.
--
-- `recalcular_indicadores(comision)` lo invoca `ingestar_snapshot` al terminar cada carga:
-- clasifica a los alumnos, escribe la fila de `indicador_comision`, actualiza los agregados del
-- dictado y de la carrera y sincroniza las alertas (migración 20261203000500). Todo el cálculo es
-- por conjuntos y se hace con `p_ahora` como reloj (las pruebas lo fijan). Los recálculos no tocan
-- los hechos: solo escriben `estado_alumno` (clasificación), las tablas de indicadores y `alerta`.

-- Fila de `indicador_comision` de la comisión para el último snapshot aplicado. Devuelve la fecha de
-- la fila o nulo si no hay snapshot. Supone la comisión ya bloqueada y clasificada.
CREATE OR REPLACE FUNCTION calculo.indicadores_comision(p_comision uuid, p_ahora timestamptz DEFAULT now())
RETURNS date
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_snap_id uuid;
  v_corte timestamptz;
  v_primero timestamptz;
  v_dictado uuid;
  v_inicio timestamptz;
  v_u jsonb;
  v_tipos text[];
  v_fin_ventana timestamptz;
  v_base_hasta timestamptz;
  v_tardia boolean;
  v_fecha date;
  v_matriculados integer;
  v_bajas integer;
  v_activos integer;
  v_riesgo integer;
  v_inactivos integer;
  v_sin_dato integer;
  v_base integer;
  v_desertores integer;
  v_vencidas integer;
  v_esperadas integer;
  v_hechas integer;
  v_pendientes integer;
  v_espera numeric;
BEGIN
  SELECT u.id, u.fecha_corte INTO v_snap_id, v_corte FROM calculo.ultimo_snapshot(p_comision) u;
  IF v_snap_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT min(s.fecha_corte) INTO v_primero
    FROM public.snapshot s WHERE s.comision_id = p_comision AND s.estado = 'aplicado';
  SELECT c.dictado_id, calculo.inicio_ts(p.inicio)
    INTO v_dictado, v_inicio
    FROM public.comision c
    JOIN public.dictado d ON d.id = c.dictado_id
    JOIN public.periodo p ON p.id = d.periodo_id
   WHERE c.id = p_comision;
  v_u := calculo.umbrales(v_dictado);
  v_tipos := ARRAY(SELECT jsonb_array_elements_text(v_u -> 'tipos_cadencia'));

  -- Base de la deserción: los inscriptos vistos hasta B = max(inicio + ventana, primer snapshot).
  v_fin_ventana := v_inicio + ((v_u ->> 'ventana_matricula_inicial_dias')::float8 * interval '1 day');
  v_base_hasta := greatest(v_fin_ventana, v_primero);
  v_tardia := v_primero > v_fin_ventana;
  v_fecha := calculo.dia_local(v_corte);

  SELECT count(*) FILTER (WHERE i.estado = 'activa'),
         count(*) FILTER (WHERE i.estado = 'baja'),
         count(*) FILTER (WHERE i.estado = 'activa' AND e.clasificacion = 'activo'),
         count(*) FILTER (WHERE i.estado = 'activa' AND e.clasificacion = 'en_riesgo'),
         count(*) FILTER (WHERE i.estado = 'activa' AND e.clasificacion = 'inactivo'),
         count(*) FILTER (WHERE i.estado = 'activa' AND e.acceso_materia = 'sin_dato'),
         count(*) FILTER (WHERE i.primera_vez_visto <= v_base_hasta),
         count(*) FILTER (WHERE i.primera_vez_visto <= v_base_hasta
                            AND (i.estado = 'baja' OR e.clasificacion = 'inactivo'))
    INTO v_matriculados, v_bajas, v_activos, v_riesgo, v_inactivos, v_sin_dato, v_base, v_desertores
    FROM public.inscripcion i
    LEFT JOIN public.estado_alumno e ON e.inscripcion_id = i.id AND e.snapshot_id = v_snap_id
   WHERE i.comision_id = p_comision;

  SELECT count(*) INTO v_vencidas FROM calculo.vencidas(v_dictado, v_corte, v_tipos);
  v_esperadas := v_matriculados * v_vencidas;
  SELECT count(*) INTO v_hechas
    FROM public.resultado r
    JOIN public.inscripcion i ON i.id = r.inscripcion_id AND i.estado = 'activa'
    JOIN calculo.vencidas(v_dictado, v_corte, v_tipos) v ON v.actividad_id = r.actividad_id
   WHERE r.comision_id = p_comision AND r.entrega = 'entregada';

  SELECT count(*),
         max(round(greatest(0, extract(epoch FROM (v_corte - r.entregada_en))) / 86400.0, 1))
           FILTER (WHERE r.entregada_en IS NOT NULL)
    INTO v_pendientes, v_espera
    FROM public.resultado r
    JOIN public.actividad a ON a.id = r.actividad_id AND a.incluida
   WHERE r.comision_id = p_comision AND r.entrega = 'entregada' AND r.correccion = 'pendiente';

  INSERT INTO public.indicador_comision AS ic
    (comision_id, fecha, snapshot_id, fecha_corte, matriculados, activos, en_riesgo, inactivos, bajas,
     sin_dato_acceso, base_inicial, desertores, base_tardia, tasa_desercion, entregas_esperadas,
     entregas_hechas, entregas_al_dia, correccion_pendiente, espera_max_dias, frescura_horas, calculado_en)
  VALUES
    (p_comision, v_fecha, v_snap_id, v_corte, v_matriculados, v_activos, v_riesgo, v_inactivos, v_bajas,
     v_sin_dato, v_base, v_desertores, v_tardia,
     CASE WHEN v_base > 0 THEN v_desertores::numeric / v_base END,
     v_esperadas, v_hechas,
     CASE WHEN v_esperadas > 0 THEN v_hechas::numeric / v_esperadas END,
     v_pendientes, v_espera,
     greatest(0, round(extract(epoch FROM (p_ahora - v_corte)) / 3600, 2)), p_ahora)
  ON CONFLICT (comision_id, fecha) DO UPDATE
    SET snapshot_id = EXCLUDED.snapshot_id, fecha_corte = EXCLUDED.fecha_corte,
        matriculados = EXCLUDED.matriculados, activos = EXCLUDED.activos, en_riesgo = EXCLUDED.en_riesgo,
        inactivos = EXCLUDED.inactivos, bajas = EXCLUDED.bajas, sin_dato_acceso = EXCLUDED.sin_dato_acceso,
        base_inicial = EXCLUDED.base_inicial, desertores = EXCLUDED.desertores, base_tardia = EXCLUDED.base_tardia,
        tasa_desercion = EXCLUDED.tasa_desercion, entregas_esperadas = EXCLUDED.entregas_esperadas,
        entregas_hechas = EXCLUDED.entregas_hechas, entregas_al_dia = EXCLUDED.entregas_al_dia,
        correccion_pendiente = EXCLUDED.correccion_pendiente, espera_max_dias = EXCLUDED.espera_max_dias,
        frescura_horas = EXCLUDED.frescura_horas, calculado_en = EXCLUDED.calculado_en;
  RETURN v_fecha;
END;
$$;

-- Suma las últimas filas de `indicador_comision` (fecha menor o igual a `p_fecha`) de las comisiones
-- dadas. Las tasas se calculan sobre las sumas, nunca promediando tasas.
CREATE OR REPLACE FUNCTION calculo.resumen_comisiones(p_comisiones uuid[], p_fecha date)
RETURNS TABLE (
  matriculados integer, activos integer, en_riesgo integer, inactivos integer, bajas integer,
  sin_dato_acceso integer, base_inicial integer, desertores integer, base_tardia boolean,
  tasa_desercion numeric, entregas_esperadas integer, entregas_hechas integer, entregas_al_dia numeric,
  correccion_pendiente integer, espera_max_dias numeric, frescura_horas numeric,
  comisiones_con_datos integer, comisiones_totales integer)
LANGUAGE sql
STABLE
SET search_path = public, calculo, pg_temp
AS $$
  WITH ult AS (
    SELECT DISTINCT ON (i.comision_id) i.*
      FROM public.indicador_comision i
     WHERE i.comision_id = ANY (p_comisiones) AND i.fecha <= p_fecha
     ORDER BY i.comision_id, i.fecha DESC
  )
  SELECT coalesce(sum(u.matriculados), 0)::integer,
         coalesce(sum(u.activos), 0)::integer,
         coalesce(sum(u.en_riesgo), 0)::integer,
         coalesce(sum(u.inactivos), 0)::integer,
         coalesce(sum(u.bajas), 0)::integer,
         coalesce(sum(u.sin_dato_acceso), 0)::integer,
         coalesce(sum(u.base_inicial), 0)::integer,
         coalesce(sum(u.desertores), 0)::integer,
         coalesce(bool_or(u.base_tardia), false),
         CASE WHEN coalesce(sum(u.base_inicial), 0) > 0 THEN sum(u.desertores)::numeric / sum(u.base_inicial) END,
         coalesce(sum(u.entregas_esperadas), 0)::integer,
         coalesce(sum(u.entregas_hechas), 0)::integer,
         CASE WHEN coalesce(sum(u.entregas_esperadas), 0) > 0 THEN sum(u.entregas_hechas)::numeric / sum(u.entregas_esperadas) END,
         coalesce(sum(u.correccion_pendiente), 0)::integer,
         max(u.espera_max_dias),
         max(u.frescura_horas),
         count(*)::integer,
         coalesce(cardinality(p_comisiones), 0)
    FROM ult u
$$;

-- Agregado del dictado para `p_fecha`: sus comisiones activas.
CREATE OR REPLACE FUNCTION calculo.agregar_dictado(p_dictado uuid, p_fecha date, p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE sql
SET search_path = public, calculo, pg_temp
AS $$
  INSERT INTO public.indicador_dictado
    (dictado_id, fecha, matriculados, activos, en_riesgo, inactivos, bajas, sin_dato_acceso, base_inicial,
     desertores, base_tardia, tasa_desercion, entregas_esperadas, entregas_hechas, entregas_al_dia,
     correccion_pendiente, espera_max_dias, frescura_horas, comisiones_con_datos, comisiones_totales, calculado_en)
  SELECT p_dictado, p_fecha, r.matriculados, r.activos, r.en_riesgo, r.inactivos, r.bajas, r.sin_dato_acceso,
         r.base_inicial, r.desertores, r.base_tardia, r.tasa_desercion, r.entregas_esperadas, r.entregas_hechas,
         r.entregas_al_dia, r.correccion_pendiente, r.espera_max_dias, r.frescura_horas,
         r.comisiones_con_datos, r.comisiones_totales, p_ahora
    FROM calculo.resumen_comisiones(
           ARRAY(SELECT c.id FROM public.comision c WHERE c.dictado_id = p_dictado AND c.estado = 'activa'),
           p_fecha) r
  ON CONFLICT (dictado_id, fecha) DO UPDATE
    SET matriculados = EXCLUDED.matriculados, activos = EXCLUDED.activos, en_riesgo = EXCLUDED.en_riesgo,
        inactivos = EXCLUDED.inactivos, bajas = EXCLUDED.bajas, sin_dato_acceso = EXCLUDED.sin_dato_acceso,
        base_inicial = EXCLUDED.base_inicial, desertores = EXCLUDED.desertores, base_tardia = EXCLUDED.base_tardia,
        tasa_desercion = EXCLUDED.tasa_desercion, entregas_esperadas = EXCLUDED.entregas_esperadas,
        entregas_hechas = EXCLUDED.entregas_hechas, entregas_al_dia = EXCLUDED.entregas_al_dia,
        correccion_pendiente = EXCLUDED.correccion_pendiente, espera_max_dias = EXCLUDED.espera_max_dias,
        frescura_horas = EXCLUDED.frescura_horas, comisiones_con_datos = EXCLUDED.comisiones_con_datos,
        comisiones_totales = EXCLUDED.comisiones_totales, calculado_en = EXCLUDED.calculado_en
$$;

-- Agregado de la carrera para `p_fecha`: las comisiones activas de sus dictados activos.
CREATE OR REPLACE FUNCTION calculo.agregar_carrera(p_carrera uuid, p_fecha date, p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE sql
SET search_path = public, calculo, pg_temp
AS $$
  INSERT INTO public.indicador_carrera
    (carrera_id, fecha, matriculados, activos, en_riesgo, inactivos, bajas, sin_dato_acceso, base_inicial,
     desertores, base_tardia, tasa_desercion, entregas_esperadas, entregas_hechas, entregas_al_dia,
     correccion_pendiente, espera_max_dias, frescura_horas, comisiones_con_datos, comisiones_totales, calculado_en)
  SELECT p_carrera, p_fecha, r.matriculados, r.activos, r.en_riesgo, r.inactivos, r.bajas, r.sin_dato_acceso,
         r.base_inicial, r.desertores, r.base_tardia, r.tasa_desercion, r.entregas_esperadas, r.entregas_hechas,
         r.entregas_al_dia, r.correccion_pendiente, r.espera_max_dias, r.frescura_horas,
         r.comisiones_con_datos, r.comisiones_totales, p_ahora
    FROM calculo.resumen_comisiones(
           ARRAY(SELECT c.id
                   FROM public.comision c
                   JOIN public.dictado d ON d.id = c.dictado_id AND d.estado = 'activo'
                   JOIN public.materia m ON m.id = d.materia_id
                  WHERE m.carrera_id = p_carrera AND c.estado = 'activa'),
           p_fecha) r
  ON CONFLICT (carrera_id, fecha) DO UPDATE
    SET matriculados = EXCLUDED.matriculados, activos = EXCLUDED.activos, en_riesgo = EXCLUDED.en_riesgo,
        inactivos = EXCLUDED.inactivos, bajas = EXCLUDED.bajas, sin_dato_acceso = EXCLUDED.sin_dato_acceso,
        base_inicial = EXCLUDED.base_inicial, desertores = EXCLUDED.desertores, base_tardia = EXCLUDED.base_tardia,
        tasa_desercion = EXCLUDED.tasa_desercion, entregas_esperadas = EXCLUDED.entregas_esperadas,
        entregas_hechas = EXCLUDED.entregas_hechas, entregas_al_dia = EXCLUDED.entregas_al_dia,
        correccion_pendiente = EXCLUDED.correccion_pendiente, espera_max_dias = EXCLUDED.espera_max_dias,
        frescura_horas = EXCLUDED.frescura_horas, comisiones_con_datos = EXCLUDED.comisiones_con_datos,
        comisiones_totales = EXCLUDED.comisiones_totales, calculado_en = EXCLUDED.calculado_en
$$;

-- Recalcula una comisión completa. Devuelve nada: los resultados quedan en las tablas.
-- Toma un bloqueo FOR UPDATE sobre la fila de la comisión: dos cargas simultáneas de la misma
-- comisión se ejecutan una detrás de otra. Una comisión inexistente no hace nada.
CREATE OR REPLACE FUNCTION public.recalcular_indicadores(p_comision uuid, p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_dictado uuid;
  v_carrera uuid;
  v_fecha date;
BEGIN
  SELECT c.dictado_id, m.carrera_id
    INTO v_dictado, v_carrera
    FROM public.comision c
    JOIN public.dictado d ON d.id = c.dictado_id
    JOIN public.materia m ON m.id = d.materia_id
   WHERE c.id = p_comision
     FOR UPDATE OF c;
  IF v_dictado IS NULL THEN
    RETURN;
  END IF;
  PERFORM calculo.clasificar(p_comision, p_ahora);
  v_fecha := calculo.indicadores_comision(p_comision, p_ahora);
  IF v_fecha IS NOT NULL THEN
    PERFORM calculo.agregar_dictado(v_dictado, v_fecha, p_ahora);
    PERFORM calculo.agregar_carrera(v_carrera, v_fecha, p_ahora);
  END IF;
  PERFORM calculo.alertas_de_comision(p_comision, p_ahora);
  IF v_fecha IS NOT NULL THEN
    PERFORM calculo.alerta_desercion_dictado(v_dictado, v_fecha, p_ahora);
    PERFORM calculo.alerta_desercion_carrera(v_carrera, v_fecha, p_ahora);
  END IF;
END;
$$;

-- Recalcula todas las comisiones del dictado que ya tienen un snapshot aplicado, y sus agregados
-- y alertas. Es lo que hace falta tras cambiar los umbrales del dictado.
CREATE OR REPLACE FUNCTION public.recalcular_indicadores_dictado(p_dictado uuid, p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_comision uuid;
BEGIN
  FOR v_comision IN
    SELECT c.id FROM public.comision c WHERE c.dictado_id = p_dictado ORDER BY c.id
  LOOP
    PERFORM public.recalcular_indicadores(v_comision, p_ahora);
  END LOOP;
END;
$$;

-- Versión para usuarios autenticados: exige la capacidad `catalogo_escribir` y alcance sobre el
-- dictado (el que usa el tablero tras guardar umbrales). No revela si un dictado ajeno existe.
-- Códigos: SIN_PERMISO, DICTADO_NO_ENCONTRADO.
CREATE OR REPLACE FUNCTION public.recalcular_dictado(p_dictado uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_comisiones integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.perfil_activo() OR NOT public.tiene_capacidad('catalogo_escribir') THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'SIN_PERMISO');
  END IF;
  IF p_dictado IS NULL OR NOT (p_dictado IN (SELECT public.dictados_alcanzados()))
     OR NOT EXISTS (SELECT 1 FROM public.dictado WHERE id = p_dictado) THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'DICTADO_NO_ENCONTRADO');
  END IF;
  PERFORM public.recalcular_indicadores_dictado(p_dictado, now());
  SELECT count(*) INTO v_comisiones FROM public.comision WHERE dictado_id = p_dictado;
  RETURN jsonb_build_object('ok', true, 'comisiones', v_comisiones);
END;
$$;

-- Reevalúa la frescura de todas las comisiones y deja al día `frescura_horas` de la última fila de
-- cada comisión activa y de los agregados. La ejecuta cada ingesta y puede ejecutarla un trabajo
-- programado (change 13): sin cargas nadie recalcula, y justamente ahí hay que avisar.
CREATE OR REPLACE FUNCTION public.evaluar_frescura(p_ahora timestamptz DEFAULT now())
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_comision uuid;
  v_dictado uuid;
  v_carrera uuid;
  v_fecha date;
BEGIN
  -- Frescura de la última fila de cada comisión activa.
  UPDATE public.indicador_comision i
     SET frescura_horas = greatest(0, round(extract(epoch FROM (p_ahora - i.fecha_corte)) / 3600, 2))
    FROM (SELECT DISTINCT ON (x.comision_id) x.id
            FROM public.indicador_comision x
            JOIN public.comision c ON c.id = x.comision_id AND c.estado = 'activa'
           WHERE x.fecha_corte IS NOT NULL
           ORDER BY x.comision_id, x.fecha DESC) ultimas
   WHERE i.id = ultimas.id;

  -- Agregados: se rehacen con la última fecha que tenga cada dictado y cada carrera.
  FOR v_dictado, v_fecha IN
    SELECT c.dictado_id, max(i.fecha)
      FROM public.indicador_comision i
      JOIN public.comision c ON c.id = i.comision_id
      JOIN public.dictado d ON d.id = c.dictado_id AND d.estado = 'activo'
     GROUP BY c.dictado_id
     ORDER BY c.dictado_id
  LOOP
    PERFORM calculo.agregar_dictado(v_dictado, v_fecha, p_ahora);
  END LOOP;
  FOR v_carrera, v_fecha IN
    SELECT m.carrera_id, max(i.fecha)
      FROM public.indicador_comision i
      JOIN public.comision c ON c.id = i.comision_id
      JOIN public.dictado d ON d.id = c.dictado_id AND d.estado = 'activo'
      JOIN public.materia m ON m.id = d.materia_id
     GROUP BY m.carrera_id
     ORDER BY m.carrera_id
  LOOP
    PERFORM calculo.agregar_carrera(v_carrera, v_fecha, p_ahora);
  END LOOP;

  -- Alertas de frescura de todas las comisiones (las cerradas se cierran) y cierre de las alertas
  -- vivas de cualquier tipo cuyo ámbito ya está cerrado.
  FOR v_comision IN SELECT c.id FROM public.comision c ORDER BY c.id LOOP
    PERFORM calculo.alerta_frescura(v_comision, p_ahora);
  END LOOP;
  PERFORM calculo.cerrar_alertas_de_ambitos_cerrados(p_ahora);
END;
$$;

REVOKE ALL ON FUNCTION calculo.indicadores_comision(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.resumen_comisiones(uuid[], date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.agregar_dictado(uuid, date, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.agregar_carrera(uuid, date, timestamptz) FROM PUBLIC, anon, authenticated;
