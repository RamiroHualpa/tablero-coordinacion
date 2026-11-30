-- Funciones de alcance: las usan todas las políticas de RLS y los RPC de los changes posteriores.
--
-- Todas son SECURITY DEFINER (leen perfil, alcance y catálogo sin pasar por las políticas, lo que
-- evita la recursión), con search_path fijo, y ejecutables solo por `authenticated`.
--
-- Jerarquía: carrera ⊃ materia ⊃ dictado ⊃ comisión.
--   * «alcanzado» cubre hacia abajo y da acceso a los datos.
--   * «visible» suma los ancestros y da acceso solo al contexto (nombre, reglas, umbrales).
-- Un perfil ausente o inactivo no tiene rol, capacidades ni conjuntos de alcance.

CREATE FUNCTION public.id_usuario()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$ SELECT auth.uid() $$;

CREATE FUNCTION public.perfil_activo()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.perfil WHERE user_id = auth.uid() AND activo)
$$;

CREATE FUNCTION public.rol_usuario()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT rol FROM public.perfil WHERE user_id = auth.uid() AND activo
$$;

CREATE FUNCTION public.es_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.perfil WHERE user_id = auth.uid() AND activo AND rol = 'admin')
$$;

CREATE FUNCTION public.tiene_capacidad(p_cap text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfil p
    JOIN public.rol_capacidad rc ON rc.rol = p.rol
    WHERE p.user_id = auth.uid() AND p.activo AND rc.capacidad = p_cap
  )
$$;

-- Carreras cubiertas por los alcances del usuario; el administrador cubre todas.
CREATE FUNCTION public.carreras_alcanzadas()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT c.id FROM public.carrera c WHERE public.es_admin()
  UNION
  SELECT a.ref_id
  FROM public.alcance a
  JOIN public.perfil p ON p.user_id = a.user_id
  WHERE a.user_id = auth.uid() AND p.activo AND a.tipo = 'carrera'
$$;

-- Dictados con alcance directo más los de las carreras alcanzadas.
CREATE FUNCTION public.dictados_alcanzados()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT a.ref_id
  FROM public.alcance a
  JOIN public.perfil p ON p.user_id = a.user_id
  WHERE a.user_id = auth.uid() AND p.activo AND a.tipo = 'dictado'
  UNION
  SELECT d.id
  FROM public.dictado d
  JOIN public.materia m ON m.id = d.materia_id
  WHERE m.carrera_id IN (SELECT * FROM public.carreras_alcanzadas())
$$;

-- Comisiones con alcance directo más las de los dictados alcanzados.
CREATE FUNCTION public.comisiones_alcanzadas()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT a.ref_id
  FROM public.alcance a
  JOIN public.perfil p ON p.user_id = a.user_id
  WHERE a.user_id = auth.uid() AND p.activo AND a.tipo = 'comision'
  UNION
  SELECT c.id
  FROM public.comision c
  WHERE c.dictado_id IN (SELECT * FROM public.dictados_alcanzados())
$$;

-- Dictados alcanzados más el dictado de cada comisión alcanzada (contexto del tutor).
CREATE FUNCTION public.dictados_visibles()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT * FROM public.dictados_alcanzados()
  UNION
  SELECT c.dictado_id
  FROM public.comision c
  WHERE c.id IN (SELECT * FROM public.comisiones_alcanzadas())
$$;

-- Carreras alcanzadas más la carrera de cada dictado visible.
CREATE FUNCTION public.carreras_visibles()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT * FROM public.carreras_alcanzadas()
  UNION
  SELECT m.carrera_id
  FROM public.dictado d
  JOIN public.materia m ON m.id = d.materia_id
  WHERE d.id IN (SELECT * FROM public.dictados_visibles())
$$;

-- Alumnos con inscripción en una comisión alcanzada; el administrador ve todos.
CREATE FUNCTION public.alumnos_visibles()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT al.id FROM public.alumno al WHERE public.es_admin()
  UNION
  SELECT i.alumno_id
  FROM public.inscripcion i
  WHERE i.comision_id IN (SELECT * FROM public.comisiones_alcanzadas())
