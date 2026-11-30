-- Hechos: lo que informa Moodle y escribe solo la ingesta (change 4) mediante funciones
-- `security definer`. Todas las claves hacia el catálogo y entre hechos son ON DELETE RESTRICT:
-- nada borra datos en cascada, la baja es un estado.
--
-- `comision_id` se repite en resultado, resultado_historial y estado_alumno para que la política
-- de lectura compare contra un conjunto sin unir con `inscripcion`; una clave foránea compuesta
-- (inscripcion_id, comision_id) garantiza que nunca difiera de la comisión de la inscripción.

CREATE TABLE public.alumno (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  campus_id      uuid        NOT NULL REFERENCES public.campus (id) ON DELETE RESTRICT,
  moodle_user_id integer     NOT NULL CHECK (moodle_user_id > 0),
  apellido       text        NOT NULL,
  nombres        text        NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alumno_campus_usuario_uk UNIQUE (campus_id, moodle_user_id)
);

CREATE TABLE public.inscripcion (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  alumno_id         uuid        NOT NULL REFERENCES public.alumno (id) ON DELETE RESTRICT,
  comision_id       uuid        NOT NULL REFERENCES public.comision (id) ON DELETE RESTRICT,
  estado            text        NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'baja')),
  motivo_baja       text        CHECK (motivo_baja IN ('suspendido_en_moodle', 'ausente_del_snapshot')),
  baja_en           timestamptz,
  primera_vez_visto timestamptz NOT NULL DEFAULT now(),
  ultima_vez_visto  timestamptz NOT NULL DEFAULT now(),
  creado_en         timestamptz NOT NULL DEFAULT now(),
  actualizado_en    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inscripcion_alumno_comision_uk UNIQUE (alumno_id, comision_id),
  CONSTRAINT inscripcion_id_comision_uk UNIQUE (id, comision_id)
);
CREATE INDEX inscripcion_comision_idx ON public.inscripcion (comision_id);

CREATE TABLE public.snapshot (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  dictado_id       uuid        NOT NULL REFERENCES public.dictado (id) ON DELETE RESTRICT,
  comision_id      uuid        NOT NULL REFERENCES public.comision (id) ON DELETE RESTRICT,
  fecha_corte      timestamptz NOT NULL,
  modo             text        NOT NULL CHECK (modo IN ('tutor', 'materia', 'coordinacion')),
  subido_por       uuid        REFERENCES auth.users (id) ON DELETE SET NULL,
  subido_en        timestamptz NOT NULL DEFAULT now(),
  version_contrato text        NOT NULL,
  herramienta      text        NOT NULL,
  hash             char(64)    NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$'),
  resumen          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  errores          jsonb,
  estado           text        NOT NULL CHECK (estado IN ('aplicado', 'rechazado')),
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now()
);
-- Idempotencia: solo los snapshots aplicados son únicos por comisión y hash; los rechazados
-- pueden repetirse.
CREATE UNIQUE INDEX snapshot_comision_hash_aplicado_uk ON public.snapshot (comision_id, hash) WHERE estado = 'aplicado';
CREATE INDEX snapshot_comision_corte_idx ON public.snapshot (comision_id, fecha_corte DESC);
CREATE INDEX snapshot_dictado_idx ON public.snapshot (dictado_id);
CREATE INDEX snapshot_subido_por_idx ON public.snapshot (subido_por);

CREATE TABLE public.resultado (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  inscripcion_id uuid        NOT NULL,
  actividad_id   uuid        NOT NULL REFERENCES public.actividad (id) ON DELETE RESTRICT,
  comision_id    uuid        NOT NULL,
  entrega        text        NOT NULL CHECK (entrega IN ('entregada', 'borrador', 'sin_entrega', 'no_aplica')),
  entregada_en   timestamptz,
  correccion     text        NOT NULL CHECK (correccion IN ('corregida', 'pendiente', 'no_aplica')),
  nota           numeric,
  nota_texto     text,
  calificada_en  timestamptz,
  snapshot_id    uuid        NOT NULL REFERENCES public.snapshot (id) ON DELETE RESTRICT,
  vigente_desde  timestamptz NOT NULL DEFAULT now(),
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT resultado_inscripcion_actividad_uk UNIQUE (inscripcion_id, actividad_id),
  CONSTRAINT resultado_inscripcion_fk FOREIGN KEY (inscripcion_id, comision_id)
    REFERENCES public.inscripcion (id, comision_id) ON DELETE RESTRICT
);
CREATE INDEX resultado_comision_idx ON public.resultado (comision_id);
CREATE INDEX resultado_actividad_idx ON public.resultado (actividad_id);
CREATE INDEX resultado_snapshot_idx ON public.resultado (snapshot_id);

