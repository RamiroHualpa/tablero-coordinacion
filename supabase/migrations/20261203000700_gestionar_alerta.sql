-- Change 7 (indicadores-y-alertas): gestión humana de las alertas.
--
-- `gestionar_alerta` es la única vía por la que el tablero cambia el estado, el responsable o las
-- notas de una alerta (el change 3 no concede escritura directa sobre `alerta`). Valida identidad,
-- capacidad, alcance, transición y responsable, y registra la bitácora en la misma transacción: si
-- algo falla, la alerta queda como estaba. Los errores de dominio se devuelven como valores
-- (`{ok: false, codigo}`), no como excepciones, para que la interfaz los traduzca.
--
-- Códigos: NO_AUTENTICADO, SIN_PERFIL, SIN_PERMISO, ALERTA_NO_ENCONTRADA, CAMBIO_VACIO,
-- ESTADO_INVALIDO, RESPONSABLE_INVALIDO, NOTAS_INVALIDAS, TRANSICION_INVALIDA,
-- ALERTA_VIGENTE_DUPLICADA, y en lote además LOTE_VACIO y LOTE_DEMASIADO_GRANDE.

-- Aplica un cambio a una alerta con las validaciones de dominio; supone identidad y capacidad ya
-- comprobadas. `p_uid` es el autor de las entradas de bitácora.
CREATE OR REPLACE FUNCTION calculo.aplicar_gestion(p_alerta uuid, p_cambios jsonb, p_nota text, p_uid uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_a public.alerta%ROWTYPE;
  v_hay_estado boolean;
  v_hay_resp boolean;
  v_hay_notas boolean;
  v_estado text;
  v_resp uuid;
  v_notas text;
  v_partes text[] := '{}';
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
BEGIN
  IF p_alerta IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'ALERTA_NO_ENCONTRADA');
  END IF;
  SELECT * INTO v_a FROM public.alerta WHERE id = p_alerta FOR UPDATE;
  IF NOT FOUND OR NOT public.tiene_alcance(v_a.ambito, v_a.ambito_id) THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'ALERTA_NO_ENCONTRADA');
  END IF;

  IF p_cambios IS NULL OR jsonb_typeof(p_cambios) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'CAMBIO_VACIO');
  END IF;
  v_hay_estado := p_cambios ? 'estado';
  v_hay_resp := p_cambios ? 'responsable_id';
  v_hay_notas := p_cambios ? 'notas';
  IF NOT (v_hay_estado OR v_hay_resp OR v_hay_notas) THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'CAMBIO_VACIO');
  END IF;

  IF v_hay_estado THEN
    IF jsonb_typeof(p_cambios -> 'estado') <> 'string'
       OR (p_cambios ->> 'estado') NOT IN ('abierta', 'en_revision', 'resuelta', 'descartada') THEN
      RETURN jsonb_build_object('ok', false, 'codigo', 'ESTADO_INVALIDO');
    END IF;
    v_estado := p_cambios ->> 'estado';
  END IF;

  IF v_hay_resp THEN
    IF jsonb_typeof(p_cambios -> 'responsable_id') = 'null' THEN
      v_resp := NULL;
    ELSIF jsonb_typeof(p_cambios -> 'responsable_id') = 'string'
          AND (p_cambios ->> 'responsable_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      v_resp := (p_cambios ->> 'responsable_id')::uuid;
      IF NOT EXISTS (SELECT 1
                       FROM public.perfiles_del_alcance() pa
                       JOIN public.perfil p ON p.user_id = pa.user_id AND p.activo
                      WHERE pa.user_id = v_resp) THEN
        RETURN jsonb_build_object('ok', false, 'codigo', 'RESPONSABLE_INVALIDO');
      END IF;
    ELSE
      RETURN jsonb_build_object('ok', false, 'codigo', 'RESPONSABLE_INVALIDO');
    END IF;
  END IF;

  IF v_hay_notas THEN
    IF jsonb_typeof(p_cambios -> 'notas') = 'null' THEN
      v_notas := NULL;
    ELSIF jsonb_typeof(p_cambios -> 'notas') = 'string' THEN
      v_notas := nullif(btrim(p_cambios ->> 'notas'), '');
    ELSE
      RETURN jsonb_build_object('ok', false, 'codigo', 'NOTAS_INVALIDAS');
    END IF;
  END IF;

  IF v_hay_estado THEN
    IF NOT ((v_a.estado, v_estado) IN (
         ('abierta', 'en_revision'), ('abierta', 'resuelta'), ('abierta', 'descartada'),
         ('en_revision', 'abierta'), ('en_revision', 'resuelta'), ('en_revision', 'descartada'),
         ('descartada', 'abierta'))) THEN
      RETURN jsonb_build_object('ok', false, 'codigo', 'TRANSICION_INVALIDA');
    END IF;
    IF v_estado = 'abierta'
       AND EXISTS (SELECT 1 FROM public.alerta o
                    WHERE o.clave = v_a.clave AND o.id <> v_a.id AND o.estado IN ('abierta', 'en_revision')) THEN
      RETURN jsonb_build_object('ok', false, 'codigo', 'ALERTA_VIGENTE_DUPLICADA');
    END IF;
    v_partes := array_append(v_partes, 'Estado: ' || v_a.estado || ' → ' || v_estado);
  END IF;
  IF v_hay_resp AND v_resp IS DISTINCT FROM v_a.responsable_id THEN
    v_partes := array_append(v_partes, CASE WHEN v_resp IS NULL THEN 'Responsable quitado'
                                            WHEN v_a.responsable_id IS NULL THEN 'Responsable asignado'
                                            ELSE 'Responsable cambiado' END);
  END IF;
  IF v_hay_notas AND v_notas IS DISTINCT FROM v_a.notas THEN
    v_partes := array_append(v_partes, 'Notas actualizadas');
  END IF;
  -- Reconocidas pero sin efecto (mismo responsable, mismas notas): no hay nada que registrar.
  IF cardinality(v_partes) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'CAMBIO_VACIO');
  END IF;

  UPDATE public.alerta
     SET estado = coalesce(v_estado, estado),
         responsable_id = CASE WHEN v_hay_resp THEN v_resp ELSE responsable_id END,
         notas = CASE WHEN v_hay_notas THEN v_notas ELSE notas END,
         cerrada_en = CASE WHEN v_estado IN ('resuelta', 'descartada') THEN now()
                           WHEN v_estado = 'abierta' THEN NULL
                           ELSE cerrada_en END,
         cerrada_automaticamente = CASE WHEN v_estado IS NOT NULL THEN false ELSE cerrada_automaticamente END
   WHERE id = v_a.id
  RETURNING * INTO v_a;

  INSERT INTO public.bitacora (ambito, ambito_id, fecha, texto, autor_id, alerta_id, automatica)
  VALUES (v_a.ambito, v_a.ambito_id, calculo.dia_local(now()), array_to_string(v_partes, '; '), p_uid, v_a.id, true);
  IF v_nota IS NOT NULL THEN
    INSERT INTO public.bitacora (ambito, ambito_id, fecha, texto, autor_id, alerta_id, automatica)
    VALUES (v_a.ambito, v_a.ambito_id, calculo.dia_local(now()), v_nota, p_uid, v_a.id, false);
  END IF;

  RETURN jsonb_build_object('ok', true, 'alerta', to_jsonb(v_a));
