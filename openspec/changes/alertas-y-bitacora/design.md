# Diseño: alertas-y-bitacora

## Contexto

Vista 9.8 de `docs/arquitectura.md`. Las alertas las crea y cierra el SQL del change 7 al terminar cada ingesta; esta vista agrega la gestión humana: estado `en_revision`, responsable, notas y decisiones. La arquitectura fija que «el estado de gestión no se pisa» al recalcular.

## Carpetas y componentes compartidos

Escribe **solo** en `app/src/vistas/alertas/`:

```
alertas/
├─ index.ts        DefinicionDeVista { id:'alertas', ruta:'/alertas/*', orden:20, insignia: InsigniaAlertas }
├─ paginas/        bandeja, detalle, bitacora
├─ componentes/    InsigniaAlertas, PanelHistorial, ExplicacionDeAlerta, MinigraficoIndicador, FormularioDecision
├─ datos/          consultas y mutaciones propias (alertas con joins de catálogo, historial, bitácora)
├─ contexto/       diccionario de textos por tipo y constructor de enlaces (enlaceContexto)
└─ pruebas/
```

Reusa del change 8: `DefinicionDeVista` (incluida la ranura `insignia`), `useSesion`, `useCliente`, `useCatalogo`, `useFiltros`, `useAlertasAbiertas` (para la insignia), `useIndicadores` (serie del minigráfico), `TablaDatos`, `GraficoBase`, `EstadoVacio`, `EstadoError`, `ModalConfirmar` y tokens de tema. **No importa nada de otras carpetas de `vistas/`**; las vistas de destino se enlazan por URL.

Fuera de su carpeta solo agrega `docs/alertas.md`.

## Decisiones técnicas

1. **Historial = `bitacora` con `alerta_id`.** `alerta` solo tiene una columna `notas` de texto libre y la bitácora es de solo agregado, así que las notas no se guardan ahí (un solo campo se pisa). Cada nota, motivo de descarte, cambio de estado y asignación inserta una fila de `bitacora` vinculada a la alerta. El historial de la alerta se compone con esas filas más los hechos de la propia alerta (`abierta_en`, `cerrada_en`); si `alerta.notas` trae texto previo, se muestra como «Nota heredada». Una sola tabla, un solo lugar donde auditar decisiones.
   - **Entradas automáticas.** `bitacora.automatica` (change 3, booleana, falsa por defecto) marca las entradas que genera el tablero por cambios de estado, asignaciones, reglas, umbrales o alcances; las notas y decisiones humanas la dejan en falso. El conmutador «Mostrar entradas automáticas» filtra por esa columna; el texto no lleva prefijo.
