# Tareas: alertas-y-bitacora

## 1. Estructura y datos

- [x] 1.1 Crear `app/src/vistas/alertas/index.ts` con la `DefinicionDeVista` (orden 20, subrutas `/alertas`, `/alertas/:id`, `/alertas/bitacora`) y la carga diferida de páginas.
- [x] 1.2 Implementar las consultas propias: alertas con nombres de ámbito, historial de una alerta (bitácora + hechos de la alerta), bitácora por ámbito con herencia hacia abajo.
- [x] 1.3 Implementar las mutaciones: cambiar estado, asignar `responsable_id`, agregar nota y agregar decisión (las notas como filas de `bitacora` con `alerta_id`); los cambios de estado, responsable y notas con `rpc('gestionar_alerta')` del change 7, que registra las entradas con `automatica` verdadera.
- [x] 1.4 Pruebas: herencia de ámbitos, composición del historial, traducción de cada código de `gestionar_alerta` y que la vista no escribe `alerta` por otra vía.

## 2. Bandeja

- [x] 2.1 Implementar la tabla con filtros (nivel, tipo, estado, ámbito, responsable, antigüedad) y pestañas por estado.
- [x] 2.2 Implementar el panel de detalle con historial, notas de solo agregado y texto escapado.
- [x] 2.3 Implementar las transiciones de estado con motivo obligatorio al descartar y reapertura de cierres manuales.
- [ ] 2.4 Implementar el selector de responsable con búsqueda y filtro por alcance sobre el ámbito.
  - Pendiente (2026-11-30): la búsqueda está hecha, pero `perfiles_del_alcance()` devuelve solo `{user_id, nombre, rol}` y no permite filtrar por el alcance sobre el ámbito de la alerta. Falta una función de la base (por ejemplo `responsables_del_ambito(ambito, ambito_id)`) y su equivalente demo. Mientras tanto la base rechaza un responsable sin alcance con `RESPONSABLE_INVALIDO` y la vista lo traduce.
- [x] 2.5 Implementar acciones en lote con confirmación y una sola llamada a `gestionar_alertas` (todas o ninguna); si falla, mostrar qué alerta lo impidió y por qué.
- [x] 2.6 Implementar la marca «condición resuelta, pendiente de cierre» y «Resuelta automáticamente».
- [x] 2.7 Pruebas: transiciones válidas e inválidas, lote que falla, rol de solo lectura sin controles, nota con etiquetas, alerta que reaparece.

## 3. Contexto

- [x] 3.1 Implementar el diccionario de tipos con textos de explicación y valores frente al umbral.
- [x] 3.2 Implementar `enlaceContexto` con tabla de casos por tipo y fallback por ámbito.
- [x] 3.3 Implementar el minigráfico de evolución con la serie de `indicador_comision`, línea de umbral y marca de apertura.
- [x] 3.4 Implementar la URL propia de cada alerta y el manejo de destino fuera del alcance.
- [x] 3.5 Pruebas: un caso de enlace por cada tipo, tipo desconocido, serie corta, alerta de dictado con varias series.

## 4. Bitácora

- [x] 4.1 Implementar la línea de tiempo agrupada por día con filtros, búsqueda sin acentos y conmutador de entradas automáticas.
- [x] 4.2 Implementar el formulario de decisión con selector de ámbito del alcance, vínculo opcional a alerta y límites de texto.
- [x] 4.3 Implementar «Agregar corrección» que referencia una entrada anterior.
- [x] 4.4 Implementar la lectura de solo vista para `tutor` y `lectura`.
- [x] 4.5 Pruebas: alta con y sin alerta, ámbito fuera del alcance, corrección, rol de solo lectura, búsqueda con acentos.

## 5. Insignia y avisos

- [x] 5.1 Implementar `InsigniaAlertas` con conteo, énfasis de críticas y etiqueta accesible, sobre `useAlertasAbiertas`.
- [x] 5.2 Implementar la actualización por foco y cada 5 minutos.
- [x] 5.3 Implementar el aviso «N alertas nuevas desde tu última visita» con el almacenamiento tolerante a fallos.
- [x] 5.4 Pruebas: conteos, ocultamiento en cero, menú colapsado, almacenamiento bloqueado, primera visita.

## 6. Seguridad y cierre

- [x] 6.1 Escribir pruebas contra PGlite con el esquema del change 3: un tutor no puede actualizar alertas, una coordinación de materia solo las de su dictado, `bitacora` rechaza `update` y `delete`.
- [x] 6.2 Escribir `docs/alertas.md` con el ciclo de vida de una alerta, qué hace el recálculo y qué hace la persona.
- [x] 6.3 Verificar que no se escribió fuera de `app/src/vistas/alertas/` y `docs/alertas.md`, y que no hay métricas por persona.
- [x] 6.4 Revisión final: sin datos reales, sin `service_role`, todas las pruebas verdes.
