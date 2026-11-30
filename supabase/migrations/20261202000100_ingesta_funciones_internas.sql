-- Change 4 (ingesta-de-snapshots): funciones internas de la ingesta.
--
-- Ninguna tiene EXECUTE para PUBLIC, anon ni authenticated: solo las llama `ingestar_snapshot`
-- (security definer, migración siguiente) y el dueño de la base. Los mensajes y los detalles que
-- producen nunca contienen valores del documento (apellidos, nombres, identificadores): solo rutas
-- (`/comisiones/0/alumnos/12`), tipos de problema y cantidades.
--
-- Códigos de problema de `_ingesta_forma` (campo `problema` de los detalles de FORMA_INVALIDA):
--   FALTANTE, TIPO_INCORRECTO, FUERA_DE_ENUMERACION, FORMATO_INVALIDO, TEXTO_VACIO, ARREGLO_VACIO,
--   FECHA_INVALIDA, ACCESO_INCOHERENTE, ACTIVIDAD_DUPLICADA, COMISION_DUPLICADA, DOCENTE_DUPLICADO,
--   ALUMNO_DUPLICADO, RESULTADO_DUPLICADO y RESULTADO_ACTIVIDAD_INEXISTENTE (los últimos seis y
--   ACCESO_INCOHERENTE y FECHA_INVALIDA coinciden con los códigos de coherencia del contrato).

