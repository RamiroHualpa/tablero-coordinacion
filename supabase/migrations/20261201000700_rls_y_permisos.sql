-- Seguridad por fila y permisos. Defensa en dos capas: sin privilegio y sin política.
--
--   * Todas las tablas de public tienen RLS habilitada: sin política aplicable, cero filas.
--   * `anon` no recibe nada. `authenticated` recibe solo SELECT donde hay lectura, e INSERT/UPDATE
--     (con lista de columnas cuando corresponde) donde hay escritura; nunca DELETE salvo en perfil,
--     alcance y vista_guardada.
--   * Los hechos (alumno, inscripcion, resultado, resultado_historial, estado_alumno, snapshot,
--     docente_comision, indicador_comision) y `alerta` no tienen privilegios de escritura para el
--     tablero: los escriben funciones SECURITY DEFINER de los changes 4, 7 y 10.
--   * Las políticas usan `col IN (SELECT conjunto())`, subconsulta no correlacionada que se evalúa
--     una vez por consulta, y `(SELECT f())` para los escalares.

-- Punto de partida cerrado: se quita todo lo que Supabase haya otorgado por defecto.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

ALTER TABLE public.carrera             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.periodo             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.materia             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dictado             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comision            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docente_comision    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.actividad           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfil              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alcance             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rol_capacidad       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alumno              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inscripcion         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.snapshot            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resultado           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resultado_historial ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estado_alumno       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.indicador_comision  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerta              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bitacora            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vista_guardada      ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------------------------------

-- carrera: contexto de lectura; solo el administrador escribe.
GRANT SELECT ON public.carrera TO authenticated;
GRANT INSERT (codigo, nombre), UPDATE (codigo, nombre) ON public.carrera TO authenticated;
CREATE POLICY carrera_select ON public.carrera FOR SELECT TO authenticated
  USING (id IN (SELECT public.carreras_visibles()));
CREATE POLICY carrera_insert ON public.carrera FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.es_admin()));
CREATE POLICY carrera_update ON public.carrera FOR UPDATE TO authenticated
  USING ((SELECT public.es_admin())) WITH CHECK ((SELECT public.es_admin()));

-- campus y periodo: los lee cualquier perfil activo; solo el administrador escribe.
GRANT SELECT ON public.campus TO authenticated;
GRANT INSERT (alias, url, sede), UPDATE (alias, url, sede) ON public.campus TO authenticated;
CREATE POLICY campus_select ON public.campus FOR SELECT TO authenticated
  USING ((SELECT public.perfil_activo()));
CREATE POLICY campus_insert ON public.campus FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.es_admin()));
CREATE POLICY campus_update ON public.campus FOR UPDATE TO authenticated
  USING ((SELECT public.es_admin())) WITH CHECK ((SELECT public.es_admin()));

GRANT SELECT ON public.periodo TO authenticated;
GRANT INSERT (codigo, nombre, inicio, fin), UPDATE (codigo, nombre, inicio, fin) ON public.periodo TO authenticated;
CREATE POLICY periodo_select ON public.periodo FOR SELECT TO authenticated
  USING ((SELECT public.perfil_activo()));
CREATE POLICY periodo_insert ON public.periodo FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.es_admin()));
CREATE POLICY periodo_update ON public.periodo FOR UPDATE TO authenticated
  USING ((SELECT public.es_admin())) WITH CHECK ((SELECT public.es_admin()));

-- materia: se lee por visibilidad de carrera; escribe quien tiene catalogo_escribir sobre la carrera.
GRANT SELECT ON public.materia TO authenticated;
GRANT INSERT (carrera_id, codigo, nombre, anio_plan), UPDATE (codigo, nombre, anio_plan) ON public.materia TO authenticated;
CREATE POLICY materia_select ON public.materia FOR SELECT TO authenticated
  USING (carrera_id IN (SELECT public.carreras_visibles()));
CREATE POLICY materia_insert ON public.materia FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_capacidad('catalogo_escribir'))
              AND carrera_id IN (SELECT public.carreras_alcanzadas()));
CREATE POLICY materia_update ON public.materia FOR UPDATE TO authenticated
  USING ((SELECT public.tiene_capacidad('catalogo_escribir'))
         AND carrera_id IN (SELECT public.carreras_alcanzadas()))
  WITH CHECK ((SELECT public.tiene_capacidad('catalogo_escribir'))
              AND carrera_id IN (SELECT public.carreras_alcanzadas()));

-- dictado: se lee por visibilidad; se inserta y actualiza (solo reglas, umbrales y estado) con
-- catalogo_escribir sobre la carrera de su materia.
GRANT SELECT ON public.dictado TO authenticated;
GRANT INSERT (materia_id, periodo_id, campus_id, moodle_course_id, nombre_curso, reglas, umbrales, estado)
  ON public.dictado TO authenticated;
GRANT UPDATE (reglas, umbrales, estado) ON public.dictado TO authenticated;
CREATE POLICY dictado_select ON public.dictado FOR SELECT TO authenticated
  USING (id IN (SELECT public.dictados_visibles()));
