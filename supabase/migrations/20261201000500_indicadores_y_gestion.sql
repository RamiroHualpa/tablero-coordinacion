-- Indicadores y gestión.
--
-- `indicador_comision` es una tabla y no una vista materializada porque las vistas materializadas
-- no admiten RLS; la rellena el cálculo del change 7. `alerta` la abre y cierra ese cálculo y la
-- gestiona coordinación solo con funciones definidoras (changes 7 y 10). `bitacora` es de solo
-- agregado. `vista_guardada` es del usuario que la crea.

CREATE TABLE public.indicador_comision (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  comision_id          uuid        NOT NULL REFERENCES public.comision (id) ON DELETE RESTRICT,
  fecha                date        NOT NULL,
  snapshot_id          uuid        REFERENCES public.snapshot (id) ON DELETE RESTRICT,
  matriculados         integer     NOT NULL DEFAULT 0 CHECK (matriculados >= 0),
  activos              integer     NOT NULL DEFAULT 0 CHECK (activos >= 0),
  en_riesgo            integer     NOT NULL DEFAULT 0 CHECK (en_riesgo >= 0),
  inactivos            integer     NOT NULL DEFAULT 0 CHECK (inactivos >= 0),
  bajas                integer     NOT NULL DEFAULT 0 CHECK (bajas >= 0),
  tasa_desercion       numeric,
  entregas_al_dia      numeric,
  correccion_pendiente integer     CHECK (correccion_pendiente >= 0),
  espera_max_dias      numeric,
  frescura_horas       numeric,
  calculado_en         timestamptz NOT NULL DEFAULT now(),
  creado_en            timestamptz NOT NULL DEFAULT now(),
  actualizado_en       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT indicador_comision_comision_fecha_uk UNIQUE (comision_id, fecha)
);
CREATE INDEX indicador_comision_snapshot_idx ON public.indicador_comision (snapshot_id);

-- `tipo` no tiene CHECK: el change 7 define los tipos. `clave` identifica la condición (por
-- ejemplo `desercion:<comision_id>`) para abrir y cerrar sin duplicar.
CREATE TABLE public.alerta (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clave          text        NOT NULL CHECK (btrim(clave) <> ''),
  tipo           text        NOT NULL CHECK (btrim(tipo) <> ''),
  nivel          text        NOT NULL CHECK (nivel IN ('aviso', 'critica')),
  ambito         text        NOT NULL CHECK (ambito IN ('comision', 'dictado', 'carrera')),
  ambito_id      uuid        NOT NULL,
  valor          numeric,
  umbral         numeric,
  estado         text        NOT NULL DEFAULT 'abierta'
                   CHECK (estado IN ('abierta', 'en_revision', 'resuelta', 'descartada')),
  responsable_id uuid        REFERENCES public.perfil (user_id) ON DELETE SET NULL,
  notas          text,
  abierta_en     timestamptz NOT NULL DEFAULT now(),
  cerrada_en     timestamptz,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
-- Una sola alerta viva por clave; las resueltas y descartadas se acumulan como historia.
CREATE UNIQUE INDEX alerta_clave_viva_uk ON public.alerta (clave) WHERE estado IN ('abierta', 'en_revision');
CREATE INDEX alerta_ambito_idx ON public.alerta (ambito, ambito_id);
CREATE INDEX alerta_responsable_idx ON public.alerta (responsable_id);

-- El autor no se borra en cascada: un perfil con bitácora se desactiva, no se elimina.
CREATE TABLE public.bitacora (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  ambito         text        NOT NULL CHECK (ambito IN ('comision', 'dictado', 'carrera')),
  ambito_id      uuid        NOT NULL,
  fecha          date        NOT NULL DEFAULT current_date,
  texto          text        NOT NULL CHECK (btrim(texto) <> ''),
  autor_id       uuid        NOT NULL REFERENCES public.perfil (user_id) ON DELETE RESTRICT,
  alerta_id      uuid        REFERENCES public.alerta (id) ON DELETE RESTRICT,
  automatica     boolean     NOT NULL DEFAULT false,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bitacora_ambito_idx ON public.bitacora (ambito, ambito_id, fecha DESC);
CREATE INDEX bitacora_autor_idx ON public.bitacora (autor_id);
CREATE INDEX bitacora_alerta_idx ON public.bitacora (alerta_id);

CREATE TABLE public.vista_guardada (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id     uuid        NOT NULL REFERENCES public.perfil (user_id) ON DELETE CASCADE,
  nombre         text        NOT NULL CHECK (btrim(nombre) <> ''),
  definicion     jsonb       NOT NULL DEFAULT '{}'::jsonb,
  compartida     boolean     NOT NULL DEFAULT false,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vista_guardada_usuario_idx ON public.vista_guardada (usuario_id);

CREATE TRIGGER indicador_comision_sello BEFORE UPDATE ON public.indicador_comision FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER alerta_sello BEFORE UPDATE ON public.alerta FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER bitacora_sello BEFORE UPDATE ON public.bitacora FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER vista_guardada_sello BEFORE UPDATE ON public.vista_guardada FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
