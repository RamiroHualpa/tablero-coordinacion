# Change 10: alertas-y-bitacora

## Por qué

El cálculo de alertas en SQL (change 7) asegura que una comisión que llega al 15 % de deserción quede marcada aunque nadie abra el tablero. Pero una alerta sin dueño ni seguimiento se vuelve ruido: hace falta saber quién la está mirando, qué se decidió y por qué. La coordinación también decide cosas que no son una alerta (mover un parcial, cambiar cuántos TP se piden) y necesita dejarlas registradas con su fecha y su motivo, para no reconstruirlas de memoria el cuatrimestre siguiente.

## Qué cambia

- **Bandeja de alertas**: lista filtrable por nivel, tipo, estado, ámbito, responsable y antigüedad, con acciones individuales y en lote (cambiar estado, asignar responsable).
- **Gestión**: estados `abierta`, `en_revision`, `resuelta`, `descartada`, responsable, notas y un historial completo por alerta; el estado de gestión no lo pisa el recálculo automático.
- **Contexto de cada alerta**: explicación en lenguaje claro (qué se midió, valor contra umbral, desde cuándo), minigráfico de evolución y un enlace que abre la vista que la explica ya filtrada (comisión, materia, cargas).
- **Bitácora de decisiones** por ámbito (carrera, dictado, comisión): línea de tiempo con alta de entradas de texto, vínculo opcional a una alerta, filtros y búsqueda.
- **Insignia en el layout**: conteo de alertas abiertas (con énfasis en las críticas) junto al ítem de menú y aviso «nuevas desde tu última visita».
- Toda la gestión respeta el alcance: cada persona ve y gestiona solo lo que RLS le deja.

## Impacto

- **Depende de**: change 7 (tabla `alerta` y su ciclo automático, tipos y umbrales), change 3 (RLS de `alerta`, `bitacora`, `perfil`), change 8 (layout y ranura de insignia, `useAlertasAbiertas`, filtros, `TablaDatos`, componentes de estado, vistas de destino).
- **Lo usan**: change 11 (el simulador registra propuestas en `bitacora`, que esta vista muestra) y change 9 (sus cambios de reglas y umbrales quedan en `bitacora`).
- **Carpetas que toca**: solo `app/src/vistas/alertas/` (index con la insignia, páginas `bandeja` y `bitacora`, consultas propias en `datos/`, pruebas) y `docs/alertas.md`. No edita código del change 8; extiende el hook de lectura con sus propias consultas dentro de su carpeta.
- **Menú**: `orden` 20-29.
- **Base de datos**: sin migraciones. Usa `alerta.responsable_id`, `bitacora.alerta_id` y `bitacora.automatica` y la función `perfiles_del_alcance()` del change 3, y la función `gestionar_alerta()` con las columnas `cerrada_automaticamente` y `condicion_vigente` del change 7.

## Fuera de alcance

- Envío de alertas por correo, mensajería o push (v1.1, requiere `pg_cron` y Edge Function).
- Definir o editar las reglas de cada tipo de alerta y sus umbrales (los umbrales se editan en el change 9; las reglas de detección son SQL del change 7).
- Edición o borrado de entradas de bitácora: es un registro de solo agregado.
- Adjuntar archivos o imágenes a notas y entradas.
- Asignación automática de responsables o escalamiento por tiempo.
- Menciones, notificaciones entre usuarios y comentarios en hilo.
- Rankings de responsables o de tiempos de resolución por persona.
