-- Change 7 (indicadores-y-alertas): esquema `calculo` y clasificación de alumnos.
--
-- `calculo` no se expone por PostgREST (solo `public` lo está) y no tiene acceso para `anon` ni
-- `authenticated`: lo usan las funciones públicas SECURITY DEFINER. La clasificación es una sola
-- consulta por conjuntos (sin bucles por alumno) sobre el último snapshot aplicado de la comisión.
-- El momento de referencia `T` es la `fecha_corte` de ese snapshot, no la hora del servidor, y todos
-- los plazos se miden en días enteros contra `T`.

CREATE SCHEMA IF NOT EXISTS calculo;
REVOKE ALL ON SCHEMA calculo FROM PUBLIC, anon, authenticated;

-- Día de calendario en Buenos Aires (UTC−3 fijo: Argentina no tiene horario de verano desde 2009 y
-- así no se depende de la base de zonas horarias).
CREATE OR REPLACE FUNCTION calculo.dia_local(p_instante timestamptz)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = pg_temp
AS $$ SELECT ((p_instante AT TIME ZONE 'UTC') - interval '3 hours')::date $$;

-- Medianoche (UTC−3) del día indicado.
CREATE OR REPLACE FUNCTION calculo.inicio_ts(p_dia date)
RETURNS timestamptz
LANGUAGE sql
IMMUTABLE
SET search_path = pg_temp
AS $$ SELECT (p_dia::timestamp + interval '3 hours') AT TIME ZONE 'UTC' $$;

-- Parte entera de `a - b` en días (puede ser negativa si `b` es posterior).
CREATE OR REPLACE FUNCTION calculo.dias_entre(p_a timestamptz, p_b timestamptz)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = pg_temp
AS $$ SELECT floor(extract(epoch FROM (p_a - p_b)) / 86400)::integer $$;

-- Actividades vencidas del dictado en `p_corte`: incluidas, visibles, de un tipo de cadencia, con
-- fecha de entrega. Sin fecha no cuenta (no se distingue «no entregó» de «todavía no vencía»).
-- `rn` ordena de la más reciente (1) a la más antigua.
CREATE OR REPLACE FUNCTION calculo.vencidas(p_dictado uuid, p_corte timestamptz, p_tipos text[])
RETURNS TABLE (actividad_id uuid, rn bigint)
LANGUAGE sql
STABLE
SET search_path = public, calculo, pg_temp
AS $$
  SELECT a.id, row_number() OVER (ORDER BY a.vence DESC, a.cmid DESC)
    FROM public.actividad a
   WHERE a.dictado_id = p_dictado
     AND a.incluida
     AND a.visible
     AND a.vence IS NOT NULL
     AND a.vence <= p_corte
     AND a.tipo = ANY (p_tipos)
$$;

-- Último snapshot aplicado de la comisión (el de fecha de corte más reciente).
CREATE OR REPLACE FUNCTION calculo.ultimo_snapshot(p_comision uuid)
RETURNS TABLE (id uuid, fecha_corte timestamptz)
LANGUAGE sql
STABLE
SET search_path = public, calculo, pg_temp
AS $$
  SELECT s.id, s.fecha_corte
    FROM public.snapshot s
   WHERE s.comision_id = p_comision AND s.estado = 'aplicado'
   ORDER BY s.fecha_corte DESC, s.subido_en DESC, s.id
   LIMIT 1
$$;

-- Clasifica a los alumnos del último snapshot aplicado y guarda el resultado en sus filas de
-- `estado_alumno`. Devuelve el snapshot clasificado o nulo si la comisión no tiene ninguno.
--
-- `p_ahora` no interviene: la clasificación depende solo de los datos y de `T`. Se conserva en la
-- firma para que todas las funciones de cálculo se llamen igual.
--
-- Por alumno (inscripción activa):
--   * días sin abrir: `registrado` → T − último acceso; `nunca` → T − inicio del periodo; `sin_dato` → nulo.
--   * racha: vencidas sin entregar contadas desde la más reciente hasta la primera entregada.
--   * inactivo: más de `inactivo_dias` sin abrir y sin entregar ninguna de las últimas
--     `inactivo_ultimas` vencidas (sin vencidas: sin ninguna entrega en `inactivo_dias`), o nunca
--     abrió pasados `inactivo_nunca_abrio_dias` del inicio.
--   * en riesgo (no inactivo): racha, campus reciente sin abrir la materia, o mucho sin abrir con algo pendiente.
--   * activo (no inactivo): abrió dentro de `dias_activo` o entregó algo dentro de `dias_activo`.
--   * `sin_dato` en el acceso a la materia: nunca activo, inactivo ni `nunca_abrio`; solo puede estar en riesgo por racha.
-- `clasificacion` única: baja > inactivo > en_riesgo > activo > nulo.
CREATE OR REPLACE FUNCTION calculo.clasificar(p_comision uuid, p_ahora timestamptz DEFAULT now())
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_snap_id uuid;
  v_corte timestamptz;
  v_dictado uuid;
  v_inicio timestamptz;
  v_u jsonb;
  v_tipos text[];