$$;

-- ¿Cubre algún alcance del usuario el nodo (tipo, ref)? Para RPC y para alerta y bitacora, cuyo
-- ámbito es polimórfico. Un tipo desconocido o una referencia nula dan falso.
CREATE FUNCTION public.tiene_alcance(p_tipo text, p_ref uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    CASE p_tipo
      WHEN 'carrera'  THEN p_ref IN (SELECT * FROM public.carreras_alcanzadas())
      WHEN 'dictado'  THEN p_ref IN (SELECT * FROM public.dictados_alcanzados())
      WHEN 'comision' THEN p_ref IN (SELECT * FROM public.comisiones_alcanzadas())
      ELSE false
    END,
    false)
$$;

-- Perfiles con nombre y rol (nunca email) que el usuario puede mostrar como autores de bitácora,
-- responsables de alertas o quien subió una carga, sin abrir la lectura de `perfil`:
-- el propio, los de administración (alcance implícito sobre todo), y los que tienen algún alcance
-- que cubre una comisión que el usuario también cubre. Incluye perfiles inactivos para conservar el
-- nombre de quien ya no está. Un perfil ausente o inactivo no ve ninguno.
CREATE FUNCTION public.perfiles_del_alcance()
RETURNS TABLE (user_id uuid, nombre text, rol text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT p.user_id, p.nombre, p.rol
  FROM public.perfil p
  WHERE public.perfil_activo()
    AND (
      public.es_admin()
      OR p.user_id = auth.uid()
      OR p.rol = 'admin'
      OR EXISTS (
        SELECT 1
        FROM public.alcance a
        JOIN public.comision c ON c.id IN (SELECT * FROM public.comisiones_alcanzadas())
        WHERE a.user_id = p.user_id
          AND (
            (a.tipo = 'comision' AND c.id = a.ref_id)
            OR (a.tipo = 'dictado' AND c.dictado_id = a.ref_id)
            OR (a.tipo = 'carrera' AND c.dictado_id IN (
                  SELECT d.id
                  FROM public.dictado d
                  JOIN public.materia m ON m.id = d.materia_id
                  WHERE m.carrera_id = a.ref_id))
          )
      )
    )
$$;

-- Usuarios invitados que todavía no tienen perfil: único lugar donde el tablero ve un email de
-- auth.users, y solo para el administrador (cualquier otro recibe cero filas).
CREATE FUNCTION public.usuarios_sin_perfil()
RETURNS TABLE (user_id uuid, email text, ultimo_ingreso timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT u.id, u.email::text, u.last_sign_in_at
  FROM auth.users u
  WHERE public.es_admin()
    AND NOT EXISTS (SELECT 1 FROM public.perfil p WHERE p.user_id = u.id)
$$;

-- Ejecutables solo por usuarios autenticados.
REVOKE ALL ON FUNCTION public.id_usuario() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.perfil_activo() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rol_usuario() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.es_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tiene_capacidad(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.carreras_alcanzadas() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dictados_alcanzados() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.comisiones_alcanzadas() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dictados_visibles() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.carreras_visibles() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.alumnos_visibles() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tiene_alcance(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.perfiles_del_alcance() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.usuarios_sin_perfil() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.id_usuario() TO authenticated;
GRANT EXECUTE ON FUNCTION public.perfil_activo() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rol_usuario() TO authenticated;
GRANT EXECUTE ON FUNCTION public.es_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.tiene_capacidad(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.carreras_alcanzadas() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dictados_alcanzados() TO authenticated;
GRANT EXECUTE ON FUNCTION public.comisiones_alcanzadas() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dictados_visibles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.carreras_visibles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.alumnos_visibles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.tiene_alcance(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.perfiles_del_alcance() TO authenticated;
GRANT EXECUTE ON FUNCTION public.usuarios_sin_perfil() TO authenticated;
