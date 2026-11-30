-- Change 13 (publicacion-y-operacion): `ping()` para el mantenimiento semanal.
--
-- El workflow `keepalive.yml` necesita una llamada con la clave anon que toque la base (para que el
-- proyecto gratuito no se pause por inactividad) sin leer ningún dato. `ping()` devuelve la hora del
-- servidor y nada más: no consulta tablas ni recibe parámetros.
--
-- Es la ÚNICA función de `public` que ejecuta `anon` (el resto de la base sigue cerrada: sin
-- privilegios para anon y sin ejecución pública). Sigue la convención del modelo para las funciones
-- que abre a la API: SECURITY DEFINER con search_path fijo (no hace falta, pero así la auditoría de
-- funciones no necesita una excepción).

CREATE OR REPLACE FUNCTION public.ping()
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT now()
$$;

REVOKE ALL ON FUNCTION public.ping() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ping() TO anon, authenticated;

COMMENT ON FUNCTION public.ping() IS
  'Hora del servidor. Única función ejecutable por anon: la usa el keepalive semanal; no lee tablas.';