BEGIN
  SELECT u.id, u.fecha_corte INTO v_snap_id, v_corte FROM calculo.ultimo_snapshot(p_comision) u;
  IF v_snap_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT c.dictado_id, calculo.inicio_ts(p.inicio)
    INTO v_dictado, v_inicio
    FROM public.comision c
    JOIN public.dictado d ON d.id = c.dictado_id
    JOIN public.periodo p ON p.id = d.periodo_id
   WHERE c.id = p_comision;
  v_u := calculo.umbrales(v_dictado);
  v_tipos := ARRAY(SELECT jsonb_array_elements_text(v_u -> 'tipos_cadencia'));

  WITH u AS (
    SELECT (v_u ->> 'dias_activo')::numeric AS dias_activo,
           (v_u ->> 'riesgo_racha')::numeric AS riesgo_racha,
           (v_u ->> 'riesgo_dias_aula')::numeric AS riesgo_dias_aula,
           (v_u ->> 'campus_reciente_dias')::numeric AS campus_reciente_dias,
           (v_u ->> 'riesgo_dias_pendiente')::numeric AS riesgo_dias_pendiente,
           (v_u ->> 'inactivo_dias')::numeric AS inactivo_dias,
           (v_u ->> 'inactivo_ultimas')::numeric AS inactivo_ultimas,
           (v_u ->> 'inactivo_nunca_abrio_dias')::numeric AS inactivo_nunca_abrio_dias
  ),
  ult AS (
    SELECT e.id AS estado_id, e.inscripcion_id, e.acceso_materia, e.ultimo_acceso_materia,
           e.acceso_campus, e.ultimo_acceso_campus, i.estado AS estado_inscripcion
      FROM public.estado_alumno e
      JOIN public.inscripcion i ON i.id = e.inscripcion_id
     WHERE e.snapshot_id = v_snap_id
  ),
  venc AS (
    SELECT actividad_id, rn FROM calculo.vencidas(v_dictado, v_corte, v_tipos)
  ),
  pares AS (
    SELECT x.inscripcion_id, v.rn, coalesce(r.entrega = 'entregada', false) AS entregada
      FROM ult x
      CROSS JOIN venc v
      LEFT JOIN public.resultado r ON r.inscripcion_id = x.inscripcion_id AND r.actividad_id = v.actividad_id
     WHERE x.estado_inscripcion = 'activa'
  ),
  racha AS (
    SELECT p.inscripcion_id,
           count(*) AS vencidas,
           count(*) FILTER (WHERE NOT p.entregada) AS sin_entregar,
           coalesce(min(p.rn) FILTER (WHERE p.entregada), count(*) + 1) - 1 AS racha,
           bool_and(NOT p.entregada) FILTER (WHERE p.rn <= (SELECT inactivo_ultimas FROM u)) AS ultimas_sin_entrega
      FROM pares p
     GROUP BY p.inscripcion_id
  ),
  entregas AS (
    SELECT r.inscripcion_id, min(calculo.dias_entre(v_corte, r.entregada_en)) AS dias_ultima_entrega
      FROM public.resultado r
      JOIN public.actividad a ON a.id = r.actividad_id AND a.incluida
     WHERE r.comision_id = p_comision AND r.entrega = 'entregada' AND r.entregada_en IS NOT NULL
     GROUP BY r.inscripcion_id
  ),
  base AS (
    SELECT x.estado_id, x.estado_inscripcion, x.acceso_materia,
           CASE x.acceso_materia
             WHEN 'registrado' THEN greatest(0, calculo.dias_entre(v_corte, x.ultimo_acceso_materia))
             WHEN 'nunca' THEN greatest(0, calculo.dias_entre(v_corte, v_inicio))
           END AS dias_materia,
           CASE WHEN x.acceso_campus = 'registrado'
                THEN greatest(0, calculo.dias_entre(v_corte, x.ultimo_acceso_campus)) END AS dias_campus,
           greatest(0, calculo.dias_entre(v_corte, v_inicio)) AS dias_desde_inicio,
           coalesce(r.vencidas, 0) AS vencidas,
           coalesce(r.sin_entregar, 0) AS sin_entregar,
           coalesce(r.racha, 0) AS racha,
           r.ultimas_sin_entrega,
           en.dias_ultima_entrega
      FROM ult x
      LEFT JOIN racha r ON r.inscripcion_id = x.inscripcion_id
      LEFT JOIN entregas en ON en.inscripcion_id = x.inscripcion_id
  ),
  banderas AS (
    SELECT b.*,
           (b.estado_inscripcion = 'activa' AND b.acceso_materia <> 'sin_dato'
            AND b.dias_materia > u.inactivo_dias
            AND CASE WHEN b.vencidas > 0
                     THEN coalesce(b.ultimas_sin_entrega, false)
                     ELSE coalesce(b.dias_ultima_entrega > u.inactivo_dias, true) END) AS inactivo_por_dias,
           (b.estado_inscripcion = 'activa' AND b.acceso_materia = 'nunca'
            AND b.dias_desde_inicio > u.inactivo_nunca_abrio_dias) AS inactivo_por_nunca,
           u.dias_activo, u.riesgo_racha, u.riesgo_dias_aula, u.campus_reciente_dias, u.riesgo_dias_pendiente
      FROM base b CROSS JOIN u
  ),
  estados AS (
    SELECT g.*,
           (g.inactivo_por_dias OR g.inactivo_por_nunca) AS inactivo,
           (g.estado_inscripcion = 'activa'
            AND NOT (g.inactivo_por_dias OR g.inactivo_por_nunca)
            AND g.acceso_materia <> 'sin_dato'
            AND ((g.acceso_materia = 'registrado' AND g.dias_materia <= g.dias_activo)
                 OR coalesce(g.dias_ultima_entrega <= g.dias_activo, false))) AS activo,
           (g.estado_inscripcion = 'activa'
            AND NOT (g.inactivo_por_dias OR g.inactivo_por_nunca)
            AND (g.racha >= g.riesgo_racha
                 OR coalesce(g.dias_campus <= g.campus_reciente_dias AND g.dias_materia > g.riesgo_dias_aula, false)
                 OR coalesce(g.dias_materia > g.riesgo_dias_pendiente AND g.sin_entregar >= 1, false))) AS en_riesgo
      FROM banderas g
  ),
  final AS (
    SELECT s.*,
           array_remove(ARRAY[
             CASE WHEN s.en_riesgo AND s.racha >= s.riesgo_racha THEN 'racha' END,
             CASE WHEN s.en_riesgo AND coalesce(s.dias_campus <= s.campus_reciente_dias AND s.dias_materia > s.riesgo_dias_aula, false)
                  THEN 'campus_sin_materia' END,
             CASE WHEN s.en_riesgo AND coalesce(s.dias_materia > s.riesgo_dias_pendiente AND s.sin_entregar >= 1, false)
                  THEN 'mucho_sin_abrir_con_pendiente' END,
             CASE WHEN s.inactivo_por_dias THEN 'sin_abrir_inactivo' END,
             CASE WHEN s.estado_inscripcion = 'activa' AND s.acceso_materia = 'nunca' THEN 'nunca_abrio' END,
             CASE WHEN s.estado_inscripcion = 'activa' AND s.acceso_materia = 'sin_dato' THEN 'sin_dato_acceso' END
           ], NULL) AS motivos_calculados
      FROM estados s
  )
  UPDATE public.estado_alumno e
     SET clasificacion = CASE WHEN f.estado_inscripcion = 'baja' THEN 'baja'
                              WHEN f.inactivo THEN 'inactivo'
                              WHEN f.en_riesgo THEN 'en_riesgo'
                              WHEN f.activo THEN 'activo' END,
         motivos = f.motivos_calculados,
         es_activo = f.activo,
         es_en_riesgo = f.en_riesgo,
         es_inactivo = f.inactivo,
         nunca_abrio = (f.estado_inscripcion = 'activa' AND f.acceso_materia = 'nunca'),
         racha_sin_entregar = CASE WHEN f.estado_inscripcion = 'activa' THEN f.racha END,
         dias_sin_abrir = CASE WHEN f.estado_inscripcion = 'activa' THEN f.dias_materia ELSE e.dias_sin_abrir END
    FROM final f
   WHERE e.id = f.estado_id;

  RETURN v_snap_id;
END;
$$;

REVOKE ALL ON FUNCTION calculo.dia_local(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.inicio_ts(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.dias_entre(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.vencidas(uuid, timestamptz, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.ultimo_snapshot(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.clasificar(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
