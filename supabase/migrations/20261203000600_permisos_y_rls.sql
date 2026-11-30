-- Change 7 (indicadores-y-alertas): permisos de las funciones y RLS de las tablas de agregados.
--
--   * `calculo` y todo lo que contiene queda sin acceso para `anon` y `authenticated`.
--   * `recalcular_indicadores`, `recalcular_indicadores_dictado` y `evaluar_frescura` las ejecutan
--     solo `service_role` y el dueño (la RPC de ingesta, que es SECURITY DEFINER, corre como dueño).
--   * `recalcular_dictado` y `umbrales_efectivos` las ejecuta `authenticated`; la primera exige la
--     capacidad `catalogo_escribir` y alcance sobre el dictado.
--   * `indicador_dictado` e `indicador_carrera` son de solo lectura por alcance y nadie escribe por la API.

REVOKE ALL ON SCHEMA calculo FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA calculo FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.recalcular_indicadores(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recalcular_indicadores_dictado(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.evaluar_frescura(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalcular_indicadores(uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.recalcular_indicadores_dictado(uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.evaluar_frescura(timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.recalcular_dictado(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalcular_dictado(uuid) TO authenticated;

-- Lectura de los agregados. Un tutor (alcance de comisión) no ve agregados de dictado ni de
-- carrera; coordinación de materia (alcance de dictado) ve los de su dictado pero no los de carrera.
GRANT SELECT ON public.indicador_dictado TO authenticated;
GRANT SELECT ON public.indicador_carrera TO authenticated;

DROP POLICY IF EXISTS indicador_dictado_select ON public.indicador_dictado;
CREATE POLICY indicador_dictado_select ON public.indicador_dictado FOR SELECT TO authenticated
  USING (dictado_id IN (SELECT public.dictados_alcanzados()));

DROP POLICY IF EXISTS indicador_carrera_select ON public.indicador_carrera;
CREATE POLICY indicador_carrera_select ON public.indicador_carrera FOR SELECT TO authenticated
  USING (carrera_id IN (SELECT public.carreras_alcanzadas()));

-- Índices por ámbito y fecha (las claves únicas ya cubren (ámbito, fecha); este sirve a «la última»).
CREATE INDEX IF NOT EXISTS indicador_comision_comision_fecha_idx ON public.indicador_comision (comision_id, fecha DESC);
CREATE INDEX IF NOT EXISTS indicador_dictado_fecha_idx ON public.indicador_dictado (dictado_id, fecha DESC);
CREATE INDEX IF NOT EXISTS indicador_carrera_fecha_idx ON public.indicador_carrera (carrera_id, fecha DESC);
CREATE INDEX IF NOT EXISTS alerta_tipo_ambito_idx ON public.alerta (tipo, ambito, ambito_id);
