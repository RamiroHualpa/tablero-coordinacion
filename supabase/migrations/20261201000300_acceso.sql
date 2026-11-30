-- Acceso: perfil (un perfil por usuario de auth.users), alcance (dónde de la jerarquía) y
-- rol_capacidad (qué puede hacer cada rol).
--
-- No hay disparador de alta de perfil sobre auth.users: el registro es cerrado y el administrador
-- crea el perfil y los alcances (spec registro-cerrado).

CREATE TABLE public.perfil (
  user_id        uuid        PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  nombre         text        NOT NULL CHECK (btrim(nombre) <> ''),
  rol            text        NOT NULL
                   CHECK (rol IN ('admin', 'coordinacion_carrera', 'coordinacion_materia', 'tutor', 'lectura')),
  activo         boolean     NOT NULL DEFAULT true,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.alcance (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid        NOT NULL REFERENCES public.perfil (user_id) ON DELETE CASCADE,
  tipo           text        NOT NULL CHECK (tipo IN ('carrera', 'dictado', 'comision')),
  -- Polimórfico: apunta a carrera, dictado o comision según `tipo`; lo verifica un disparador.
  ref_id         uuid        NOT NULL,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alcance_usuario_tipo_ref_uk UNIQUE (user_id, tipo, ref_id)
);

-- Tabla de pertenencia: clave primaria compuesta, sin `id`.
CREATE TABLE public.rol_capacidad (
  rol            text        NOT NULL
                   CHECK (rol IN ('admin', 'coordinacion_carrera', 'coordinacion_materia', 'tutor', 'lectura')),
  capacidad      text        NOT NULL
                   CHECK (capacidad IN ('ingestar', 'catalogo_escribir', 'gestion_escribir', 'usuarios_administrar')),
  creado_en      timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rol, capacidad)
);

-- Matriz de la spec roles-y-alcances. Cambiar quién puede qué es cambiar estas filas en una
-- migración nueva, no reescribir políticas.
INSERT INTO public.rol_capacidad (rol, capacidad) VALUES
  ('admin', 'ingestar'),
  ('admin', 'catalogo_escribir'),
  ('admin', 'gestion_escribir'),
  ('admin', 'usuarios_administrar'),
  ('coordinacion_carrera', 'ingestar'),
  ('coordinacion_carrera', 'catalogo_escribir'),
  ('coordinacion_carrera', 'gestion_escribir'),
  ('coordinacion_materia', 'ingestar'),
  ('coordinacion_materia', 'gestion_escribir'),
  ('tutor', 'ingestar');

-- El ref_id de un alcance debe existir en la tabla que corresponde al tipo.
CREATE FUNCTION public.validar_alcance_ref()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  existe boolean;
BEGIN
  IF NEW.tipo = 'carrera' THEN
    SELECT EXISTS (SELECT 1 FROM public.carrera WHERE id = NEW.ref_id) INTO existe;
  ELSIF NEW.tipo = 'dictado' THEN
    SELECT EXISTS (SELECT 1 FROM public.dictado WHERE id = NEW.ref_id) INTO existe;
  ELSIF NEW.tipo = 'comision' THEN
    SELECT EXISTS (SELECT 1 FROM public.comision WHERE id = NEW.ref_id) INTO existe;
  ELSE
    existe := false;
  END IF;
  IF NOT existe THEN
    RAISE EXCEPTION 'El alcance de tipo % apunta a un identificador que no existe', NEW.tipo
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

-- Nunca puede quedar el sistema sin un administrador activo.
CREATE FUNCTION public.proteger_ultimo_administrador()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.rol = 'admin' AND OLD.activo
     AND (TG_OP = 'DELETE' OR NEW.rol <> 'admin' OR NOT NEW.activo)
     AND NOT EXISTS (
       SELECT 1 FROM public.perfil
       WHERE rol = 'admin' AND activo AND user_id <> OLD.user_id
     )
  THEN
    RAISE EXCEPTION 'Debe quedar al menos un administrador activo'
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validar_alcance_ref() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.proteger_ultimo_administrador() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER alcance_ref_valida
  BEFORE INSERT OR UPDATE OF tipo, ref_id ON public.alcance
  FOR EACH ROW EXECUTE FUNCTION public.validar_alcance_ref();
CREATE TRIGGER perfil_ultimo_admin
  BEFORE UPDATE OR DELETE ON public.perfil
  FOR EACH ROW EXECUTE FUNCTION public.proteger_ultimo_administrador();

CREATE TRIGGER perfil_sello BEFORE UPDATE ON public.perfil FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER alcance_sello BEFORE UPDATE ON public.alcance FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
CREATE TRIGGER rol_capacidad_sello BEFORE UPDATE ON public.rol_capacidad FOR EACH ROW EXECUTE FUNCTION public.tocar_actualizado_en();
