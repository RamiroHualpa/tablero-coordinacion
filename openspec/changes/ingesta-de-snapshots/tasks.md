# Tareas: ingesta-de-snapshots

## 1. Ayudantes de prueba

- [x] 1.1 Escribir `registrarCatalogoPara(db, snapshot)` en `supabase/pruebas/` para crear carrera, materia, periodo, campus y dictado a partir de un ejemplo del contrato; verificar que cada ejemplo válido de `contrato/ejemplos/validos/` obtiene su catálogo.
- [x] 1.2 Escribir `escalarSnapshot(snapshot, n)` (réplica de alumnos con identificadores desplazados y hash recalculado con `@tablero/contrato`); verificar que el resultado sigue siendo válido con el validador TypeScript.
- [x] 1.3 Escribir el ayudante `llamarIngesta(db, usuario, snapshot, opciones?)` sobre `como`; verificar que devuelve el objeto JSON de la respuesta.

## 2. Validación mínima y entrada

- [x] 2.1 Escribir `20261202000100_ingesta_funciones_internas.sql` con `_ingesta_forma` (tipos, enumeraciones, claves duplicadas, referencias de resultados, hash con patrón, hasta 20 detalles sin valores personales); verificar con una prueba por tipo de problema.
- [x] 2.2 Crear el esqueleto de `ingestar_snapshot` (identidad, perfil, capacidad, tamaño, contrato, versión, forma, fecha de corte, respuesta uniforme) en `20261202000200_ingestar_snapshot.sql` con `REVOKE` de `public` y `anon`; verificar con pruebas de `NO_AUTENTICADO`, `SIN_PERFIL`, `SIN_PERMISO`, `SNAPSHOT_DEMASIADO_GRANDE`, `CONTRATO_DESCONOCIDO`, `VERSION_NO_SOPORTADA`, `FORMA_INVALIDA` y `FECHA_CORTE_FUTURA`.
- [x] 2.3 Verificar que `anon` no ejecuta la función y que `INSERT` directo en `resultado` sigue denegado.

## 3. Catálogo y alcance

- [x] 3.1 Implementar la resolución de campus y dictado, la consistencia con el catálogo y el estado del dictado; verificar con pruebas de `CAMPUS_NO_REGISTRADO`, `DICTADO_NO_REGISTRADO`, `DICTADO_INCONSISTENTE` y `DICTADO_CERRADO`.
- [x] 3.2 Implementar la resolución de comisiones y la comprobación de alcance todo o nada (`SIN_ALCANCE`, `COMISION_NO_REGISTRADA`, creación de comisión con alcance de dictado); verificar con pruebas para tutor propio, tutor ajeno, documento de dos comisiones con alcance parcial, coordinación de materia y de carrera.
- [x] 3.3 Implementar el alta de actividades sin clasificar, la actualización de columnas de origen solo con alcance de dictado y el reemplazo de `docente_comision`; verificar que la clasificación existente no se pisa y que un tutor no cambia títulos.

## 4. Idempotencia, orden y concurrencia

- [x] 4.1 Implementar el bloqueo asesor por comisión en orden de identificador y el reconocimiento de duplicados por `(comision_id, hash)`; verificar que el reintento no cambia el conteo de ninguna tabla y devuelve el mismo `snapshot_id`.
- [x] 4.2 Implementar `SNAPSHOT_OBSOLETO` y `PADRON_REDUCIDO` con la opción `permitir_padron_reducido`; verificar con pruebas de orden invertido, misma fecha, 25 → 6 alumnos y comisión chica.
- [x] 4.3 Verificar que un rechazo previo no impide aplicar luego el mismo contenido, y la prueba de doble envío con dos sesiones.

## 5. Escritura de hechos y serie

- [x] 5.1 Implementar la carga a tablas temporales y el upsert de alumnos e inscripciones con bajas por suspensión y por ausencia y reincorporación; verificar con la serie sintética de 4 cortes.
- [x] 5.2 Implementar resultados vigentes con historial de estados anteriores y avisos de resultados no informados; verificar primera carga sin historial, corte sin cambios sin escrituras, cambio de nota con una fila de historial y línea de tiempo de dos cambios.
- [x] 5.3 Implementar `estado_alumno` con `acceso_materia`, `acceso_campus` (`registrado`, `nunca`, `sin_dato`), sus fechas, `entregadas`, `vencidas_sin_entregar` y `dias_sin_abrir`; verificar con alumnos al día, atrasados, `nunca`, `sin_dato` (no se convierte en `nunca`) y con actividades sin incluir.
- [x] 5.4 Implementar la transacción única con subtransacción y `ERROR_INTERNO` con `sqlstate`; verificar con una falla inyectada a mitad de la segunda comisión (no queda nada de la primera).

## 6. Registro de cargas y enganche

- [x] 6.1 Implementar la fila `snapshot` aplicada con `resumen` completo y las filas `rechazado` con `errores`; verificar con pruebas de visibilidad por rol y de ausencia de datos personales en `errores`.
- [x] 6.2 Implementar el enganche con `recalcular_indicadores(uuid, timestamptz)` y `evaluar_frescura(timestamptz)` protegido por `to_regprocedure` y por un sub-bloque `BEGIN … EXCEPTION`; verificar con funciones falsas instaladas por la prueba (se invocan una vez por comisión, no en duplicados, y su falla deja el aviso en `snapshot.resumen.avisos` y en la respuesta sin perder la carga) y sin las funciones.
- [x] 6.3 Verificar la consulta del último snapshot aplicado por comisión con `EXPLAIN` sobre el índice de `(comision_id, fecha_corte DESC)`.

## 7. Conformidad y rendimiento

- [x] 7.1 Escribir la prueba que ingesta todos los ejemplos válidos del contrato y comprueba hechos esperados, y la que ingesta todos los inválidos y comprueba que ninguno produce `ERROR_INTERNO` ni excepción de PostgreSQL.
- [x] 7.2 Escribir las pruebas de rendimiento (25 × 30 en menos de 2 s; 500 × 100 en menos de 10 s en PGlite) y registrar los tiempos en la salida de la prueba; verificar en la CI. (CI de GitHub en 1faf82a: 25 × 30 en 0,35 s, 250 × 100 por la RPC en 1,9 s; los tres casos en 11,4 s.)
  - _Sin marcar: las pruebas de tiempo pasan en el arnés local (25×30 en ~0,3 s, 250×100 por la RPC en ~2 s y 500×100 en ~4 s, con holgura frente a los 2 s y 10 s del objetivo), pero «verificar en la CI» solo se puede hacer cuando el repositorio corra el flujo en GitHub Actions._
- [x] 7.3 Verificar el todo o nada con un documento de dos comisiones donde la segunda es obsoleta.

## 8. Documentación y cierre

- [x] 8.1 Escribir `docs/ingesta.md` con la firma, la respuesta, la tabla de códigos con la acción sugerida a quien sube, el flujo de clasificación de actividades y la nota de `statement_timeout`; verificar que el ejemplo de llamada con `supabase-js` y el de respuesta coinciden con el comportamiento de la prueba de aceptación.
- [x] 8.2 Revisar con la guardia de datos personales que no hay datos reales en las pruebas ni en la documentación; verificar código 0.
- [x] 8.3 Ejecutar `npm test -w supabase` completo; verificar que la suite del change 3 y la de este change pasan juntas en menos de 90 s.
