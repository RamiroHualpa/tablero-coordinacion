# Change 3: base-de-datos-y-acceso

## Why

Toda la información del tablero (catálogo, alumnos, entregas, series, alertas) vive en una sola base PostgreSQL de Supabase que se consulta desde el navegador con la clave pública `anon`. Esa clave es pública por diseño, así que la única barrera entre un tutor y los datos de otra comisión es la seguridad por fila de la propia base. Hay que definirla, probarla por rol y dejarla fija antes de escribir la ingesta o cualquier pantalla; corregir un hueco de RLS con datos reales cargados es mucho más caro y riesgoso.

## What Changes

- **Migraciones SQL** en `supabase/migrations/` con el modelo de la sección 5 de `docs/arquitectura.md`: catálogo, hechos, serie temporal, indicadores, gestión y acceso, con claves, restricciones e índices para el volumen esperado.
- **Roles y alcances**: tablas `perfil`, `alcance` y `rol_capacidad`; jerarquía carrera ⊃ dictado ⊃ comisión; funciones auxiliares (`tiene_alcance`, `comisiones_alcanzadas`, etc.) que usan todas las políticas, y dos funciones de consulta de perfiles (`perfiles_del_alcance()`, `usuarios_sin_perfil()`).
- **Columnas que piden otros changes**: `actividad.aprobacion_etiquetas` (change 6), `bitacora.automatica` (changes 9 y 10) y `estado_alumno.acceso_materia`, `acceso_campus`, `clasificacion` y `motivos` (changes 4, 7 y 8).
- **RLS en todas las tablas**, denegación por defecto, políticas de lectura por alcance y de escritura por rol y capacidad; permisos de columna para que coordinación solo clasifique actividades y no toque los datos que vienen de Moodle.
- **Hechos solo por RPC**: ningún rol del tablero puede insertar, actualizar ni borrar `alumno`, `inscripcion`, `resultado`, `resultado_historial`, `estado_alumno` ni `snapshot`; solo las funciones `security definer` (change 4).
- **Registro cerrado**: sin perfil activo no se ve nada, no hay creación automática de perfiles y solo el administrador asigna rol y alcance.
- **Arnés de pruebas con PGlite** (Vitest): esquema `auth` de reemplazo, ejecución por rol, cargador del catálogo sintético del change 2 y pruebas de aislamiento por rol.

## Capabilities

### New Capabilities

- `esquema-de-datos`: tablas, claves, restricciones, índices y convenciones del modelo relacional de la base.
- `roles-y-alcances`: perfiles, roles, capacidades, alcances jerárquicos y las funciones que los evalúan.
- `seguridad-por-fila`: políticas de RLS, permisos de tabla y de columna, y bloqueo de escritura de hechos.
- `registro-cerrado`: acceso solo para usuarios invitados con perfil asignado por el administrador.
- `arnes-de-pruebas-de-base`: entorno de pruebas SQL sin servicios, por rol, con el esquema real.

### Modified Capabilities

Ninguna.

## Impact

- **Crea**: `supabase/migrations/20261201*.sql`, `supabase/pruebas/` (arnés y pruebas), `supabase/config.toml` (solo `[auth] enable_signup = false` y metadatos), `docs/base-de-datos.md`.
- **Depende de**: change 1 (espacio de trabajo `@tablero/supabase`) y change 2 (catálogo sintético `catalogo.json` y tipos de estados).
- **Lo usan**: change 4 (escribe los hechos con las tablas y funciones de este change), change 7 (rellena `indicador_comision` y `alerta`), change 8 (lee con RLS desde el navegador y consume `perfil` y `alcance` para el login), change 9 (administra catálogo, usuarios y alcances), change 10 (gestiona `alerta` y `bitacora`), changes 11 y 12 (leen `vista_guardada` y los hechos) y change 13 (guía de Supabase, respaldo).
- **Reserva de nombres de migración**: este change usa el prefijo `20261201`; el change 4 usa `20261202`, el change 7 `20261203` y el change 13 `20261213`; los changes 9 a 12, si agregaran migraciones, `20261209` a `20261212`.
- **Sin servicios locales**: PGlite (paquete npm) reemplaza a PostgreSQL y Docker.

## Fuera de alcance

- La función `ingestar_snapshot` y todo lo que escribe hechos (change 4).
- El cálculo de indicadores y alertas (change 7): aquí solo existen sus tablas y permisos.
- La pantalla de login y de administración de usuarios (changes 8 y 9).
- Crear el proyecto de Supabase, invitar usuarios y desactivar el registro en el panel (change 13: guía paso a paso).
- Auditoría de cambios de datos más allá de `creado_en`/`actualizado_en` y de la bitácora de coordinación.
- Cifrado de columnas y enmascarado: la minimización (sin email ni DNI) es la medida de la v1.
