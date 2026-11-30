-- Change 3 (base-de-datos-y-acceso): utilidades y convenciones.
--
-- 1. Privilegios por defecto: ninguna tabla, secuencia ni función nueva del esquema public queda
--    abierta a `anon` ni a `authenticated`. Supabase otorga esos privilegios por defecto; aquí se
--    quitan para que cada objeto nuevo parta cerrado y cada change conceda lo que necesita.
-- 2. Disparador común que mantiene `actualizado_en` y protege `creado_en`.

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE FUNCTION public.tocar_actualizado_en()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.creado_en := OLD.creado_en;
  NEW.actualizado_en := now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.tocar_actualizado_en() IS
  'Disparador BEFORE UPDATE común: sella actualizado_en con la hora de la transacción y conserva creado_en.';
