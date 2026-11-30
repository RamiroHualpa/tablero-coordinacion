-- Change 7 (indicadores-y-alertas): columnas y tablas que completa el cálculo.
--
-- Las tablas `estado_alumno`, `indicador_comision` y `alerta` las creó el change 3; este change les
-- agrega columnas (IF NOT EXISTS: la migración se puede aplicar dos veces) y crea los agregados por
-- dictado y por carrera. Nadie del tablero escribe estas tablas: las llena el cálculo.

-- Banderas de la clasificación del último snapshot. `clasificacion` y `motivos` ya existen.
ALTER TABLE public.estado_alumno
  ADD COLUMN IF NOT EXISTS es_activo boolean,
  ADD COLUMN IF NOT EXISTS es_en_riesgo boolean,
  ADD COLUMN IF NOT EXISTS es_inactivo boolean,
  ADD COLUMN IF NOT EXISTS nunca_abrio boolean,
  ADD COLUMN IF NOT EXISTS racha_sin_entregar integer CHECK (racha_sin_entregar >= 0);

ALTER TABLE public.indicador_comision
  ADD COLUMN IF NOT EXISTS fecha_corte timestamptz,
  ADD COLUMN IF NOT EXISTS sin_dato_acceso integer NOT NULL DEFAULT 0 CHECK (sin_dato_acceso >= 0),
  ADD COLUMN IF NOT EXISTS base_inicial integer CHECK (base_inicial >= 0),
  ADD COLUMN IF NOT EXISTS desertores integer CHECK (desertores >= 0),
  ADD COLUMN IF NOT EXISTS base_tardia boolean,
  ADD COLUMN IF NOT EXISTS entregas_esperadas integer CHECK (entregas_esperadas >= 0),
  ADD COLUMN IF NOT EXISTS entregas_hechas integer CHECK (entregas_hechas >= 0);

-- `detalle` solo lleva recuentos, claves de actividad y banderas: nunca datos de personas.
ALTER TABLE public.alerta
  ADD COLUMN IF NOT EXISTS detalle jsonb,
  ADD COLUMN IF NOT EXISTS condicion_vigente boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS evaluada_en timestamptz,
  ADD COLUMN IF NOT EXISTS cerrada_automaticamente boolean NOT NULL DEFAULT false;

-- Última fila por clave: la usa la sincronización de alertas.
CREATE INDEX IF NOT EXISTS alerta_clave_abierta_idx ON public.alerta (clave, abierta_en DESC);

-- Agregados ponderados. Las tasas se calculan sobre las sumas, nunca promediando tasas.
CREATE TABLE IF NOT EXISTS public.indicador_dictado (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  dictado_id           uuid        NOT NULL REFERENCES public.dictado (id) ON DELETE RESTRICT,
  fecha                date        NOT NULL,
  matriculados         integer     NOT NULL DEFAULT 0 CHECK (matriculados >= 0),
  activos              integer     NOT NULL DEFAULT 0 CHECK (activos >= 0),
  en_riesgo            integer     NOT NULL DEFAULT 0 CHECK (en_riesgo >= 0),
  inactivos            integer     NOT NULL DEFAULT 0 CHECK (inactivos >= 0),
  bajas                integer     NOT NULL DEFAULT 0 CHECK (bajas >= 0),
  sin_dato_acceso      integer     NOT NULL DEFAULT 0 CHECK (sin_dato_acceso >= 0),
  base_inicial         integer     NOT NULL DEFAULT 0 CHECK (base_inicial >= 0),
  desertores           integer     NOT NULL DEFAULT 0 CHECK (desertores >= 0),
  base_tardia          boolean     NOT NULL DEFAULT false,
  tasa_desercion       numeric,
  entregas_esperadas   integer     NOT NULL DEFAULT 0 CHECK (entregas_esperadas >= 0),
  entregas_hechas      integer     NOT NULL DEFAULT 0 CHECK (entregas_hechas >= 0),
  entregas_al_dia      numeric,
  correccion_pendiente integer     NOT NULL DEFAULT 0 CHECK (correccion_pendiente >= 0),
  espera_max_dias      numeric,
  frescura_horas       numeric,
  comisiones_con_datos integer     NOT NULL DEFAULT 0 CHECK (comisiones_con_datos >= 0),
  comisiones_totales   integer     NOT NULL DEFAULT 0 CHECK (comisiones_totales >= 0),
  calculado_en         timestamptz NOT NULL DEFAULT now(),
  creado_en            timestamptz NOT NULL DEFAULT now(),
  actualizado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT indicador_dictado_dictado_fecha_uk UNIQUE (dictado_id, fecha)
);

CREATE TABLE IF NOT EXISTS public.indicador_carrera (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  carrera_id           uuid        NOT NULL REFERENCES public.carrera (id) ON DELETE RESTRICT,
  fecha                date        NOT NULL,
  matriculados         integer     NOT NULL DEFAULT 0 CHECK (matriculados >= 0),
  activos              integer     NOT NULL DEFAULT 0 CHECK (activos >= 0),
  en_riesgo            integer     NOT NULL DEFAULT 0 CHECK (en_riesgo >= 0),
  inactivos            integer     NOT NULL DEFAULT 0 CHECK (inactivos >= 0),
  bajas                integer     NOT NULL DEFAULT 0 CHECK (bajas >= 0),
  sin_dato_acceso      integer     NOT NULL DEFAULT 0 CHECK (sin_dato_acceso >= 0),
  base_inicial         integer     NOT NULL DEFAULT 0 CHECK (base_inicial >= 0),
  desertores           integer     NOT NULL DEFAULT 0 CHECK (desertores >= 0),
  base_tardia          boolean     NOT NULL DEFAULT false,
  tasa_desercion       numeric,
  entregas_esperadas   integer     NOT NULL DEFAULT 0 CHECK (entregas_esperadas >= 0),
  entregas_hechas      integer     NOT NULL DEFAULT 0 CHECK (entregas_hechas >= 0),
  entregas_al_dia      numeric,
  correccion_pendiente integer     NOT NULL DEFAULT 0 CHECK (correccion_pendiente >= 0),
  espera_max_dias      numeric,
  frescura_horas       numeric,
  comisiones_con_datos integer     NOT NULL DEFAULT 0 CHECK (comisiones_con_datos >= 0),
  comisiones_totales   integer     NOT NULL DEFAULT 0 CHECK (comisiones_totales >= 0),
  calculado_en         timestamptz NOT NULL DEFAULT now(),
  creado_en            timestamptz NOT NULL DEFAULT now(),
  actualizado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT indicador_carrera_carrera_fecha_uk UNIQUE (carrera_id, fecha)
);

DROP TRIGGER IF EXISTS indicador_dictado_sello ON public.indicador_dictado;
CREATE TRIGGER indicador_dictado_sello BEFORE UPDATE ON public.indicador_dictado
  FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
DROP TRIGGER IF EXISTS indicador_carrera_sello ON public.indicador_carrera;
CREATE TRIGGER indicador_carrera_sello BEFORE UPDATE ON public.indicador_carrera
  FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();

-- Sin política no hay filas para nadie: las políticas de lectura llegan en la migración de permisos.
ALTER TABLE public.indicador_dictado ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.indicador_carrera ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.indicador_dictado FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.indicador_carrera FROM PUBLIC, anon, authenticated;
