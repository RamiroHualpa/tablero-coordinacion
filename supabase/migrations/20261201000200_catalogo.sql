-- Catálogo académico: lo administra coordinación; la ingesta (change 4) puede dar de alta
-- comisiones, docentes y actividades. Ninguna FK del catálogo borra en cascada: nada se elimina,
-- se desactiva con `estado`.

CREATE TABLE public.carrera (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo         text        NOT NULL UNIQUE CHECK (btrim(codigo) <> ''),
  nombre         text        NOT NULL CHECK (btrim(nombre) <> ''),
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.campus (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  alias          text        NOT NULL UNIQUE CHECK (btrim(alias) <> ''),
  url            text        NOT NULL CHECK (btrim(url) <> ''),
  sede           text        NOT NULL CHECK (btrim(sede) <> ''),
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.periodo (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo         text        NOT NULL UNIQUE CHECK (btrim(codigo) <> ''),
  nombre         text        NOT NULL CHECK (btrim(nombre) <> ''),
  inicio         date        NOT NULL,
  fin            date        NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT periodo_fin_posterior CHECK (fin >= inicio)
);

CREATE TABLE public.materia (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  carrera_id     uuid        NOT NULL REFERENCES public.carrera (id) ON DELETE RESTRICT,
  codigo         text        NOT NULL CHECK (btrim(codigo) <> ''),
  nombre         text        NOT NULL CHECK (btrim(nombre) <> ''),
  anio_plan      smallint    CHECK (anio_plan > 0),
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT materia_carrera_codigo_uk UNIQUE (carrera_id, codigo)
);

CREATE TABLE public.dictado (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  materia_id       uuid        NOT NULL REFERENCES public.materia (id) ON DELETE RESTRICT,
  periodo_id       uuid        NOT NULL REFERENCES public.periodo (id) ON DELETE RESTRICT,
  campus_id        uuid        NOT NULL REFERENCES public.campus (id) ON DELETE RESTRICT,
  moodle_course_id integer     NOT NULL CHECK (moodle_course_id > 0),
  nombre_curso     text        NOT NULL CHECK (btrim(nombre_curso) <> ''),
  reglas           jsonb       NOT NULL DEFAULT '{}'::jsonb,
  umbrales         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  estado           text        NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'cerrado')),
  creado_en        timestamptz NOT NULL DEFAULT now(),
  actualizado_en   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dictado_campus_curso_uk UNIQUE (campus_id, moodle_course_id)
);
CREATE INDEX dictado_materia_idx ON public.dictado (materia_id);
CREATE INDEX dictado_periodo_idx ON public.dictado (periodo_id);

CREATE TABLE public.comision (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  dictado_id      uuid        NOT NULL REFERENCES public.dictado (id) ON DELETE RESTRICT,
  moodle_group_id integer     NOT NULL CHECK (moodle_group_id > 0),
  nombre          text        NOT NULL CHECK (btrim(nombre) <> ''),
  estado          text        NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'cerrada')),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comision_dictado_grupo_uk UNIQUE (dictado_id, moodle_group_id)
);

CREATE TABLE public.docente_comision (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  comision_id    uuid        NOT NULL REFERENCES public.comision (id) ON DELETE RESTRICT,
  moodle_user_id integer     NOT NULL CHECK (moodle_user_id > 0),
  nombre         text        NOT NULL CHECK (btrim(nombre) <> ''),
  rol            text        NOT NULL CHECK (rol IN ('tutor', 'profesor', 'coordinador', 'otro')),
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT docente_comision_usuario_uk UNIQUE (comision_id, moodle_user_id)
);

CREATE TABLE public.actividad (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  dictado_id           uuid        NOT NULL REFERENCES public.dictado (id) ON DELETE RESTRICT,
  -- Origen Moodle: solo la ingesta las escribe.
  cmid                 integer     NOT NULL CHECK (cmid > 0),
  modulo               text        NOT NULL CHECK (modulo IN ('assign', 'quiz', 'forum', 'lesson', 'workshop', 'otro')),
  titulo               text        NOT NULL CHECK (btrim(titulo) <> ''),
  seccion              text,
  vence                timestamptz,
  nota_max             numeric,
  escala               jsonb,
  visible              boolean     NOT NULL DEFAULT true,
  -- Clasificación: la edita coordinación.
  clave                text        CHECK (clave IS NULL OR btrim(clave) <> ''),
  tipo                 text        NOT NULL DEFAULT 'otro'
                         CHECK (tipo IN ('tp', 'parcial', 'recuperatorio', 'tpi', 'cierre_unidad', 'cuestionario', 'otro')),
  obligatoria          boolean     NOT NULL DEFAULT false,
  aprobacion_min       numeric,
  aprobacion_etiquetas text[],
  incluida             boolean     NOT NULL DEFAULT false,
  clasificada          boolean     NOT NULL DEFAULT false,
  creado_en            timestamptz NOT NULL DEFAULT now(),
  actualizado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT actividad_dictado_cmid_uk UNIQUE (dictado_id, cmid)
);
CREATE UNIQUE INDEX actividad_dictado_clave_uk ON public.actividad (dictado_id, clave) WHERE clave IS NOT NULL;

CREATE TRIGGER carrera_sello BEFORE UPDATE ON public.carrera FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER campus_sello BEFORE UPDATE ON public.campus FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER periodo_sello BEFORE UPDATE ON public.periodo FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER materia_sello BEFORE UPDATE ON public.materia FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER dictado_sello BEFORE UPDATE ON public.dictado FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER comision_sello BEFORE UPDATE ON public.comision FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER docente_comision_sello BEFORE UPDATE ON public.docente_comision FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER actividad_sello BEFORE UPDATE ON public.actividad FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
