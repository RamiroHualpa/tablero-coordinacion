# Tareas: base-de-datos-y-acceso

## 1. Arnés de pruebas

- [x] 1.1 Agregar `@electric-sql/pglite` y Vitest a `supabase/package.json` y crear `supabase/pruebas/stub_auth.sql` (esquema `auth`, `uid()`, `role()`, `jwt()`, roles `anon`, `authenticated`, `service_role`); verificar con una prueba que `auth.uid()` devuelve el claim fijado y nulo sin claim.
- [x] 1.2 Implementar `crearBase()` (stub + migraciones en orden) y `como(db, usuario, fn)` con `SET LOCAL ROLE` y `ROLLBACK`; verificar que una escritura dentro de `como` no es visible en la prueba siguiente.
- [x] 1.3 Implementar `cargarCatalogo(db, catalogo)` con UUID deterministas desde `contrato/ejemplos/sinteticos/catalogo.json` y `agregarCarreraAjena(db)`; verificar que dos bases distintas generan los mismos UUID.
- [x] 1.4 Implementar `hechos-minimos.ts` (2 comisiones × 3 alumnos × 3 actividades, un alumno en ambas); verificar los conteos con privilegios de dueño.

## 2. Migraciones del catálogo y las utilidades

- [x] 2.1 Escribir `20261201000100_utilidades.sql` (`tocar_actualizado_en`) y `20261201000200_catalogo.sql` con restricciones, unicidades y dominios de la spec; verificar con pruebas de cada unicidad y de `actividad` con valores por defecto.
- [x] 2.2 Escribir la prueba de `actualizado_en` y de claves foráneas `RESTRICT` (borrar comisión con inscripciones); verificar que ambas fallan como se espera.

## 3. Migraciones de acceso

- [x] 3.1 Escribir `20261201000300_acceso.sql` (`perfil`, `alcance`, `rol_capacidad` cargada, disparador de `ref_id` existente y de último administrador); verificar con pruebas de rol inválido, referencia inexistente y último administrador.
- [x] 3.2 Verificar el borrado en cascada desde `auth.users` hacia `perfil` y `alcance`.
- [x] 3.3 Escribir `20261201000600_funciones_de_alcance.sql` con las 14 funciones de la lista del diseño (incluidas `perfiles_del_alcance` y `usuarios_sin_perfil`); verificar cada función para cada rol con el catálogo sintético (cobertura descendente, visibilidad de contexto, perfil inactivo, sin perfil).
- [x] 3.4 Verificar que `anon` no puede ejecutar ninguna función de alcance.
- [x] 3.5 Probar `perfiles_del_alcance()` (tutor, coordinación, `admin`, sin perfil) y `usuarios_sin_perfil()` (solo `admin` ve filas; un tutor recibe cero) con usuarios de `auth.users` del stub sin perfil.

## 4. Migraciones de hechos, indicadores y gestión

- [x] 4.1 Escribir `20261201000400_hechos.sql` con las tablas, unicidades, índices y el índice parcial de `snapshot`, `actividad.aprobacion_etiquetas` y las columnas `acceso_materia`, `acceso_campus`, `clasificacion` y `motivos` de `estado_alumno`; verificar con pruebas de unicidad y de snapshot rechazado repetido.
- [x] 4.2 Escribir `20261201000500_indicadores_y_gestion.sql` con `indicador_comision`, `alerta` (índice parcial por `clave`), `bitacora` (con `automatica`) y `vista_guardada`; verificar estados válidos y la unicidad de alertas abiertas.
- [x] 4.3 Verificar con `EXPLAIN` que la consulta de resultados por comisión usa el índice con 90 000 filas insertadas con privilegios de dueño en la prueba.
- [x] 4.4 Verificar que todas las migraciones se aplican en orden sobre una base vacía y en menos de 5 s.

## 5. Seguridad por fila

- [x] 5.1 Escribir `20261201000700_rls_y_permisos.sql` con `ENABLE ROW LEVEL SECURITY`, las políticas de la tabla del diseño, `GRANT`/`REVOKE` y permisos de columna; verificar con la prueba de auditoría que todas las tablas de `public` tienen RLS.
- [x] 5.2 Escribir las pruebas de lectura por rol (`admin`, `coordinacion_carrera`, `coordinacion_materia`, `tutor`, `lectura`, sin perfil, inactivo) con conteos de cada tabla; verificar que tutor no ve otra comisión, sin perfil no ve nada y coordinación de carrera ve solo su carrera.
- [x] 5.3 Escribir las pruebas de escritura: catálogo (permitidas y denegadas), permisos de columna de `actividad` (incluida `aprobacion_etiquetas`) y `dictado`, hechos bloqueados para todos los roles incluido `admin`, y una función `security definer` de prueba que sí escribe.
- [x] 5.4 Escribir las pruebas de `alerta`, `bitacora` (autor falsificado, inmutabilidad) `vista_guardada` (compartida, ajena) y la inserción de `bitacora` con `automatica`.
- [x] 5.5 Escribir las pruebas de `registro-cerrado`: alta en `auth.users` sin perfil, auto-asignación de rol, escalada por `UPDATE`, lectura del propio perfil inactivo y último administrador.
- [x] 5.6 Escribir la prueba de auditoría de vistas con `security_invoker` y la de cobertura (toda tabla de `public` figura en la matriz de pruebas por rol); verificar que fallan al agregar una tabla o vista de prueba sin declarar.
- [x] 5.7 Agregar el canario de RLS como primera prueba de la suite y verificar que falla si `como` se ejecuta como superusuario.

## 6. Configuración y documentación

- [x] 6.1 Crear `supabase/config.toml` con `[auth] enable_signup = false`; verificar con una prueba que lee el archivo.
- [x] 6.2 Escribir `docs/base-de-datos.md` (diagrama de tablas, matriz de roles y capacidades, funciones de alcance, cómo agregar una tabla con su RLS, cómo correr las pruebas); verificar que los comandos citados corren tal como están escritos.
- [x] 6.3 Ejecutar `npm test -w supabase` en la CI y verificar que termina en menos de 60 s y en verde. (CI de GitHub en c535f5e: 9 archivos en verde en 21,8 s.)

## 7. Cierre del change

- [x] 7.1 Revisar que no hay datos reales en fixtures ni documentación ejecutando la guardia de datos personales; verificar código 0.
- [x] 7.2 Agregar a `THIRD_PARTY_NOTICES.md` PGlite con su licencia; verificar que figura.
