-- Change 7 (indicadores-y-alertas): umbrales de los indicadores.
--
-- `umbrales_por_defecto()` fija los valores de la spec; `dictado.umbrales` los sobrescribe clave
-- por clave; `validar_umbrales(jsonb)` devuelve la lista de problemas y una restricción CHECK de
-- `dictado.umbrales` exige que esté vacía. Todo el cálculo lee los umbrales por `umbrales_efectivos`
-- (o por su núcleo interno `calculo.umbrales`, que no mira la visibilidad de quien llama).
--
-- Las dos funciones puras son SECURITY DEFINER con search_path fijo y las puede ejecutar
-- `authenticated`: la restricción CHECK se evalúa con los privilegios de quien actualiza el dictado.
-- Idempotente: CREATE OR REPLACE y restricción recreada.

CREATE SCHEMA IF NOT EXISTS calculo;
REVOKE ALL ON SCHEMA calculo FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.umbrales_por_defecto()
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT '{"dias_activo":14,"riesgo_racha":2,"riesgo_dias_aula":7,"campus_reciente_dias":7,
           "riesgo_dias_pendiente":14,"inactivo_dias":21,"inactivo_ultimas":2,"inactivo_nunca_abrio_dias":21,
           "ventana_matricula_inicial_dias":21,"tipos_cadencia":["tp","cierre_unidad"],
           "desercion_aviso":0.10,"desercion_critica":0.15,"frescura_aviso_dias":7,"frescura_critica_dias":14,
           "correccion_aviso_dias":10,"correccion_critica_dias":20,"entrega_baja_pct":0.50,
           "entrega_baja_critica_pct":0.25,"entrega_baja_dias_previos":3,"saturacion_pct":0.90,
           "saturacion_min_alumnos":8}'::jsonb
$$;

COMMENT ON FUNCTION public.umbrales_por_defecto() IS
  'Valores por defecto de los umbrales de indicadores y alertas (change 7).';

-- Devuelve los problemas de un documento de umbrales como códigos de texto; vacío si es válido.
-- Códigos: `no_es_objeto`, `clave_desconocida:<k>`, `no_numerico:<k>`, `negativo:<k>`,
-- `tipos_cadencia_invalido` y `aviso_mayor_que_critica:<par>`. Los pares se comparan sobre los
-- valores efectivos (por defecto sobrescritos por el documento).
CREATE OR REPLACE FUNCTION public.validar_umbrales(p_umbrales jsonb)
RETURNS text[]
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_defecto jsonb := public.umbrales_por_defecto();
  v_efectivo jsonb;
  v_problemas text[] := '{}';
  v_clave text;
  v_valor jsonb;
  v_par text[];
BEGIN
  IF p_umbrales IS NULL OR jsonb_typeof(p_umbrales) <> 'object' THEN
    RETURN ARRAY['no_es_objeto'];
  END IF;
  FOR v_clave, v_valor IN SELECT k, v FROM jsonb_each(p_umbrales) AS t(k, v) ORDER BY k LOOP
    IF NOT v_defecto ? v_clave THEN
      v_problemas := array_append(v_problemas, 'clave_desconocida:' || v_clave);
    ELSIF v_clave = 'tipos_cadencia' THEN
      IF jsonb_typeof(v_valor) <> 'array'
         OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_valor) AS e(x) WHERE jsonb_typeof(e.x) <> 'string') THEN
        v_problemas := array_append(v_problemas, 'tipos_cadencia_invalido');
      END IF;
    ELSIF jsonb_typeof(v_valor) <> 'number' THEN
      v_problemas := array_append(v_problemas, 'no_numerico:' || v_clave);
    ELSIF (v_valor #>> '{}')::numeric < 0 THEN
      v_problemas := array_append(v_problemas, 'negativo:' || v_clave);
    END IF;
  END LOOP;
  IF cardinality(v_problemas) > 0 THEN
    RETURN v_problemas;
  END IF;
  v_efectivo := v_defecto || p_umbrales;
  FOREACH v_par SLICE 1 IN ARRAY ARRAY[
    ARRAY['desercion_aviso', 'desercion_critica'],
    ARRAY['frescura_aviso_dias', 'frescura_critica_dias'],
    ARRAY['correccion_aviso_dias', 'correccion_critica_dias'],
    -- Al revés: la entrega baja es mala cuanto menor es la proporción, así que el umbral crítico
    -- (más bajo) no puede superar al de aviso.
    ARRAY['entrega_baja_critica_pct', 'entrega_baja_pct']
  ] LOOP
    IF (v_efectivo ->> v_par[1])::numeric > (v_efectivo ->> v_par[2])::numeric THEN
      v_problemas := array_append(v_problemas, 'aviso_mayor_que_critica:' || v_par[1] || '>' || v_par[2]);
    END IF;
  END LOOP;
  RETURN v_problemas;
END;
$$;

COMMENT ON FUNCTION public.validar_umbrales(jsonb) IS
  'Lista de problemas de un documento de umbrales (vacía si es válido). La usa el CHECK de dictado.umbrales.';

ALTER TABLE public.dictado DROP CONSTRAINT IF EXISTS dictado_umbrales_validos;
ALTER TABLE public.dictado
  ADD CONSTRAINT dictado_umbrales_validos CHECK (cardinality(public.validar_umbrales(umbrales)) = 0);

-- Núcleo del cálculo: valores por defecto sobrescritos por los del dictado, sin comprobar quién
-- llama (el cálculo corre por cuenta del sistema y debe ver los umbrales de cualquier dictado).
CREATE OR REPLACE FUNCTION calculo.umbrales(p_dictado uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, calculo, pg_temp
AS $$
  SELECT public.umbrales_por_defecto() || coalesce((SELECT d.umbrales FROM public.dictado d WHERE d.id = p_dictado), '{}'::jsonb)
$$;

-- Valores efectivos de un dictado. Un usuario autenticado solo los ve si el dictado le es visible
-- (los mismos que la política de lectura de `dictado`); sin identidad (cálculo del sistema) no hay
-- restricción. Un dictado inexistente o no visible devuelve nulo.
CREATE OR REPLACE FUNCTION public.umbrales_efectivos(p_dictado uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, calculo, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT (p_dictado IN (SELECT public.dictados_visibles())) THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.dictado WHERE id = p_dictado) THEN
    RETURN NULL;
  END IF;
  RETURN calculo.umbrales(p_dictado);
END;
$$;

COMMENT ON FUNCTION public.umbrales_efectivos(uuid) IS
  'Umbrales por defecto sobrescritos con dictado.umbrales; nulo si el dictado no existe o no es visible.';

REVOKE ALL ON FUNCTION public.umbrales_por_defecto() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.validar_umbrales(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.umbrales_efectivos(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION calculo.umbrales(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.umbrales_por_defecto() TO authenticated;
GRANT EXECUTE ON FUNCTION public.validar_umbrales(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.umbrales_efectivos(uuid) TO authenticated;