-- Arreglo JSON o arreglo vacío: protege a jsonb_array_elements de los tipos equivocados.
CREATE FUNCTION public._ingesta_arr(v jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE
AS $$ SELECT CASE WHEN jsonb_typeof(v) = 'array' THEN v ELSE '[]'::jsonb END $$;

-- Entero positivo de 32 bits, o nulo si el valor no es un número entero en ese rango.
CREATE FUNCTION public._ingesta_a_entero(v jsonb)
RETURNS integer
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE WHEN jsonb_typeof(v) = 'number' THEN
    CASE WHEN (v #>> '{}')::numeric BETWEEN 1 AND 2147483647
          AND (v #>> '{}')::numeric = trunc((v #>> '{}')::numeric)
         THEN (v #>> '{}')::numeric::integer
    END
  END
$$;

-- ¿Es una fecha y hora ISO 8601 con zona que existe en el calendario? Así ninguna conversión
-- posterior a timestamptz puede fallar con una excepción.
CREATE FUNCTION public._ingesta_fecha_valida(t text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE
    WHEN t ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$' THEN
      CASE
        WHEN substr(t, 1, 4)::integer >= 1 AND substr(t, 6, 2)::integer BETWEEN 1 AND 12 THEN
          substr(t, 9, 2)::integer BETWEEN 1 AND
            extract(day FROM make_date(substr(t, 1, 4)::integer, substr(t, 6, 2)::integer, 1)
                             + interval '1 month' - interval '1 day')::integer
          AND substr(t, 12, 2)::integer <= 23
          AND substr(t, 15, 2)::integer <= 59
          AND substr(t, 18, 2)::integer <= 59
          AND CASE WHEN right(t, 1) = 'Z' THEN true
                   ELSE substr(right(t, 6), 2, 2)::integer <= 15 AND right(t, 2)::integer <= 59 END
        ELSE false
      END
    ELSE false
  END
$$;

-- Chequeo de un valor: devuelve nulo si es correcto o el código del problema.
--   tipo: entero | texto | texto_nv (texto no vacío) | booleano | numero | fecha | arreglo |
--         arreglo_nv | objeto | hash | enum:a|b|c
--   nulo: el valor puede ser nulo (JSON null) o faltar.
CREATE FUNCTION public._ingesta_ck(v jsonb, tipo text, nulo boolean DEFAULT false)
RETURNS text
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE
    WHEN v IS NULL THEN CASE WHEN nulo THEN NULL ELSE 'FALTANTE' END
    WHEN jsonb_typeof(v) = 'null' THEN CASE WHEN nulo THEN NULL ELSE 'TIPO_INCORRECTO' END
    WHEN tipo = 'entero' THEN CASE WHEN public._ingesta_a_entero(v) IS NULL THEN 'TIPO_INCORRECTO' END
    WHEN tipo = 'texto' THEN CASE WHEN jsonb_typeof(v) <> 'string' THEN 'TIPO_INCORRECTO' END
    WHEN tipo = 'texto_nv' THEN
      CASE WHEN jsonb_typeof(v) <> 'string' THEN 'TIPO_INCORRECTO'
           WHEN btrim(v #>> '{}') = '' THEN 'TEXTO_VACIO' END
    WHEN tipo = 'booleano' THEN CASE WHEN jsonb_typeof(v) <> 'boolean' THEN 'TIPO_INCORRECTO' END
    WHEN tipo = 'numero' THEN CASE WHEN jsonb_typeof(v) <> 'number' THEN 'TIPO_INCORRECTO' END
    WHEN tipo = 'fecha' THEN
      CASE WHEN jsonb_typeof(v) <> 'string' THEN 'TIPO_INCORRECTO'
           WHEN NOT public._ingesta_fecha_valida(v #>> '{}') THEN 'FECHA_INVALIDA' END
    WHEN tipo = 'arreglo' THEN CASE WHEN jsonb_typeof(v) <> 'array' THEN 'TIPO_INCORRECTO' END
    WHEN tipo = 'arreglo_nv' THEN
      CASE WHEN jsonb_typeof(v) <> 'array' THEN 'TIPO_INCORRECTO'
           WHEN jsonb_array_length(v) = 0 THEN 'ARREGLO_VACIO' END
    WHEN tipo = 'objeto' THEN CASE WHEN jsonb_typeof(v) <> 'object' THEN 'TIPO_INCORRECTO' END
    WHEN tipo = 'hash' THEN
      CASE WHEN jsonb_typeof(v) <> 'string' THEN 'TIPO_INCORRECTO'
           WHEN (v #>> '{}') !~ '^[0-9a-f]{64}$' THEN 'FORMATO_INVALIDO' END
    WHEN tipo LIKE 'enum:%' THEN
      CASE WHEN jsonb_typeof(v) <> 'string' THEN 'TIPO_INCORRECTO'
           WHEN NOT ((v #>> '{}') = ANY (string_to_array(substr(tipo, 6), '|'))) THEN 'FUERA_DE_ENUMERACION' END
    ELSE 'TIPO_INCORRECTO'
  END
$$;

-- Respuesta de error de dominio. `detalles` es nulo si no hay.
CREATE FUNCTION public._ingesta_error(p_codigo text, p_mensaje text, p_detalles jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql IMMUTABLE
AS $$
  SELECT jsonb_build_object('ok', false, 'version_rpc', 1, 'codigo', p_codigo,
                            'mensaje', p_mensaje, 'detalles', p_detalles)
$$;

-- Forma mínima del documento: solo lo que la ingesta usa y lo que protege la integridad de la base
-- (tipos, enumeraciones, claves duplicadas, referencias de resultados a actividades, coherencia del
-- acceso). No toca ninguna tabla. Devuelve hasta 20 problemas `{ruta, problema}` en orden de
-- documento, sin valores. Lo demás (notas fuera de rango, hash, texto normalizado, extensiones,
-- propiedades desconocidas) lo valida la skill con el validador del contrato.
CREATE FUNCTION public._ingesta_forma(p jsonb)
RETURNS jsonb
LANGUAGE sql STABLE
AS $$
WITH
raiz(ord, ruta, problema) AS (
  SELECT * FROM (VALUES
    (ARRAY[0, 1],  '/generado',                  public._ingesta_ck(p -> 'generado', 'objeto')),
    (ARRAY[0, 2],  '/generado/hash',             public._ingesta_ck(p #> '{generado,hash}', 'hash')),
    (ARRAY[0, 3],  '/generado/herramienta',      public._ingesta_ck(p #> '{generado,herramienta}', 'texto_nv')),
    (ARRAY[0, 4],  '/generado/modo',             public._ingesta_ck(p #> '{generado,modo}', 'enum:tutor|materia|coordinacion')),
    (ARRAY[0, 5],  '/fecha_corte',               public._ingesta_ck(p -> 'fecha_corte', 'fecha')),
    (ARRAY[0, 6],  '/campus',                    public._ingesta_ck(p -> 'campus', 'objeto')),
    (ARRAY[0, 7],  '/campus/alias',              public._ingesta_ck(p #> '{campus,alias}', 'texto_nv')),
    (ARRAY[0, 8],  '/dictado',                   public._ingesta_ck(p -> 'dictado', 'objeto')),
    (ARRAY[0, 9],  '/dictado/moodle_course_id',  public._ingesta_ck(p #> '{dictado,moodle_course_id}', 'entero')),
    (ARRAY[0, 10], '/dictado/materia_codigo',    public._ingesta_ck(p #> '{dictado,materia_codigo}', 'texto_nv')),
    (ARRAY[0, 11], '/dictado/periodo',           public._ingesta_ck(p #> '{dictado,periodo}', 'texto_nv')),
    (ARRAY[0, 12], '/dictado/carrera_codigo',    public._ingesta_ck(p #> '{dictado,carrera_codigo}', 'texto_nv', true)),
    (ARRAY[0, 13], '/actividades',               public._ingesta_ck(p -> 'actividades', 'arreglo')),
    (ARRAY[0, 14], '/comisiones',                public._ingesta_ck(p -> 'comisiones', 'arreglo_nv'))
  ) v(ord, ruta, problema)
  WHERE problema IS NOT NULL
),
acts AS (
  SELECT (a.i - 1)::integer AS i, a.e, public._ingesta_a_entero(a.e -> 'cmid') AS cmid
  FROM jsonb_array_elements(public._ingesta_arr(p -> 'actividades')) WITH ORDINALITY a(e, i)
),
prob_act(ord, ruta, problema) AS (
  SELECT ARRAY[1, a.i, x.n], '/actividades/' || a.i || x.campo, x.problema
  FROM acts a
  CROSS JOIN LATERAL (VALUES
    (0, '',          public._ingesta_ck(a.e, 'objeto')),
    (1, '/cmid',     public._ingesta_ck(a.e -> 'cmid', 'entero')),
    (2, '/modulo',   public._ingesta_ck(a.e -> 'modulo', 'enum:assign|quiz|forum|lesson|workshop|otro')),
    (3, '/titulo',   public._ingesta_ck(a.e -> 'titulo', 'texto_nv')),
    (4, '/seccion',  public._ingesta_ck(a.e -> 'seccion', 'texto', true)),
    (5, '/vence',    public._ingesta_ck(a.e -> 'vence', 'fecha', true)),
    (6, '/nota_max', public._ingesta_ck(a.e -> 'nota_max', 'numero', true)),
    (7, '/escala',   public._ingesta_ck(a.e -> 'escala', 'objeto', true)),
    (8, '/visible',  public._ingesta_ck(a.e -> 'visible', 'booleano'))
  ) x(n, campo, problema)
  WHERE x.problema IS NOT NULL AND (x.n = 0 OR jsonb_typeof(a.e) = 'object')
  UNION ALL
  SELECT ARRAY[1, d.i, 99], '/actividades/' || d.i, 'ACTIVIDAD_DUPLICADA'
  FROM (SELECT i, row_number() OVER (PARTITION BY cmid ORDER BY i) AS n FROM acts WHERE cmid IS NOT NULL) d
  WHERE d.n > 1
),
coms AS (
  SELECT (c.i - 1)::integer AS i, c.e, public._ingesta_a_entero(c.e -> 'moodle_group_id') AS grupo
  FROM jsonb_array_elements(public._ingesta_arr(p -> 'comisiones')) WITH ORDINALITY c(e, i)
),
prob_com(ord, ruta, problema) AS (
  SELECT ARRAY[2, c.i, x.n], '/comisiones/' || c.i || x.campo, x.problema
  FROM coms c
  CROSS JOIN LATERAL (VALUES
    (0, '',                 public._ingesta_ck(c.e, 'objeto')),
    (1, '/moodle_group_id', public._ingesta_ck(c.e -> 'moodle_group_id', 'entero')),
    (2, '/nombre',          public._ingesta_ck(c.e -> 'nombre', 'texto_nv')),
    (3, '/docentes',        public._ingesta_ck(c.e -> 'docentes', 'arreglo')),
    (4, '/alumnos',         public._ingesta_ck(c.e -> 'alumnos', 'arreglo'))
  ) x(n, campo, problema)
  WHERE x.problema IS NOT NULL AND (x.n = 0 OR jsonb_typeof(c.e) = 'object')
  UNION ALL
  SELECT ARRAY[2, d.i, 99], '/comisiones/' || d.i, 'COMISION_DUPLICADA'
  FROM (SELECT i, row_number() OVER (PARTITION BY grupo ORDER BY i) AS n FROM coms WHERE grupo IS NOT NULL) d
  WHERE d.n > 1
),
docs AS (
  SELECT c.i AS ci, (d.i - 1)::integer AS di, d.e, public._ingesta_a_entero(d.e -> 'moodle_user_id') AS usuario
  FROM coms c
  CROSS JOIN LATERAL jsonb_array_elements(public._ingesta_arr(c.e -> 'docentes')) WITH ORDINALITY d(e, i)
),
prob_doc(ord, ruta, problema) AS (
  SELECT ARRAY[2, d.ci, 100, d.di, x.n], '/comisiones/' || d.ci || '/docentes/' || d.di || x.campo, x.problema
  FROM docs d
  CROSS JOIN LATERAL (VALUES
    (0, '',                public._ingesta_ck(d.e, 'objeto')),
    (1, '/moodle_user_id', public._ingesta_ck(d.e -> 'moodle_user_id', 'entero')),
    (2, '/nombre',         public._ingesta_ck(d.e -> 'nombre', 'texto_nv')),
    (3, '/rol',            public._ingesta_ck(d.e -> 'rol', 'enum:tutor|profesor|coordinador|otro'))
  ) x(n, campo, problema)
  WHERE x.problema IS NOT NULL AND (x.n = 0 OR jsonb_typeof(d.e) = 'object')
  UNION ALL
  SELECT ARRAY[2, q.ci, 100, q.di, 99], '/comisiones/' || q.ci || '/docentes/' || q.di, 'DOCENTE_DUPLICADO'
  FROM (SELECT ci, di, row_number() OVER (PARTITION BY ci, usuario ORDER BY di) AS n
          FROM docs WHERE usuario IS NOT NULL) q
  WHERE q.n > 1
),
alus AS (
  SELECT c.i AS ci, (a.i - 1)::integer AS ai, a.e, public._ingesta_a_entero(a.e -> 'moodle_user_id') AS usuario
  FROM coms c
  CROSS JOIN LATERAL jsonb_array_elements(public._ingesta_arr(c.e -> 'alumnos')) WITH ORDINALITY a(e, i)
),
prob_alu(ord, ruta, problema) AS (
  SELECT ARRAY[2, a.ci, 101, a.ai, x.n], '/comisiones/' || a.ci || '/alumnos/' || a.ai || x.campo, x.problema
  FROM alus a
  CROSS JOIN LATERAL (VALUES
    (0,  '',                       public._ingesta_ck(a.e, 'objeto')),
    (1,  '/moodle_user_id',        public._ingesta_ck(a.e -> 'moodle_user_id', 'entero')),
    (2,  '/apellido',              public._ingesta_ck(a.e -> 'apellido', 'texto')),
    (3,  '/nombres',               public._ingesta_ck(a.e -> 'nombres', 'texto')),
    (4,  '/activo_en_moodle',      public._ingesta_ck(a.e -> 'activo_en_moodle', 'booleano')),
    (5,  '/acceso_materia',        public._ingesta_ck(a.e -> 'acceso_materia', 'enum:registrado|nunca|sin_dato')),
    (6,  '/ultimo_acceso_materia', public._ingesta_ck(a.e -> 'ultimo_acceso_materia', 'fecha', true)),
    (7,  '/acceso_campus',         public._ingesta_ck(a.e -> 'acceso_campus', 'enum:registrado|nunca|sin_dato')),
    (8,  '/ultimo_acceso_campus',  public._ingesta_ck(a.e -> 'ultimo_acceso_campus', 'fecha', true)),
    (9,  '/resultados',            public._ingesta_ck(a.e -> 'resultados', 'arreglo')),
    -- La fecha del último acceso existe solo con el estado `registrado`.
    (10, '/ultimo_acceso_materia',
         CASE WHEN a.e ->> 'acceso_materia' IN ('registrado', 'nunca', 'sin_dato')
               AND ((a.e ->> 'acceso_materia') = 'registrado')
                   <> coalesce(jsonb_typeof(a.e -> 'ultimo_acceso_materia') = 'string', false)
              THEN 'ACCESO_INCOHERENTE' END),
    (11, '/ultimo_acceso_campus',
         CASE WHEN a.e ->> 'acceso_campus' IN ('registrado', 'nunca', 'sin_dato')
               AND ((a.e ->> 'acceso_campus') = 'registrado')
                   <> coalesce(jsonb_typeof(a.e -> 'ultimo_acceso_campus') = 'string', false)
              THEN 'ACCESO_INCOHERENTE' END)
  ) x(n, campo, problema)
  WHERE x.problema IS NOT NULL AND (x.n = 0 OR jsonb_typeof(a.e) = 'object')
  UNION ALL
  SELECT ARRAY[2, q.ci, 101, q.ai, 99], '/comisiones/' || q.ci || '/alumnos/' || q.ai, 'ALUMNO_DUPLICADO'
  FROM (SELECT ci, ai, row_number() OVER (PARTITION BY ci, usuario ORDER BY ai) AS n
          FROM alus WHERE usuario IS NOT NULL) q
  WHERE q.n > 1
),
ress AS (
  -- `ok` es el camino rápido: solo los resultados que no pasan el chequeo completo se detallan.
  SELECT a.ci, a.ai, (r.i - 1)::integer AS ri, r.e, public._ingesta_a_entero(r.e -> 'cmid') AS cmid,
         (public._ingesta_ck(r.e, 'objeto') IS NULL
          AND public._ingesta_ck(r.e -> 'cmid', 'entero') IS NULL
          AND public._ingesta_ck(r.e -> 'entrega', 'enum:entregada|borrador|sin_entrega|no_aplica') IS NULL
          AND public._ingesta_ck(r.e -> 'entregada_en', 'fecha', true) IS NULL
          AND public._ingesta_ck(r.e -> 'correccion', 'enum:corregida|pendiente|no_aplica') IS NULL
          AND public._ingesta_ck(r.e -> 'nota', 'numero', true) IS NULL
          AND public._ingesta_ck(r.e -> 'nota_texto', 'texto', true) IS NULL
          AND public._ingesta_ck(r.e -> 'calificada_en', 'fecha', true) IS NULL) AS ok
  FROM alus a
  CROSS JOIN LATERAL jsonb_array_elements(public._ingesta_arr(a.e -> 'resultados')) WITH ORDINALITY r(e, i)
),
prob_res(ord, ruta, problema) AS (
  SELECT ARRAY[2, r.ci, 101, r.ai, 1000 + r.ri, x.n],
         '/comisiones/' || r.ci || '/alumnos/' || r.ai || '/resultados/' || r.ri || x.campo, x.problema
  FROM ress r
  CROSS JOIN LATERAL (VALUES
    (0, '',              public._ingesta_ck(r.e, 'objeto')),
    (1, '/cmid',         public._ingesta_ck(r.e -> 'cmid', 'entero')),
    (2, '/entrega',      public._ingesta_ck(r.e -> 'entrega', 'enum:entregada|borrador|sin_entrega|no_aplica')),
    (3, '/entregada_en', public._ingesta_ck(r.e -> 'entregada_en', 'fecha', true)),
    (4, '/correccion',   public._ingesta_ck(r.e -> 'correccion', 'enum:corregida|pendiente|no_aplica')),
    (5, '/nota',         public._ingesta_ck(r.e -> 'nota', 'numero', true)),
    (6, '/nota_texto',   public._ingesta_ck(r.e -> 'nota_texto', 'texto', true)),
    (7, '/calificada_en', public._ingesta_ck(r.e -> 'calificada_en', 'fecha', true))
  ) x(n, campo, problema)
  WHERE NOT r.ok AND x.problema IS NOT NULL AND (x.n = 0 OR jsonb_typeof(r.e) = 'object')
  UNION ALL
  SELECT ARRAY[2, r.ci, 101, r.ai, 1000 + r.ri, 98],
         '/comisiones/' || r.ci || '/alumnos/' || r.ai || '/resultados/' || r.ri,
         'RESULTADO_ACTIVIDAD_INEXISTENTE'
  FROM ress r
  LEFT JOIN (SELECT DISTINCT cmid FROM acts WHERE cmid IS NOT NULL) a ON a.cmid = r.cmid
  WHERE r.cmid IS NOT NULL AND a.cmid IS NULL
  UNION ALL
  SELECT ARRAY[2, q.ci, 101, q.ai, 1000 + q.ri, 99],
         '/comisiones/' || q.ci || '/alumnos/' || q.ai || '/resultados/' || q.ri, 'RESULTADO_DUPLICADO'
  FROM (SELECT ci, ai, ri, row_number() OVER (PARTITION BY ci, ai, cmid ORDER BY ri) AS n
          FROM ress WHERE cmid IS NOT NULL) q
  WHERE q.n > 1
),
todos AS (
  SELECT * FROM raiz
  UNION ALL SELECT * FROM prob_act
  UNION ALL SELECT * FROM prob_com
  UNION ALL SELECT * FROM prob_doc
  UNION ALL SELECT * FROM prob_alu
  UNION ALL SELECT * FROM prob_res
),
primeros AS (
  SELECT ord, ruta, problema FROM todos ORDER BY ord, problema LIMIT 20
)
SELECT coalesce(jsonb_agg(jsonb_build_object('ruta', ruta, 'problema', problema) ORDER BY ord, problema), '[]'::jsonb)
FROM primeros
$$;

REVOKE ALL ON FUNCTION public._ingesta_arr(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ingesta_a_entero(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ingesta_fecha_valida(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ingesta_ck(jsonb, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ingesta_error(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ingesta_forma(jsonb) FROM PUBLIC, anon, authenticated;