END;
$$;

-- Identidad, perfil y capacidad de quien llama. Nulo si todo está bien; si no, el código.
CREATE OR REPLACE FUNCTION calculo.verificar_gestion()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, calculo, pg_temp
AS $$
  SELECT CASE WHEN auth.uid() IS NULL THEN 'NO_AUTENTICADO'
              WHEN NOT public.perfil_activo() THEN 'SIN_PERFIL'
              WHEN NOT public.tiene_capacidad('gestion_escribir') THEN 'SIN_PERMISO' END
$$;

-- Cambia el estado, el responsable o las notas de una alerta. `p_cambios` es un objeto con las
-- claves opcionales `estado`, `responsable_id` (puede ser null para quitarlo) y `notas`; las claves
-- ausentes no se tocan. Una `p_nota` con texto agrega una entrada humana a la bitácora.
CREATE OR REPLACE FUNCTION public.gestionar_alerta(p_alerta uuid, p_cambios jsonb, p_nota text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_codigo text := calculo.verificar_gestion();
BEGIN
  IF v_codigo IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', v_codigo);
  END IF;
  RETURN calculo.aplicar_gestion(p_alerta, p_cambios, p_nota, auth.uid());
END;
$$;

-- El mismo cambio sobre hasta 200 alertas en una sola transacción: todas o ninguna. Si una falla
-- responde con su código y el identificador de la primera que falló, y no cambia ninguna.
CREATE OR REPLACE FUNCTION public.gestionar_alertas(p_alertas uuid[], p_cambios jsonb, p_nota text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, calculo, pg_temp
AS $$
DECLARE
  v_codigo text := calculo.verificar_gestion();
  v_ids uuid[];
  v_id uuid;
  v_r jsonb;
  v_fallo jsonb;
  v_aplicadas jsonb := '[]'::jsonb;
BEGIN
  IF v_codigo IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'codigo', v_codigo);
  END IF;
  IF p_alertas IS NULL OR cardinality(p_alertas) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'LOTE_VACIO');
  END IF;
  IF cardinality(p_alertas) > 200 THEN
    RETURN jsonb_build_object('ok', false, 'codigo', 'LOTE_DEMASIADO_GRANDE');
  END IF;
  -- Sin repetidos y en el orden pedido; las filas se bloquean en un orden fijo para no formar esperas cruzadas.
  v_ids := ARRAY(SELECT t.id FROM (SELECT u.id, min(u.ord) AS ord FROM unnest(p_alertas) WITH ORDINALITY AS u(id, ord) GROUP BY u.id) t ORDER BY t.ord);
  PERFORM 1 FROM public.alerta WHERE id = ANY (v_ids) ORDER BY id FOR UPDATE;
  BEGIN
    FOREACH v_id IN ARRAY v_ids LOOP
      v_r := calculo.aplicar_gestion(v_id, p_cambios, p_nota, auth.uid());
      IF NOT (v_r ->> 'ok')::boolean THEN
        v_fallo := jsonb_build_object('ok', false, 'codigo', v_r ->> 'codigo', 'alerta', v_id);
        RAISE EXCEPTION 'lote revertido' USING ERRCODE = 'AG001';
      END IF;
      v_aplicadas := v_aplicadas || jsonb_build_array(v_r -> 'alerta');
    END LOOP;
  EXCEPTION WHEN SQLSTATE 'AG001' THEN
    -- El bloque deshace todo lo aplicado a las alertas anteriores.
    RETURN v_fallo;
  END;
  RETURN jsonb_build_object('ok', true, 'alertas', v_aplicadas);
END;
$$;

REVOKE ALL ON FUNCTION calculo.aplicar_gestion(uuid, jsonb, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION calculo.verificar_gestion() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gestionar_alerta(uuid, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.gestionar_alertas(uuid[], jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gestionar_alerta(uuid, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gestionar_alertas(uuid[], jsonb, text) TO authenticated;