CREATE POLICY dictado_insert ON public.dictado FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_capacidad('catalogo_escribir'))
              AND materia_id IN (SELECT m.id FROM public.materia m
                                 WHERE m.carrera_id IN (SELECT public.carreras_alcanzadas())));
CREATE POLICY dictado_update ON public.dictado FOR UPDATE TO authenticated
  USING ((SELECT public.tiene_capacidad('catalogo_escribir'))
         AND id IN (SELECT public.dictados_alcanzados()))
  WITH CHECK ((SELECT public.tiene_capacidad('catalogo_escribir'))
              AND id IN (SELECT public.dictados_alcanzados()));

-- comision: se lee por alcance; se inserta y actualiza (nombre y estado) con catalogo_escribir.
GRANT SELECT ON public.comision TO authenticated;
GRANT INSERT (dictado_id, moodle_group_id, nombre, estado), UPDATE (nombre, estado) ON public.comision TO authenticated;
CREATE POLICY comision_select ON public.comision FOR SELECT TO authenticated
  USING (id IN (SELECT public.comisiones_alcanzadas()));
CREATE POLICY comision_insert ON public.comision FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_capacidad('catalogo_escribir'))
              AND dictado_id IN (SELECT public.dictados_alcanzados()));
CREATE POLICY comision_update ON public.comision FOR UPDATE TO authenticated
  USING ((SELECT public.tiene_capacidad('catalogo_escribir'))
         AND dictado_id IN (SELECT public.dictados_alcanzados()))
  WITH CHECK ((SELECT public.tiene_capacidad('catalogo_escribir'))
              AND dictado_id IN (SELECT public.dictados_alcanzados()));

-- docente_comision: solo lectura por alcance (la escribe la ingesta).
GRANT SELECT ON public.docente_comision TO authenticated;
CREATE POLICY docente_comision_select ON public.docente_comision FOR SELECT TO authenticated
  USING (comision_id IN (SELECT public.comisiones_alcanzadas()));

-- actividad: se lee por visibilidad del dictado; coordinación solo clasifica (columnas de
-- clasificación). Las columnas de origen Moodle y el alta las escribe la ingesta.
GRANT SELECT ON public.actividad TO authenticated;
GRANT UPDATE (clave, tipo, obligatoria, aprobacion_min, aprobacion_etiquetas, incluida, clasificada)
  ON public.actividad TO authenticated;
CREATE POLICY actividad_select ON public.actividad FOR SELECT TO authenticated
  USING (dictado_id IN (SELECT public.dictados_visibles()));
CREATE POLICY actividad_update ON public.actividad FOR UPDATE TO authenticated
  USING ((SELECT public.tiene_capacidad('catalogo_escribir'))
         AND dictado_id IN (SELECT public.dictados_alcanzados()))
  WITH CHECK ((SELECT public.tiene_capacidad('catalogo_escribir'))
              AND dictado_id IN (SELECT public.dictados_alcanzados()));

-- ---------------------------------------------------------------------------------------------
-- Acceso
-- ---------------------------------------------------------------------------------------------

-- perfil y alcance: cada uno lee lo propio (aunque su perfil esté inactivo, para explicar por qué
-- no hay datos); solo usuarios_administrar lee todo y escribe.
GRANT SELECT, DELETE ON public.perfil TO authenticated;
GRANT INSERT (user_id, nombre, rol, activo), UPDATE (nombre, rol, activo) ON public.perfil TO authenticated;
CREATE POLICY perfil_select ON public.perfil FOR SELECT TO authenticated
  USING (user_id = (SELECT public.id_usuario()) OR (SELECT public.tiene_capacidad('usuarios_administrar')));
CREATE POLICY perfil_insert ON public.perfil FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_capacidad('usuarios_administrar')));
CREATE POLICY perfil_update ON public.perfil FOR UPDATE TO authenticated
  USING ((SELECT public.tiene_capacidad('usuarios_administrar')))
  WITH CHECK ((SELECT public.tiene_capacidad('usuarios_administrar')));
CREATE POLICY perfil_delete ON public.perfil FOR DELETE TO authenticated
  USING ((SELECT public.tiene_capacidad('usuarios_administrar')));

GRANT SELECT, DELETE ON public.alcance TO authenticated;
GRANT INSERT (user_id, tipo, ref_id), UPDATE (tipo, ref_id) ON public.alcance TO authenticated;
CREATE POLICY alcance_select ON public.alcance FOR SELECT TO authenticated
  USING (user_id = (SELECT public.id_usuario()) OR (SELECT public.tiene_capacidad('usuarios_administrar')));
CREATE POLICY alcance_insert ON public.alcance FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_capacidad('usuarios_administrar')));
CREATE POLICY alcance_update ON public.alcance FOR UPDATE TO authenticated
  USING ((SELECT public.tiene_capacidad('usuarios_administrar')))
  WITH CHECK ((SELECT public.tiene_capacidad('usuarios_administrar')));
CREATE POLICY alcance_delete ON public.alcance FOR DELETE TO authenticated
  USING ((SELECT public.tiene_capacidad('usuarios_administrar')));

