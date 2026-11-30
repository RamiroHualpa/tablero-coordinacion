-- Change 4 (ingesta-de-snapshots): la RPC `ingestar_snapshot` y la escritura de hechos.
--
-- Camino único de entrada de los hechos (alumno, inscripcion, resultado, resultado_historial,
-- estado_alumno, snapshot): ningún rol del tablero escribe esas tablas (change 3).
--
--   ingestar_snapshot            security definer, solo `authenticated`: identidad, perfil, capacidad
--                                y tamaño; delega en _ingesta_procesar.
--   _ingesta_procesar            contrato, versión, forma, fecha de corte, catálogo, alcance,
--                                bloqueo por comisión, idempotencia, orden, padrón y escritura.
--   _ingesta_escribir_actividades, _ingesta_escribir_comision, _ingesta_enganche, _ingesta_rechazar
--                                pasos de la escritura; sin EXECUTE para nadie salvo el dueño.
--
-- Errores de dominio: un objeto `{ok:false, codigo, ...}` y no una excepción (la excepción
-- revertiría el registro del rechazo). Un fallo no previsto responde ERROR_INTERNO con el SQLSTATE.
-- Ningún texto del documento se concatena en SQL: todo va por parámetros y recordsets.

-- Actividades del dictado: altas sin clasificar y, solo con alcance sobre el dictado, actualización
-- de las columnas de origen. Nunca toca la clasificación. Devuelve {nuevas, actualizadas}.
CREATE FUNCTION public._ingesta_escribir_actividades(p_snapshot jsonb, p_dictado_id uuid, p_alcance_dictado boolean)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_nuevas integer;
  v_actualizadas integer := 0;
BEGIN
  INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo, seccion, vence, nota_max, escala, visible)
  SELECT p_dictado_id, t.cmid::integer, t.modulo, t.titulo, t.seccion, t.vence, t.nota_max,
         NULLIF(t.escala, 'null'::jsonb), t.visible
  FROM jsonb_to_recordset(p_snapshot -> 'actividades')
       AS t(cmid numeric, modulo text, titulo text, seccion text, vence timestamptz,
            nota_max numeric, escala jsonb, visible boolean)
  ON CONFLICT (dictado_id, cmid) DO NOTHING;
  GET DIAGNOSTICS v_nuevas = ROW_COUNT;

  IF p_alcance_dictado THEN
    UPDATE public.actividad a
       SET modulo = t.modulo, titulo = t.titulo, seccion = t.seccion, vence = t.vence,
           nota_max = t.nota_max, escala = t.escala, visible = t.visible
      FROM (SELECT x.cmid::integer AS cmid, x.modulo, x.titulo, x.seccion, x.vence, x.nota_max,
                   NULLIF(x.escala, 'null'::jsonb) AS escala, x.visible
              FROM jsonb_to_recordset(p_snapshot -> 'actividades')
                   AS x(cmid numeric, modulo text, titulo text, seccion text, vence timestamptz,
                        nota_max numeric, escala jsonb, visible boolean)) t
     WHERE a.dictado_id = p_dictado_id AND a.cmid = t.cmid
       AND (a.modulo, a.titulo, a.seccion, a.vence, a.nota_max, a.escala, a.visible)
           IS DISTINCT FROM (t.modulo, t.titulo, t.seccion, t.vence, t.nota_max, t.escala, t.visible);
    GET DIAGNOSTICS v_actualizadas = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object('nuevas', v_nuevas, 'actualizadas', v_actualizadas);
END;
$$;