-- Estado anterior de un resultado: la línea de tiempo completa es el historial ordenado más la
-- fila vigente de `resultado`.
CREATE TABLE public.resultado_historial (
  id                          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  resultado_id                uuid        NOT NULL REFERENCES public.resultado (id) ON DELETE RESTRICT,
  inscripcion_id              uuid        NOT NULL,
  actividad_id                uuid        NOT NULL REFERENCES public.actividad (id) ON DELETE RESTRICT,
  comision_id                 uuid        NOT NULL,
  entrega                     text        NOT NULL CHECK (entrega IN ('entregada', 'borrador', 'sin_entrega', 'no_aplica')),
  entregada_en                timestamptz,
  correccion                  text        NOT NULL CHECK (correccion IN ('corregida', 'pendiente', 'no_aplica')),
  nota                        numeric,
  nota_texto                  text,
  calificada_en               timestamptz,
  vigente_desde               timestamptz NOT NULL,
  vigente_hasta               timestamptz NOT NULL,
  reemplazado_por_snapshot_id uuid        NOT NULL REFERENCES public.snapshot (id) ON DELETE RESTRICT,
  creado_en                   timestamptz NOT NULL DEFAULT now(),
  actualizado_en              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT resultado_historial_inscripcion_fk FOREIGN KEY (inscripcion_id, comision_id)
    REFERENCES public.inscripcion (id, comision_id) ON DELETE RESTRICT
);
CREATE INDEX resultado_historial_comision_idx ON public.resultado_historial (comision_id);
CREATE INDEX resultado_historial_resultado_idx ON public.resultado_historial (resultado_id, vigente_hasta DESC);

-- Serie temporal: una fila por snapshot e inscripción. `clasificacion` y `motivos` nacen nulos y
-- los completa el cálculo de indicadores (change 7); los accesos los escribe la ingesta (change 4).
CREATE TABLE public.estado_alumno (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id           uuid        NOT NULL REFERENCES public.snapshot (id) ON DELETE RESTRICT,
  inscripcion_id        uuid        NOT NULL,
  comision_id           uuid        NOT NULL,
  fecha_corte           timestamptz NOT NULL,
  activo_en_moodle      boolean     NOT NULL,
  acceso_materia        text        NOT NULL DEFAULT 'sin_dato' CHECK (acceso_materia IN ('registrado', 'nunca', 'sin_dato')),
  ultimo_acceso_materia timestamptz,
  acceso_campus         text        NOT NULL DEFAULT 'sin_dato' CHECK (acceso_campus IN ('registrado', 'nunca', 'sin_dato')),
  ultimo_acceso_campus  timestamptz,
  entregadas            integer     NOT NULL DEFAULT 0 CHECK (entregadas >= 0),
  vencidas_sin_entregar integer     NOT NULL DEFAULT 0 CHECK (vencidas_sin_entregar >= 0),
  dias_sin_abrir        integer,
  clasificacion         text        CHECK (clasificacion IN ('activo', 'en_riesgo', 'inactivo', 'baja')),
  motivos               text[],
  creado_en             timestamptz NOT NULL DEFAULT now(),
  actualizado_en        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT estado_alumno_snapshot_inscripcion_uk UNIQUE (snapshot_id, inscripcion_id),
  CONSTRAINT estado_alumno_inscripcion_fk FOREIGN KEY (inscripcion_id, comision_id)
    REFERENCES public.inscripcion (id, comision_id) ON DELETE RESTRICT,
  -- Regla del contrato (ACCESO_INCOHERENTE): la fecha solo se informa con `registrado`.
  CONSTRAINT estado_alumno_acceso_materia_coherente
    CHECK ((acceso_materia = 'registrado') = (ultimo_acceso_materia IS NOT NULL)),
  CONSTRAINT estado_alumno_acceso_campus_coherente
    CHECK ((acceso_campus = 'registrado') = (ultimo_acceso_campus IS NOT NULL))
);
CREATE INDEX estado_alumno_comision_idx ON public.estado_alumno (comision_id);
CREATE INDEX estado_alumno_inscripcion_corte_idx ON public.estado_alumno (inscripcion_id, fecha_corte DESC);

CREATE TRIGGER alumno_sello BEFORE UPDATE ON public.alumno FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER inscripcion_sello BEFORE UPDATE ON public.inscripcion FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER snapshot_sello BEFORE UPDATE ON public.snapshot FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER resultado_sello BEFORE UPDATE ON public.resultado FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER resultado_historial_sello BEFORE UPDATE ON public.resultado_historial FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER estado_alumno_sello BEFORE UPDATE ON public.estado_alumno FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