-- rol_capacidad: la lee cualquier perfil activo; nadie la modifica desde el tablero.
GRANT SELECT ON public.rol_capacidad TO authenticated;
CREATE POLICY rol_capacidad_select ON public.rol_capacidad FOR SELECT TO authenticated
  USING ((SELECT public.perfil_activo()));

-- ---------------------------------------------------------------------------------------------
-- Hechos: solo lectura por comisión alcanzada; los escriben funciones SECURITY DEFINER.
-- ---------------------------------------------------------------------------------------------

GRANT SELECT ON public.alumno TO authenticated;
CREATE POLICY alumno_select ON public.alumno FOR SELECT TO authenticated
  USING (id IN (SELECT public.alumnos_visibles()));

GRANT SELECT ON public.inscripcion TO authenticated;
CREATE POLICY inscripcion_select ON public.inscripcion FOR SELECT TO authenticated
  USING (comision_id IN (SELECT public.comisiones_alcanzadas()));

GRANT SELECT ON public.resultado TO authenticated;
CREATE POLICY resultado_select ON public.resultado FOR SELECT TO authenticated
  USING (comision_id IN (SELECT public.comisiones_alcanzadas()));

GRANT SELECT ON public.resultado_historial TO authenticated;
CREATE POLICY resultado_historial_select ON public.resultado_historial FOR SELECT TO authenticated
  USING (comision_id IN (SELECT public.comisiones_alcanzadas()));

GRANT SELECT ON public.estado_alumno TO authenticated;
CREATE POLICY estado_alumno_select ON public.estado_alumno FOR SELECT TO authenticated
  USING (comision_id IN (SELECT public.comisiones_alcanzadas()));

-- snapshot: además de su comisión, quien subió una carga ve la suya (si su perfil sigue activo).
GRANT SELECT ON public.snapshot TO authenticated;
CREATE POLICY snapshot_select ON public.snapshot FOR SELECT TO authenticated
  USING ((SELECT public.perfil_activo())
         AND (comision_id IN (SELECT public.comisiones_alcanzadas())
              OR subido_por = (SELECT public.id_usuario())));

GRANT SELECT ON public.indicador_comision TO authenticated;
CREATE POLICY indicador_comision_select ON public.indicador_comision FOR SELECT TO authenticated
  USING (comision_id IN (SELECT public.comisiones_alcanzadas()));

-- ---------------------------------------------------------------------------------------------
-- Gestión
-- ---------------------------------------------------------------------------------------------

-- alerta: solo lectura por alcance sobre su ámbito. Sin INSERT, UPDATE ni DELETE para
-- `authenticated`: las abre y cierra el cálculo del change 7 y se gestionan solo con las
-- funciones definidoras `gestionar_alerta` / `gestionar_alertas`.
GRANT SELECT ON public.alerta TO authenticated;
CREATE POLICY alerta_select ON public.alerta FOR SELECT TO authenticated
  USING (public.tiene_alcance(ambito, ambito_id));

-- bitacora: de solo agregado. Inserta quien tiene gestion_escribir y alcance sobre el ámbito, como
-- autor de su propia entrada; si cita una alerta, debe poder verla.
GRANT SELECT ON public.bitacora TO authenticated;
GRANT INSERT (ambito, ambito_id, fecha, texto, autor_id, alerta_id, automatica) ON public.bitacora TO authenticated;
CREATE POLICY bitacora_select ON public.bitacora FOR SELECT TO authenticated
  USING (public.tiene_alcance(ambito, ambito_id));
CREATE POLICY bitacora_insert ON public.bitacora FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.tiene_capacidad('gestion_escribir'))
              AND public.tiene_alcance(ambito, ambito_id)
              AND autor_id = (SELECT public.id_usuario())
              AND (alerta_id IS NULL
                   OR EXISTS (SELECT 1 FROM public.alerta al WHERE al.id = bitacora.alerta_id)));

-- vista_guardada: la lee su dueño y, si es compartida, cualquier perfil activo; solo el dueño
-- (con perfil activo) la crea, modifica o borra.
GRANT SELECT, DELETE ON public.vista_guardada TO authenticated;
GRANT INSERT (usuario_id, nombre, definicion, compartida), UPDATE (nombre, definicion, compartida)
  ON public.vista_guardada TO authenticated;
CREATE POLICY vista_guardada_select ON public.vista_guardada FOR SELECT TO authenticated
  USING ((SELECT public.perfil_activo())
         AND (usuario_id = (SELECT public.id_usuario()) OR compartida));
CREATE POLICY vista_guardada_insert ON public.vista_guardada FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.perfil_activo()) AND usuario_id = (SELECT public.id_usuario()));
CREATE POLICY vista_guardada_update ON public.vista_guardada FOR UPDATE TO authenticated
  USING ((SELECT public.perfil_activo()) AND usuario_id = (SELECT public.id_usuario()))
  WITH CHECK ((SELECT public.perfil_activo()) AND usuario_id = (SELECT public.id_usuario()));
CREATE POLICY vista_guardada_delete ON public.vista_guardada FOR DELETE TO authenticated
  USING ((SELECT public.perfil_activo()) AND usuario_id = (SELECT public.id_usuario()));