-- Escritura de los hechos y la serie de UNA comisión del documento. Devuelve
-- {snapshot_id, comision_id, moodle_group_id, resumen}. El resumen no incluye aún los avisos del
-- enganche de indicadores.
CREATE FUNCTION public._ingesta_escribir_comision(
  p_snapshot jsonb, p_indice integer, p_dictado_id uuid, p_campus_id uuid, p_comision_id uuid,
  p_comision_nueva boolean, p_usuario uuid, p_actividades jsonb, p_primera boolean)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_c jsonb := p_snapshot -> 'comisiones' -> p_indice;
  v_corte timestamptz := (p_snapshot ->> 'fecha_corte')::timestamptz;
  v_inicio timestamptz := clock_timestamp();
  v_snapshot_id uuid;
  v_grupo integer := (v_c ->> 'moodle_group_id')::numeric::integer;
  v_total_alumnos integer;
  v_inscripciones_nuevas integer;
  v_bajas_nuevas integer;
  v_reincorporados integer;
  v_ausentes integer;
  v_r_total integer;
  v_r_cambiados integer;
  v_r_nuevos integer;
  v_docentes integer;
  v_actividades_total integer;
  v_sin_clasificar integer;
  v_pares_esperados bigint;
  v_avisos jsonb := '[]'::jsonb;
  v_resumen jsonb;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _ing_alumnos (
    moodle_user_id        integer PRIMARY KEY,
    apellido              text,
    nombres               text,
    activo                boolean,
    acceso_materia        text,
    ultimo_acceso_materia timestamptz,
    acceso_campus         text,
    ultimo_acceso_campus  timestamptz,
    alumno_id             uuid,
    inscripcion_id        uuid,
    estado_previo         text
  ) ON COMMIT DROP;
  CREATE TEMP TABLE IF NOT EXISTS _ing_resultados (
    inscripcion_id uuid NOT NULL,
    actividad_id   uuid NOT NULL,
    entrega        text,
    entregada_en   timestamptz,
    correccion     text,
    nota           numeric,
    nota_texto     text,
    calificada_en  timestamptz
  ) ON COMMIT DROP;
  TRUNCATE pg_temp._ing_alumnos, pg_temp._ing_resultados;

  -- Docentes: el conjunto del documento reemplaza al guardado.
  DELETE FROM public.docente_comision d
   WHERE d.comision_id = p_comision_id
     AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(v_c -> 'docentes') AS t(moodle_user_id numeric)
                      WHERE t.moodle_user_id::integer = d.moodle_user_id);
  INSERT INTO public.docente_comision (comision_id, moodle_user_id, nombre, rol)
  SELECT p_comision_id, t.moodle_user_id::integer, t.nombre, t.rol
    FROM jsonb_to_recordset(v_c -> 'docentes') AS t(moodle_user_id numeric, nombre text, rol text)
  ON CONFLICT (comision_id, moodle_user_id) DO UPDATE
     SET nombre = EXCLUDED.nombre, rol = EXCLUDED.rol
   WHERE (docente_comision.nombre, docente_comision.rol) IS DISTINCT FROM (EXCLUDED.nombre, EXCLUDED.rol);
  v_docentes := jsonb_array_length(v_c -> 'docentes');

  -- Registro de la carga (el resumen se completa al final).
  INSERT INTO public.snapshot (dictado_id, comision_id, fecha_corte, modo, subido_por, version_contrato,
                               herramienta, hash, resumen, estado)
  VALUES (p_dictado_id, p_comision_id, v_corte, p_snapshot #>> '{generado,modo}', p_usuario,
          p_snapshot ->> 'version', p_snapshot #>> '{generado,herramienta}',
          p_snapshot #>> '{generado,hash}', '{}'::jsonb, 'aplicado')
  RETURNING id INTO v_snapshot_id;

  -- Alumnos del documento, con los accesos tal como vienen; la fecha solo con `registrado`.
  INSERT INTO pg_temp._ing_alumnos (moodle_user_id, apellido, nombres, activo, acceso_materia,
                                    ultimo_acceso_materia, acceso_campus, ultimo_acceso_campus)
  SELECT t.moodle_user_id::integer, t.apellido, t.nombres, t.activo_en_moodle, t.acceso_materia,
         CASE WHEN t.acceso_materia = 'registrado' THEN t.ultimo_acceso_materia END,
         t.acceso_campus,
         CASE WHEN t.acceso_campus = 'registrado' THEN t.ultimo_acceso_campus END
    FROM jsonb_to_recordset(v_c -> 'alumnos')
         AS t(moodle_user_id numeric, apellido text, nombres text, activo_en_moodle boolean,
              acceso_materia text, ultimo_acceso_materia timestamptz,
              acceso_campus text, ultimo_acceso_campus timestamptz);
  SELECT count(*) INTO v_total_alumnos FROM pg_temp._ing_alumnos;

  -- alumno: altas (ON CONFLICT por si otra carga simultánea creó el mismo alumno), nombres vigentes.
  INSERT INTO public.alumno (campus_id, moodle_user_id, apellido, nombres)
  SELECT p_campus_id, t.moodle_user_id, t.apellido, t.nombres FROM pg_temp._ing_alumnos t
  ON CONFLICT (campus_id, moodle_user_id) DO NOTHING;
  UPDATE pg_temp._ing_alumnos t SET alumno_id = a.id
    FROM public.alumno a
   WHERE a.campus_id = p_campus_id AND a.moodle_user_id = t.moodle_user_id;
  UPDATE public.alumno a SET apellido = t.apellido, nombres = t.nombres
    FROM pg_temp._ing_alumnos t
   WHERE a.id = t.alumno_id AND (a.apellido, a.nombres) IS DISTINCT FROM (t.apellido, t.nombres);

  -- inscripcion: existentes, altas y transiciones de estado.
  UPDATE pg_temp._ing_alumnos t SET inscripcion_id = i.id, estado_previo = i.estado
    FROM public.inscripcion i
   WHERE i.comision_id = p_comision_id AND i.alumno_id = t.alumno_id;
  INSERT INTO public.inscripcion (alumno_id, comision_id, estado, motivo_baja, baja_en,
                                  primera_vez_visto, ultima_vez_visto)
  SELECT t.alumno_id, p_comision_id,
         CASE WHEN t.activo THEN 'activa' ELSE 'baja' END,
         CASE WHEN t.activo THEN NULL ELSE 'suspendido_en_moodle' END,
         CASE WHEN t.activo THEN NULL ELSE v_corte END,
         v_corte, v_corte
    FROM pg_temp._ing_alumnos t
   WHERE t.inscripcion_id IS NULL;
  GET DIAGNOSTICS v_inscripciones_nuevas = ROW_COUNT;
  UPDATE pg_temp._ing_alumnos t SET inscripcion_id = i.id
    FROM public.inscripcion i
   WHERE t.inscripcion_id IS NULL AND i.comision_id = p_comision_id AND i.alumno_id = t.alumno_id;

  SELECT count(*) FILTER (WHERE estado_previo = 'baja' AND activo),
         count(*) FILTER (WHERE (estado_previo = 'activa' AND NOT activo) OR (estado_previo IS NULL AND NOT activo))
    INTO v_reincorporados, v_bajas_nuevas
    FROM pg_temp._ing_alumnos;

  UPDATE public.inscripcion i
     SET estado = 'activa', motivo_baja = NULL, baja_en = NULL, ultima_vez_visto = v_corte
    FROM pg_temp._ing_alumnos t
   WHERE i.id = t.inscripcion_id AND t.estado_previo IS NOT NULL AND t.activo;
  UPDATE public.inscripcion i
     SET estado = 'baja', motivo_baja = 'suspendido_en_moodle',
         baja_en = CASE WHEN i.estado = 'baja' THEN i.baja_en ELSE v_corte END,
         ultima_vez_visto = v_corte
    FROM pg_temp._ing_alumnos t
   WHERE i.id = t.inscripcion_id AND t.estado_previo IS NOT NULL AND NOT t.activo;
  UPDATE public.inscripcion i
     SET estado = 'baja', motivo_baja = 'ausente_del_snapshot', baja_en = v_corte
   WHERE i.comision_id = p_comision_id AND i.estado = 'activa'
     AND NOT EXISTS (SELECT 1 FROM pg_temp._ing_alumnos t WHERE t.inscripcion_id = i.id);
  GET DIAGNOSTICS v_ausentes = ROW_COUNT;
  v_bajas_nuevas := v_bajas_nuevas + v_ausentes;

  -- Las tablas temporales no tienen estadisticas: sin esto el planificador elige mal las uniones.
  ANALYZE pg_temp._ing_alumnos;

  -- Resultados del documento, ya con los identificadores de inscripción y actividad.
  INSERT INTO pg_temp._ing_resultados (inscripcion_id, actividad_id, entrega, entregada_en, correccion,
                                       nota, nota_texto, calificada_en)
  SELECT al.inscripcion_id, ac.id, r.entrega, r.entregada_en, r.correccion, r.nota, r.nota_texto, r.calificada_en
    FROM jsonb_array_elements(v_c -> 'alumnos') AS e(a)
    JOIN pg_temp._ing_alumnos al ON al.moodle_user_id = (e.a ->> 'moodle_user_id')::numeric::integer
   CROSS JOIN LATERAL jsonb_to_recordset(e.a -> 'resultados')
         AS r(cmid numeric, entrega text, entregada_en timestamptz, correccion text,
              nota numeric, nota_texto text, calificada_en timestamptz)
    JOIN public.actividad ac ON ac.dictado_id = p_dictado_id AND ac.cmid = r.cmid::integer;
  GET DIAGNOSTICS v_r_total = ROW_COUNT;
  ANALYZE pg_temp._ing_resultados;

  -- Historial: el estado anterior de lo que cambia (antes de pisarlo).
  INSERT INTO public.resultado_historial (resultado_id, inscripcion_id, actividad_id, comision_id, entrega,
                                          entregada_en, correccion, nota, nota_texto, calificada_en,
                                          vigente_desde, vigente_hasta, reemplazado_por_snapshot_id)
  SELECT r.id, r.inscripcion_id, r.actividad_id, r.comision_id, r.entrega, r.entregada_en, r.correccion,
         r.nota, r.nota_texto, r.calificada_en, r.vigente_desde, v_corte, v_snapshot_id
    FROM public.resultado r
    JOIN pg_temp._ing_resultados t ON t.inscripcion_id = r.inscripcion_id AND t.actividad_id = r.actividad_id
   WHERE (r.entrega, r.entregada_en, r.correccion, r.nota, r.nota_texto, r.calificada_en)
         IS DISTINCT FROM (t.entrega, t.entregada_en, t.correccion, t.nota, t.nota_texto, t.calificada_en);
  UPDATE public.resultado r
     SET entrega = t.entrega, entregada_en = t.entregada_en, correccion = t.correccion, nota = t.nota,
         nota_texto = t.nota_texto, calificada_en = t.calificada_en,
         snapshot_id = v_snapshot_id, vigente_desde = v_corte
    FROM pg_temp._ing_resultados t
   WHERE t.inscripcion_id = r.inscripcion_id AND t.actividad_id = r.actividad_id
     AND (r.entrega, r.entregada_en, r.correccion, r.nota, r.nota_texto, r.calificada_en)
         IS DISTINCT FROM (t.entrega, t.entregada_en, t.correccion, t.nota, t.nota_texto, t.calificada_en);
  GET DIAGNOSTICS v_r_cambiados = ROW_COUNT;
  INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, entregada_en, correccion,
                                nota, nota_texto, calificada_en, snapshot_id, vigente_desde)
  SELECT t.inscripcion_id, t.actividad_id, p_comision_id, t.entrega, t.entregada_en, t.correccion,
         t.nota, t.nota_texto, t.calificada_en, v_snapshot_id, v_corte
    FROM pg_temp._ing_resultados t
   WHERE NOT EXISTS (SELECT 1 FROM public.resultado r
                      WHERE r.inscripcion_id = t.inscripcion_id AND r.actividad_id = t.actividad_id);
  GET DIAGNOSTICS v_r_nuevos = ROW_COUNT;

  -- Serie: una fila por alumno del documento. Cuenta sobre los resultados vigentes de las
  -- actividades incluidas; `clasificacion` y `motivos` los completa el cálculo de indicadores.
  INSERT INTO public.estado_alumno (snapshot_id, inscripcion_id, comision_id, fecha_corte, activo_en_moodle,
                                    acceso_materia, ultimo_acceso_materia, acceso_campus, ultimo_acceso_campus,
                                    entregadas, vencidas_sin_entregar, dias_sin_abrir)
  SELECT v_snapshot_id, t.inscripcion_id, p_comision_id, v_corte, t.activo,
         t.acceso_materia, t.ultimo_acceso_materia, t.acceso_campus, t.ultimo_acceso_campus,
         coalesce(g.entregadas, 0), coalesce(g.vencidas, 0),
         CASE WHEN t.acceso_materia = 'registrado'
              THEN greatest(0, floor(extract(epoch FROM (v_corte - t.ultimo_acceso_materia)) / 86400))::integer
         END
    FROM pg_temp._ing_alumnos t
    LEFT JOIN (
      SELECT r.inscripcion_id,
             count(*) FILTER (WHERE r.entrega = 'entregada') AS entregadas,
             count(*) FILTER (WHERE a.vence < v_corte AND r.entrega IN ('sin_entrega', 'borrador')) AS vencidas
        FROM public.resultado r
        JOIN public.actividad a ON a.id = r.actividad_id AND a.incluida
       WHERE r.comision_id = p_comision_id
       GROUP BY r.inscripcion_id
    ) g ON g.inscripcion_id = t.inscripcion_id;

  -- Avisos: resultados no informados (matriz incompleta).
  SELECT jsonb_array_length(p_snapshot -> 'actividades') INTO v_actividades_total;
  v_pares_esperados := v_total_alumnos::bigint * v_actividades_total;
  IF v_r_total < v_pares_esperados THEN
    v_avisos := v_avisos || jsonb_build_array(jsonb_build_object(
      'codigo', 'MATRIZ_INCOMPLETA',
      'mensaje', 'El documento no informa todos los resultados de la matriz alumno por actividad; los no informados conservan su valor guardado.',
      'cantidad', v_pares_esperados - v_r_total,
      'moodle_group_id', v_grupo));
  END IF;

  SELECT count(*) INTO v_sin_clasificar FROM public.actividad WHERE dictado_id = p_dictado_id AND NOT clasificada;

  v_resumen := jsonb_build_object(
    'alumnos', jsonb_build_object('total', v_total_alumnos, 'nuevos', v_inscripciones_nuevas,
                                  'bajas_nuevas', v_bajas_nuevas, 'reincorporados', v_reincorporados),
    'resultados', jsonb_build_object('total', v_r_total, 'nuevos', v_r_nuevos, 'cambiados', v_r_cambiados,
                                     'sin_cambios', v_r_total - v_r_nuevos - v_r_cambiados),
    'actividades', jsonb_build_object(
      'total', v_actividades_total,
      'nuevas', CASE WHEN p_primera THEN (p_actividades ->> 'nuevas')::integer ELSE 0 END,
      'actualizadas', CASE WHEN p_primera THEN (p_actividades ->> 'actualizadas')::integer ELSE 0 END,
      'sin_clasificar', v_sin_clasificar),
    'docentes', v_docentes,
    'comision_nueva', p_comision_nueva,
    'avisos', v_avisos,
    'duracion_ms', round(extract(epoch FROM (clock_timestamp() - v_inicio)) * 1000)::integer);
  UPDATE public.snapshot SET resumen = v_resumen WHERE id = v_snapshot_id;

  RETURN jsonb_build_object('snapshot_id', v_snapshot_id, 'comision_id', p_comision_id,
                            'moodle_group_id', v_grupo, 'duplicado', false, 'resumen', v_resumen);