2. **Estado y responsable en `alerta`; escritura acotada.** La gestión cambia `estado` y `responsable_id` exclusivamente con `gestionar_alerta` (decisión 4); la columna `notas` no se usa. El SQL de ingesta actualiza `valor`, `nivel`, `cerrada_en` y el cierre automático, y las alertas las abre solo el change 7 (no hay `INSERT` para usuarios). La vista nunca escribe `valor`, `umbral` ni `tipo`. La política y los permisos de columna del change 3 lo imponen; la vista lo prueba contra PGlite.
3. **Cierre automático vs. manual.** Se distingue por `alerta.cerrada_automaticamente` (change 7); `alerta.condicion_vigente` en falso da la marca «condición resuelta, pendiente de cierre». Una alerta `en_revision` cuyo recálculo ya no se cumple queda en `en_revision` con la marca «condición resuelta»; el SQL no la cierra (regla del change 7: no pisa la gestión).
4. **Cambio de estado + bitácora en una operación.** Todo cambio de estado, responsable o notas se hace con `rpc('gestionar_alerta', {p_alerta, p_cambios, p_nota})` del change 7, que valida la transición, actualiza la alerta e inserta la entrada automática (y la nota humana, si hay) en una sola transacción. La vista traduce los códigos de respuesta (`SIN_PERMISO`, `ALERTA_NO_ENCONTRADA`, `TRANSICION_INVALIDA`, `CAMBIO_VACIO`, `RESPONSABLE_INVALIDO`, `ALERTA_VIGENTE_DUPLICADA`) a mensajes y no escribe `alerta` ni las entradas automáticas por otra vía. Las acciones en lote llaman a la función una vez por alerta, con concurrencia acotada: cada alerta es atómica y las que fallan se informan por separado. Las notas y decisiones humanas sin cambio de estado se insertan directo en `bitacora` (`automatica` falsa).
5. **Diccionario de tipos y enlaces en una tabla.** `contexto/tipos.ts` mapea cada `tipo` de la sección 6 (`desercion`, `sin_datos_frescos`, `correccion_demorada`, `entrega_baja`, `saturacion`) a: título, plantilla de explicación, indicador de la serie y función de enlace. Tipo desconocido → fallback genérico. El enlace es una función pura `enlaceContexto(alerta, catalogo) → string` probada con tablas de casos.
6. **Los enlaces usan los parámetros del change 8.** Filtros globales (`comision`, `materia`, `periodo`) y selección `x.<dimension>`. El change 8 honra las `x.*` presentes en una URL de entrada aunque descarte las que quedaban de la vista anterior al navegar por la interfaz.
7. **Insignia compartiendo caché.** `InsigniaAlertas` usa `useAlertasAbiertas` del change 8: misma clave de consulta, un solo pedido para el Panorama y el menú. `refetchOnWindowFocus` y `refetchInterval` de 5 minutos.
8. **«Nuevas desde tu última visita».** Se guarda en `localStorage` la marca de tiempo por `user_id` (es una comodidad por navegador, no estado crítico); si el almacenamiento falla se omite el aviso.
9. **Responsable como contacto.** `alerta.responsable_id` apunta a `perfil`. Como la política de `perfil` solo deja leer el propio perfil a quien no administra usuarios, el selector y los nombres de responsables y autores se resuelven con `usePerfilesDelAlcance()` del change 8, que llama a `perfiles_del_alcance()` (change 3). Un `user_id` que no figura en esa respuesta se muestra como «otra persona». La lista no ofrece ordenar ni agrupar por carga de trabajo ni tiempos; no hay métricas por persona.
10. **Bitácora de solo agregado y texto plano.** Sin edición ni borrado en la interfaz (y la política RLS debería no permitirlo); el texto se renderiza escapado, con detección de URLs opcional más adelante. Corrección = entrada nueva que referencia a la anterior.
11. **Ámbitos.** `bitacora.ambito` ∈ `carrera|dictado|comision` con `ambito_id`. La línea de tiempo de un dictado incluye las entradas de sus comisiones y de su carrera (herencia hacia abajo), y la del Panorama las de toda la carrera.
12. **Pruebas contra el cliente demo y PGlite.** Lógica de transiciones y enlaces con Vitest; RLS (un tutor no actualiza; una coordinación de materia solo en su dictado) contra PGlite con el esquema del change 3.

## Entidades

Lee: `alerta`, `bitacora`, `indicador_comision`, `perfil`, `alcance`, catálogo. Escribe: `alerta` (`estado`, `responsable`), `bitacora` (solo inserta).

## Riesgos

- **Dependencias de base** (`bitacora.automatica`, `alerta.cerrada_automaticamente` y `condicion_vigente`, `gestionar_alerta`, `perfiles_del_alcance`): son parte de los changes 3 y 7, no opcionales; la prueba de humo contra PGlite falla si falta alguna.
- **Lote parcial**: al no existir una función de lote, una selección grande puede quedar aplicada a medias si falla una llamada; el resumen final lista cuáles fallaron y por qué, y repetir es seguro (una transición ya aplicada se informa sin duplicar).
- **Ruido de alertas** si se activan umbrales muy bajos: se mitiga con el filtro por nivel y la insignia que diferencia críticas.

## Supuestos

- Se alinea con el diseño del change 3: `alerta(clave, tipo, nivel, ambito, ambito_id, valor, umbral, estado, responsable_id, notas, abierta_en, cerrada_en)` con clave única entre abiertas y en revisión; `bitacora(ambito, ambito_id, fecha date, texto, autor_id, alerta_id)` de solo agregado (el orden dentro del día usa `creado_en`); `UPDATE` directo de alerta limitado a `estado`, `responsable_id` y `notas`, con capacidad `gestion_escribir` y alcance (la vista no lo usa: pasa por `gestionar_alerta`).
- La `clave` tiene la forma `<tipo>:<id del ámbito>` (por ejemplo `desercion:<comision_id>`); si trae también la actividad (por ejemplo `entrega_baja:<comision_id>:<cmid>`), los enlaces la seleccionan; si no, degradan a la vista de la comisión. El formato exacto lo fija el change 7.
- Tipos de alerta de la sección 6: `desercion`, `sin_datos_frescos`, `correccion_demorada`, `entrega_baja`, `saturacion`; los identificadores exactos se toman del change 7.
- La arquitectura pide que el recálculo no pise la gestión: se asume que el change 7 no cierra las alertas `en_revision`; la vista compara `valor` con `umbral` para mostrar «condición resuelta, pendiente de cierre».
- El change 3 ofrece `perfiles_del_alcance()` y la columna `bitacora.automatica`; el change 7 ofrece `gestionar_alerta(...)` y las columnas `cerrada_automaticamente` y `condicion_vigente`.
- Los roles `admin`, `coordinacion_carrera` y `coordinacion_materia` tienen `gestion_escribir`; `tutor` y `lectura` solo leen.
