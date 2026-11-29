# Tareas: administracion

## 1. Estructura de la vista

- [ ] 1.1 Crear `app/src/vistas/administracion/index.ts` con la `DefinicionDeVista` (orden 90, roles `admin` y `coordinacion_carrera`) y el enrutado interno por subruta con carga diferida.
- [ ] 1.2 Implementar la barra de páginas que muestra solo las permitidas al rol (Usuarios solo para `admin`) y el manejo del rechazo por RLS («Tu usuario no tiene permiso…»).
- [ ] 1.3 Pruebas: registro automático de la vista, ocultamiento por rol, rechazo de la base simulado en el cliente demo.

## 2. Catálogo

- [ ] 2.1 Implementar las consultas y mutaciones de carrera, campus, periodo, materia, dictado y comisión, con invalidación por `clavesConsulta`.
- [ ] 2.2 Implementar tablas con búsqueda y formulario lateral por entidad, con edición habilitada según rol (carrera, campus y periodo solo `admin`).
- [ ] 2.3 Implementar las validaciones (códigos únicos, formato `AAAA-NC`, fechas, dictado único por materia-periodo-campus, ids de Moodle, URL https).
- [ ] 2.4 Implementar cierre y reapertura de dictados y comisiones con confirmación; sin botón de borrado.
- [ ] 2.5 Implementar el alta de dictado con plantilla de reglas (copia de `contrato/reglas/plantillas/*.json`) y la ayuda para dar de alta comisiones «no catalogadas».
- [ ] 2.6 Pruebas: cada validación, cierre y reapertura, alta desde plantilla, edición por rol contra PGlite con el esquema del change 3 (coordinación de carrera no escribe `periodo`).

## 3. Clasificación de actividades

- [ ] 3.1 Implementar la tabla de actividades de un dictado con contador de sin clasificar (`clasificada = false`) y edición de fila que marca `clasificada = true`.
- [ ] 3.2 Implementar la selección múltiple y la edición masiva uniforme con vista previa y una sola sentencia `update … in`.
- [ ] 3.3 Implementar el sugeridor de claves (patrones del diseño) y «Aceptar sugerencias» fila por fila con compensación ante falla.
- [ ] 3.4 Implementar la unicidad de clave y la advertencia de reglas que la usan.
- [ ] 3.5 Implementar «Copiar clasificación de otro dictado» con vista previa de coincidencias y compensación.
- [ ] 3.6 Implementar la marca de excluida o sin clasificar y su efecto visual; registrar la entrada con `automatica = true` en `bitacora`.
- [ ] 3.7 Pruebas: sugeridor con títulos reales del seed, falla a mitad de lote con restauración, clave duplicada, renombre con reglas dependientes, copia con dudas, solo lectura sin `catalogo_escribir`.

## 4. Reglas y umbrales

- [ ] 4.1 Integrar el editor CodeMirror con formato, resaltado y panel de problemas.
- [ ] 4.2 Implementar la validación con `ajv` contra `reglas.schema.json` y con `validarReglas(reglas, catalogo)`, mapeando cada hallazgo a su ruta en el editor.
- [ ] 4.3 Implementar la carga de plantillas Prog I a IV y la copia desde otro dictado con diferencias.
- [ ] 4.4 Implementar «Probar» con `evaluarVarios` sobre el detalle del dictado y la tabla comisión × condición, con las reglas guardadas al lado.
- [ ] 4.5 Implementar el guardado con control de `actualizado_en`, pantalla de conflicto y entrada con `automatica = true` en `bitacora`.
- [ ] 4.6 Implementar el formulario de umbrales generado desde la lista declarativa, con rangos, defaults y conservación de claves desconocidas.
- [ ] 4.7 Pruebas: cada plantilla valida, un caso por código de hallazgo principal (`operador_desconocido`, `clave_desconocida`, `ciclo_de_condiciones`, `pesos_no_suman_uno`), JSON mal formado, conflicto de edición, rango inválido de umbrales, restaurar defaults.

## 5. Usuarios y alcances

- [ ] 5.1 Implementar el listado de invitados con `usuarios_sin_perfil()` y la acción «Asignar perfil» (rol y nombre), con el alta por UUID pegado como alternativa manual.
- [ ] 5.2 Implementar la edición de perfil (nombre, rol, activo) con confirmaciones.
- [ ] 5.3 Implementar el administrador de alcances con selector del catálogo, resumen del alcance efectivo, aviso de redundancia y de rol/alcance incoherentes.
- [ ] 5.4 Implementar las guardas (último admin, auto-degradación) y las entradas de bitácora con `automatica = true` por alcance.
- [ ] 5.5 Pruebas contra PGlite con el esquema del change 3: la página no se ofrece a otros roles, UUID inexistente rechazado, último administrador protegido, alta de tutor sin alcance con el aviso.

## 6. Documentación y cierre

- [ ] 6.1 Escribir `docs/administracion.md` con el flujo de invitación, asignación de perfil y alcances, clasificación de actividades y edición de reglas y umbrales.
- [ ] 6.2 Verificar que no se escribió fuera de `app/src/vistas/administracion/` y `docs/administracion.md`, salvo dependencias en `app/package.json`.
- [ ] 6.3 Revisión final: sin `service_role`, sin datos reales en fixtures, todas las pruebas verdes.