END;
$$;

-- Enganche con el cálculo de indicadores (change 7). Si las funciones existen, las invoca con su
-- `p_ahora` por defecto, cada una en su propio sub-bloque: un fallo se convierte en un aviso con
-- el SQLSTATE (nunca el mensaje) y no revierte nada de lo ya escrito. Sin las funciones no hace
-- nada y no informa ningún aviso. Devuelve el arreglo de avisos.
CREATE FUNCTION public._ingesta_enganche(p_comision_id uuid, p_grupo integer)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_avisos jsonb := '[]'::jsonb;
BEGIN
  IF to_regprocedure('public.recalcular_indicadores(uuid, timestamptz)') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT public.recalcular_indicadores($1)' USING p_comision_id;
    EXCEPTION WHEN OTHERS THEN
      v_avisos := v_avisos || jsonb_build_array(jsonb_build_object(
        'codigo', 'INDICADORES_NO_ACTUALIZADOS',
        'mensaje', 'La carga se aplicó pero el recálculo de indicadores falló; los indicadores pueden estar desactualizados.',
        'funcion', 'recalcular_indicadores', 'sqlstate', SQLSTATE, 'moodle_group_id', p_grupo));
    END;
  END IF;
  IF to_regprocedure('public.evaluar_frescura(timestamptz)') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT public.evaluar_frescura()';
    EXCEPTION WHEN OTHERS THEN
      v_avisos := v_avisos || jsonb_build_array(jsonb_build_object(
        'codigo', 'INDICADORES_NO_ACTUALIZADOS',
        'mensaje', 'La carga se aplicó pero la evaluación de frescura falló; las alertas pueden estar desactualizadas.',
        'funcion', 'evaluar_frescura', 'sqlstate', SQLSTATE, 'moodle_group_id', p_grupo));
    END;
  END IF;
  RETURN v_avisos;
END;
$$;

-- Registra un rechazo (estado `rechazado`) por cada comisión existente del documento. Solo recibe
-- códigos, rutas y cantidades: nunca valores del documento.
CREATE FUNCTION public._ingesta_rechazar(p_snapshot jsonb, p_dictado_id uuid, p_comisiones uuid[],
                                         p_usuario uuid, p_errores jsonb)
RETURNS void
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  INSERT INTO public.snapshot (dictado_id, comision_id, fecha_corte, modo, subido_por, version_contrato,
                               herramienta, hash, resumen, errores, estado)
  SELECT p_dictado_id, c, (p_snapshot ->> 'fecha_corte')::timestamptz, p_snapshot #>> '{generado,modo}',
         p_usuario, p_snapshot ->> 'version', p_snapshot #>> '{generado,herramienta}',
         p_snapshot #>> '{generado,hash}', '{}'::jsonb, p_errores, 'rechazado'
    FROM unnest(p_comisiones) AS c
   WHERE c IS NOT NULL
$$;

-- Todo el procesamiento después de identidad, permiso y tamaño. Es la función que prueba el arnés
-- con documentos mayores que el límite de tamaño de la entrada pública.
CREATE FUNCTION public._ingesta_procesar(p_snapshot jsonb, p_opciones jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_inicio timestamptz := clock_timestamp();
  v_version text;
  v_mayor numeric;
  v_menor numeric;
  v_problemas jsonb;
  v_corte timestamptz;
  v_campus_id uuid;
  v_dictado record;
  v_hash text;
  v_n integer;
  v_i integer;
  v_grupos integer[];
  v_ids uuid[];
  v_orden integer[];
  v_alcance_dictado boolean;
  v_permitir boolean;
  v_nuevas integer := 0;
  v_duplicado uuid;
  v_ultima timestamptz;
  v_activas integer;
  v_activos integer;
  v_errores jsonb := '[]'::jsonb;
  v_duplicados boolean[];
  v_snapshot_dup uuid[];
  v_resumen_dup jsonb[];
  v_actividades jsonb;
  v_elementos jsonb := '[]'::jsonb;
  v_avisos jsonb := '[]'::jsonb;
  v_resultado jsonb;
  v_nueva boolean;
  v_primera boolean := true;
  v_aviso_enganche jsonb;
  v_sqlstate text;
  v_todos_duplicados boolean;
  v_g integer;
  v_resumen_tmp jsonb;
  v_id_nuevo uuid;
BEGIN
  -- 3. Contrato y versión.
  IF p_snapshot ->> 'contrato' IS DISTINCT FROM 'seguimiento.snapshot' THEN
    RETURN public._ingesta_error('CONTRATO_DESCONOCIDO', 'El documento no declara el contrato seguimiento.snapshot.');
  END IF;
  v_version := CASE WHEN jsonb_typeof(p_snapshot -> 'version') = 'string' THEN p_snapshot ->> 'version' END;
  IF v_version IS NULL OR v_version !~ '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' THEN
    RETURN public._ingesta_error('VERSION_NO_SOPORTADA', 'La versión declarada no tiene la forma MAYOR.MENOR.PARCHE.',
                                 jsonb_build_object('soportadas', jsonb_build_array('1.0')));
  END IF;
  v_mayor := split_part(v_version, '.', 1)::numeric;
  v_menor := split_part(v_version, '.', 2)::numeric;
  IF v_mayor <> 1 OR v_menor > 0 THEN
    RETURN public._ingesta_error('VERSION_NO_SOPORTADA', 'La versión del contrato no está soportada.',
                                 jsonb_build_object('soportadas', jsonb_build_array('1.0')));
  END IF;

  -- 4. Forma mínima.
  v_problemas := public._ingesta_forma(p_snapshot);
  IF jsonb_array_length(v_problemas) > 0 THEN
    RETURN public._ingesta_error('FORMA_INVALIDA', 'El documento no tiene la forma esperada.', v_problemas);
  END IF;

  -- 5. Fecha de corte.
  v_corte := (p_snapshot ->> 'fecha_corte')::timestamptz;
  IF v_corte > now() + interval '10 minutes' THEN
    RETURN public._ingesta_error('FECHA_CORTE_FUTURA', 'La fecha de corte es posterior a la hora de la base.',
      jsonb_build_object('maximo', to_char((now() + interval '10 minutes') AT TIME ZONE 'UTC',
                                           'YYYY-MM-DD"T"HH24:MI:SS"Z"')));
  END IF;

  -- 6. Campus y dictado registrados, consistentes y abiertos.
  SELECT c.id INTO v_campus_id FROM public.campus c WHERE c.alias = p_snapshot #>> '{campus,alias}';
  IF v_campus_id IS NULL THEN
    RETURN public._ingesta_error('CAMPUS_NO_REGISTRADO', 'El campus del documento no está registrado.');
  END IF;
  SELECT d.id, d.estado, m.codigo AS materia, p.codigo AS periodo, ca.codigo AS carrera
    INTO v_dictado
    FROM public.dictado d
    JOIN public.materia m ON m.id = d.materia_id
    JOIN public.carrera ca ON ca.id = m.carrera_id
    JOIN public.periodo p ON p.id = d.periodo_id
   WHERE d.campus_id = v_campus_id
     AND d.moodle_course_id = (p_snapshot #>> '{dictado,moodle_course_id}')::numeric::integer;
  IF v_dictado.id IS NULL THEN
    RETURN public._ingesta_error('DICTADO_NO_REGISTRADO', 'El dictado del documento no está registrado.');
  END IF;
  IF v_dictado.materia IS DISTINCT FROM (p_snapshot #>> '{dictado,materia_codigo}') THEN
    RETURN public._ingesta_error('DICTADO_INCONSISTENTE', 'El documento no coincide con el dictado registrado.',
                                 jsonb_build_object('campo', 'materia_codigo'));
  END IF;
  IF v_dictado.periodo IS DISTINCT FROM (p_snapshot #>> '{dictado,periodo}') THEN
    RETURN public._ingesta_error('DICTADO_INCONSISTENTE', 'El documento no coincide con el dictado registrado.',
                                 jsonb_build_object('campo', 'periodo'));
  END IF;
  IF jsonb_typeof(p_snapshot #> '{dictado,carrera_codigo}') = 'string'
     AND v_dictado.carrera IS DISTINCT FROM (p_snapshot #>> '{dictado,carrera_codigo}') THEN
    RETURN public._ingesta_error('DICTADO_INCONSISTENTE', 'El documento no coincide con el dictado registrado.',
                                 jsonb_build_object('campo', 'carrera_codigo'));
  END IF;
  IF v_dictado.estado = 'cerrado' THEN
    RETURN public._ingesta_error('DICTADO_CERRADO', 'El dictado está cerrado.');
  END IF;

  -- 7. Comisiones del documento y alcance del usuario (todo o nada).
  SELECT array_agg((e ->> 'moodle_group_id')::numeric::integer ORDER BY i)
    INTO v_grupos
    FROM jsonb_array_elements(p_snapshot -> 'comisiones') WITH ORDINALITY x(e, i);
  v_n := coalesce(array_length(v_grupos, 1), 0);
  SELECT array_agg(c.id ORDER BY g.i)
    INTO v_ids
    FROM unnest(v_grupos) WITH ORDINALITY g(grupo, i)
    LEFT JOIN public.comision c ON c.dictado_id = v_dictado.id AND c.moodle_group_id = g.grupo;
  v_alcance_dictado := public.tiene_alcance('dictado', v_dictado.id);
  FOR v_i IN 1..v_n LOOP
    IF v_ids[v_i] IS NOT NULL AND NOT public.tiene_alcance('comision', v_ids[v_i]) THEN
      RETURN public._ingesta_error('SIN_ALCANCE', 'El usuario no tiene alcance sobre alguna de las comisiones del documento.');
    END IF;
  END LOOP;
  IF NOT v_alcance_dictado THEN
    FOR v_i IN 1..v_n LOOP
      IF v_ids[v_i] IS NULL THEN
        RETURN public._ingesta_error('COMISION_NO_REGISTRADA', 'Una comisión del documento no está registrada y el usuario no puede crearla.',
                                     jsonb_build_object('moodle_group_id', v_grupos[v_i]));
      END IF;
    END LOOP;
  END IF;

  -- 8. Bloqueo asesor por comisión, en orden de grupo (sin interbloqueos entre documentos). La
  -- clave usa el dictado y el grupo de Moodle: existe también para las comisiones aún no creadas.
  FOR v_g IN SELECT DISTINCT g FROM unnest(v_grupos) AS g ORDER BY g LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(v_dictado.id::text || ':' || v_g::text, 4));
  END LOOP;
  -- Con el bloqueo tomado se relee el estado: otra carga pudo crear o aplicar algo en el medio.
  SELECT array_agg(c.id ORDER BY g.i)
    INTO v_ids
    FROM unnest(v_grupos) WITH ORDINALITY g(grupo, i)
    LEFT JOIN public.comision c ON c.dictado_id = v_dictado.id AND c.moodle_group_id = g.grupo;

  v_hash := p_snapshot #>> '{generado,hash}';
  v_permitir := coalesce(p_opciones -> 'permitir_padron_reducido' = 'true'::jsonb, false);
  v_duplicados := array_fill(false, ARRAY[v_n]);
  v_snapshot_dup := array_fill(NULL::uuid, ARRAY[v_n]);
  v_resumen_dup := array_fill(NULL::jsonb, ARRAY[v_n]);

  -- 9 a 11. Idempotencia, orden y padrón, comisión por comisión.
  FOR v_i IN 1..v_n LOOP
    IF v_ids[v_i] IS NULL THEN
      v_nuevas := v_nuevas + 1;
      CONTINUE;
    END IF;
    SELECT s.id, s.resumen INTO v_duplicado, v_resumen_tmp
      FROM public.snapshot s
     WHERE s.comision_id = v_ids[v_i] AND s.hash = v_hash AND s.estado = 'aplicado';
    IF v_duplicado IS NOT NULL THEN
      v_duplicados[v_i] := true;
      v_snapshot_dup[v_i] := v_duplicado;
      v_resumen_dup[v_i] := v_resumen_tmp;
      CONTINUE;
    END IF;
    SELECT max(s.fecha_corte) INTO v_ultima
      FROM public.snapshot s WHERE s.comision_id = v_ids[v_i] AND s.estado = 'aplicado';
    IF v_ultima IS NOT NULL AND v_corte <= v_ultima THEN
      v_errores := v_errores || jsonb_build_array(jsonb_build_object(
        'codigo', 'SNAPSHOT_OBSOLETO', 'ruta', '/comisiones/' || (v_i - 1),
        'detalles', jsonb_build_object('ultima_fecha_corte', to_char(v_ultima AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))));
      CONTINUE;
    END IF;
    IF NOT v_permitir THEN
      SELECT count(*) INTO v_activas FROM public.inscripcion i
       WHERE i.comision_id = v_ids[v_i] AND i.estado = 'activa';
      SELECT count(*) INTO v_activos
        FROM jsonb_array_elements(p_snapshot -> 'comisiones' -> (v_i - 1) -> 'alumnos') a(e)
       WHERE a.e -> 'activo_en_moodle' = 'true'::jsonb;
      IF v_activas >= 10 AND v_activos * 2 < v_activas THEN
        v_errores := v_errores || jsonb_build_array(jsonb_build_object(
          'codigo', 'PADRON_REDUCIDO', 'ruta', '/comisiones/' || (v_i - 1),
          'detalles', jsonb_build_object('activos_antes', v_activas, 'activos_ahora', v_activos)));
      END IF;
    END IF;
  END LOOP;

  IF jsonb_array_length(v_errores) > 0 THEN
    PERFORM public._ingesta_rechazar(p_snapshot, v_dictado.id, v_ids, v_uid, v_errores);
    RETURN public._ingesta_error(v_errores -> 0 ->> 'codigo',
      CASE v_errores -> 0 ->> 'codigo'
        WHEN 'SNAPSHOT_OBSOLETO' THEN 'El documento es anterior o igual al último snapshot aplicado de una comisión.'
        ELSE 'El documento trae muchos menos alumnos activos que los inscriptos; si es correcto, repetir con permitir_padron_reducido.'
      END,
      v_errores -> 0 -> 'detalles');
  END IF;

  -- Todo es duplicado: no se escribe nada.
  v_todos_duplicados := v_n > 0 AND NOT (false = ANY (v_duplicados));
  IF v_todos_duplicados THEN
    FOR v_i IN 1..v_n LOOP
      v_elementos := v_elementos || jsonb_build_array(jsonb_build_object(
        'snapshot_id', v_snapshot_dup[v_i], 'comision_id', v_ids[v_i], 'moodle_group_id', v_grupos[v_i],
        'duplicado', true, 'resumen', v_resumen_dup[v_i]));
    END LOOP;
    RETURN jsonb_build_object('ok', true, 'version_rpc', 1, 'duplicado', true,
                              'snapshots', v_elementos, 'avisos', '[]'::jsonb);
  END IF;

  -- 12. Escritura: una sola subtransacción; cualquier falla la revierte entera.
  BEGIN
    v_actividades := public._ingesta_escribir_actividades(p_snapshot, v_dictado.id, v_alcance_dictado);
    FOR v_i IN 1..v_n LOOP
      IF v_duplicados[v_i] THEN
        v_elementos := v_elementos || jsonb_build_array(jsonb_build_object(
          'snapshot_id', v_snapshot_dup[v_i], 'comision_id', v_ids[v_i], 'moodle_group_id', v_grupos[v_i],
          'duplicado', true, 'resumen', v_resumen_dup[v_i]));
        CONTINUE;
      END IF;
      v_nueva := v_ids[v_i] IS NULL;
      IF v_nueva THEN
        INSERT INTO public.comision (dictado_id, moodle_group_id, nombre, estado)
        VALUES (v_dictado.id, v_grupos[v_i], p_snapshot -> 'comisiones' -> (v_i - 1) ->> 'nombre', 'activa')
        ON CONFLICT (dictado_id, moodle_group_id) DO NOTHING
        RETURNING id INTO v_id_nuevo;
        v_ids[v_i] := v_id_nuevo;
        IF v_id_nuevo IS NULL THEN
          SELECT c.id INTO v_id_nuevo FROM public.comision c
           WHERE c.dictado_id = v_dictado.id AND c.moodle_group_id = v_grupos[v_i];
          v_ids[v_i] := v_id_nuevo;
          v_nueva := false;
        END IF;
      END IF;
      v_resultado := public._ingesta_escribir_comision(p_snapshot, v_i - 1, v_dictado.id, v_campus_id,
                                                       v_ids[v_i], v_nueva, v_uid, v_actividades, v_primera);
      v_primera := false;
      -- Enganche de indicadores: su fallo deja un aviso y no revierte la carga.
      v_aviso_enganche := public._ingesta_enganche(v_ids[v_i], v_grupos[v_i]);
      IF jsonb_array_length(v_aviso_enganche) > 0 THEN
        v_resultado := jsonb_set(v_resultado, '{resumen,avisos}',
                                 (v_resultado #> '{resumen,avisos}') || v_aviso_enganche);
        UPDATE public.snapshot SET resumen = v_resultado -> 'resumen'
         WHERE id = (v_resultado ->> 'snapshot_id')::uuid;
      END IF;
      v_avisos := v_avisos || (v_resultado #> '{resumen,avisos}');
      v_elementos := v_elementos || jsonb_build_array(v_resultado);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    v_sqlstate := SQLSTATE;
    BEGIN
      v_errores := jsonb_build_array(jsonb_build_object('codigo', 'ERROR_INTERNO', 'ruta', '',
                                                         'detalles', jsonb_build_object('sqlstate', v_sqlstate)));
      SELECT array_agg(c.id ORDER BY g.i)
        INTO v_ids
        FROM unnest(v_grupos) WITH ORDINALITY g(grupo, i)
        LEFT JOIN public.comision c ON c.dictado_id = v_dictado.id AND c.moodle_group_id = g.grupo;
      PERFORM public._ingesta_rechazar(p_snapshot, v_dictado.id, v_ids, v_uid, v_errores);
    EXCEPTION WHEN OTHERS THEN
      NULL; -- registrar el rechazo es de mejor esfuerzo: la respuesta no depende de eso.
    END;
    RETURN public._ingesta_error('ERROR_INTERNO', 'La carga falló por un error interno y no se aplicó nada.',
                                 jsonb_build_object('sqlstate', v_sqlstate));
  END;

  RETURN jsonb_build_object('ok', true, 'version_rpc', 1, 'duplicado', false,
                            'snapshots', v_elementos, 'avisos', v_avisos);
END;
$$;

-- La RPC pública: identidad, perfil, capacidad y tamaño; el resto lo hace _ingesta_procesar.
CREATE FUNCTION public.ingestar_snapshot(p_snapshot jsonb, p_opciones jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_bytes bigint;
BEGIN
  -- 1. Identidad, perfil y capacidad.
  IF auth.uid() IS NULL THEN
    RETURN public._ingesta_error('NO_AUTENTICADO', 'No hay una sesión autenticada.');
  END IF;
  IF NOT public.perfil_activo() THEN
    RETURN public._ingesta_error('SIN_PERFIL', 'El usuario no tiene un perfil activo.');
  END IF;
  IF NOT public.tiene_capacidad('ingestar') THEN
    RETURN public._ingesta_error('SIN_PERMISO', 'El rol del usuario no permite cargar snapshots.');
  END IF;

  -- 2. Tamaño, antes de analizar el contenido.
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot) <> 'object' THEN
    RETURN public._ingesta_error('FORMA_INVALIDA', 'El documento debe ser un objeto JSON.',
                                 jsonb_build_array(jsonb_build_object('ruta', '', 'problema', 'TIPO_INCORRECTO')));
  END IF;
  v_bytes := octet_length(p_snapshot::text);
  IF v_bytes > 5242880 THEN
    RETURN public._ingesta_error('SNAPSHOT_DEMASIADO_GRANDE', 'El documento supera el tamaño máximo permitido.',
                                 jsonb_build_object('bytes', v_bytes, 'maximo', 5242880));
  END IF;

  RETURN public._ingesta_procesar(p_snapshot,
           CASE WHEN jsonb_typeof(p_opciones) = 'object' THEN p_opciones ELSE '{}'::jsonb END);
END;
$$;

COMMENT ON FUNCTION public.ingestar_snapshot(jsonb, jsonb) IS
  'RPC de ingesta de snapshots seguimiento.snapshot v1. Responde siempre un objeto JSON {ok, version_rpc, ...}; ver docs/ingesta.md.';

REVOKE ALL ON FUNCTION public._ingesta_escribir_actividades(jsonb, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ingesta_escribir_comision(jsonb, integer, uuid, uuid, uuid, boolean, uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ingesta_enganche(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ingesta_rechazar(jsonb, uuid, uuid[], uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ingesta_procesar(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ingestar_snapshot(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ingestar_snapshot(jsonb, jsonb) TO authenticated;
