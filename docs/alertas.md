# Alertas y bitácora

Guía de la vista **Alertas** (change 10, `app/src/vistas/alertas/`): cómo vive una alerta desde que el cálculo la abre hasta que una persona la cierra, qué hace el sistema solo y qué hace la persona, y cómo se registran las decisiones de la coordinación. El cálculo de las alertas y sus umbrales están en [`indicadores.md`](indicadores.md); la vista no los redefine.

## Dos dueños, una sola fila

Cada alerta tiene dos dueños con tareas distintas:

| Quién | Qué hace | Qué no hace |
|---|---|---|
| **El recálculo** (SQL del change 7, al terminar cada ingesta) | Abre la alerta, actualiza `valor`, `nivel`, `umbral` y `detalle`, y la cierra sola si nadie la gestionó | Nunca cambia el responsable ni las notas; nunca cierra una alerta en revisión ni una abierta que alguien tomó |
| **La persona** (esta vista, con rol de gestión) | Pasa la alerta de estado, asigna un responsable, escribe notas y decide | No crea alertas ni toca `valor`, `umbral` o `tipo`; no hay forma de escribir `alerta` por fuera de las funciones de gestión |

La vista cambia estado y responsable **solo** con `gestionar_alerta` (una alerta) o `gestionar_alertas` (varias, hasta 200, todas o ninguna). Cada llamada valida identidad, capacidad, alcance y transición, y registra la bitácora en la misma transacción.

## Ciclo de vida

```
            ┌────────────── (recálculo: la condición dejó de cumplirse y nadie la gestionó) ──────────────┐
            │                                                                                              ▼
 (recálculo abre) ──► abierta ──► en_revision ──► resuelta (manual o automática)
                        │  ▲          │  ▲
                        │  │          │  └─ «Volver a abierta»
                        │  └──────────┘
                        ▼
                    descartada ──► abierta   («Reabrir»)
```

Transiciones permitidas (las que valida `gestionar_alerta`): de `abierta` a `en_revision`, `resuelta` o `descartada`; de `en_revision` a `abierta`, `resuelta` o `descartada`; de `descartada` a `abierta`. Una `resuelta` no cambia de estado: si la condición vuelve a cumplirse, el recálculo abre **otra alerta** (otro identificador) y la anterior queda como historia del ámbito (el detalle de la nueva las enlaza como «Veces anteriores de esta condición»).

| Situación | Qué ve la persona |
|---|---|
| La condición sigue cumpliéndose | Nada cambia: el recálculo solo actualiza valor y nivel |
| La condición dejó de cumplirse y la alerta estaba `abierta` sin responsable ni notas | El recálculo la deja `resuelta`; la bandeja muestra «Resuelta automáticamente el <fecha>» |
| La condición dejó de cumplirse pero la alerta está `en_revision` (o abierta con responsable o notas, o descartada) | Sigue como estaba, con la marca **«Condición resuelta, pendiente de cierre»**; conserva responsable y notas y espera que la persona la cierre |
| Una descartada se agrava de aviso a crítica | El recálculo la reabre |
| Se quiere reabrir una descartada y ya hay una viva con su misma clave | La función responde `ALERTA_VIGENTE_DUPLICADA` y la vista lo explica |

## Qué hace la persona

1. **Mirar la bandeja** (`#/alertas`): por defecto, abiertas y en revisión, las críticas primero y luego las más antiguas. Los filtros son nivel, tipo, ámbito (carrera, materia o comisión), responsable («Sin responsable», «Asignadas a mí» o una persona) y antigüedad, además de los filtros globales del encabezado. Las pestañas por estado traen el total de cada una, y las cerradas muestran su fecha de cierre y si fue automática o manual.
2. **Abrir el detalle** (`#/alertas/<id>`, también un enlace compartible): explicación en lenguaje claro, valor frente al umbral, desde cuándo está abierta, último corte de datos, minigráfico de las últimas 10 semanas con el umbral y el punto de apertura, y **«Ver en contexto»**, que abre la vista que la explica con los filtros ya aplicados:

   | Tipo | Destino |
   |---|---|
   | `desercion` (comisión) | Comisión, con `x.estado=inactivo,en_riesgo` |
   | `sin_datos_frescos` | Cargas, filtrada por la comisión |
   | `correccion_demorada` | Materia, con la comisión seleccionada |
   | `entrega_baja`, `saturacion` | Comisión; con la actividad seleccionada si la clave de la alerta la trae |
   | otro tipo, dictado o carrera | La vista del propio ámbito, sin selección |

3. **Gestionar** (roles `admin`, `coordinacion_carrera`, `coordinacion_materia` dentro de su alcance): «Tomar» pasa la alerta a revisión y, si no tenía responsable, la asigna a quien la toma; «Marcar como resuelta»; «Descartar», que exige un **motivo** (queda en el historial); «Reabrir» una descartada; asignar o cambiar el responsable. Los roles `tutor` y `lectura` ven la bandeja, el detalle y el historial, sin controles.
4. **Acciones en lote**: se eligen varias filas y se aplica un mismo estado o responsable con una confirmación que muestra la cantidad («10 alertas serán asignadas a …»). Es **una sola llamada** a `gestionar_alertas`: o se aplica a todas o a ninguna. Las alertas que no admiten el cambio (por ejemplo, una resuelta) quedan fuera con aviso antes de confirmar; si la base rechaza igual, el mensaje nombra la alerta que lo impidió y no cambia ninguna. El tope es de 200 por vez.
5. **Escribir notas**: texto plano de hasta 2000 caracteres, de solo agregado (no se edita ni se borra). Se muestra siempre como texto literal: un `<script>` aparece escrito, no se interpreta.

## Historial: una sola tabla

Las alertas tienen una única columna `notas`, que un campo de texto pisaría. Por eso el historial de cada alerta **es la bitácora vinculada** (`bitacora.alerta_id`):

- cada llamada a `gestionar_alerta` inserta una entrada **automática** (`automatica = true`) sin datos personales («Estado: abierta → en_revision; Responsable asignado»), y la vista la muestra con la etiqueta «Automática» y los estados con su nombre;
- la nota o el motivo que acompaña a un cambio, y las notas sueltas, son entradas **humanas** (`automatica = false`);
- el historial compone esas entradas con los hechos de la propia alerta (apertura, cierre automático) y, si `alerta.notas` traía texto previo, lo muestra como «Nota heredada».

El responsable se muestra como dato de contacto. Los nombres de responsables y autores salen de `perfiles_del_alcance()`; quien no figura ahí aparece como «otra persona». La vista no tiene rankings ni métricas por persona.

## Bitácora de decisiones (`#/alertas/bitacora`)

Línea de tiempo de `bitacora` agrupada por día, de la más reciente a la más antigua.

- **Ámbitos**: carrera, dictado (materia) y comisión. El selector de la línea de tiempo trae las entradas del ámbito elegido **y de sus relacionados** (un dictado incluye las de su carrera y las de sus comisiones; una comisión, las de su dictado y su carrera, no las de comisiones hermanas). Los filtros globales (por ejemplo una materia) dejan pasar las entradas de la carrera, del dictado y de las comisiones que cumplen el filtro.
- **Filtros**: ámbito, rango de fechas, autor, «solo con alerta», búsqueda de texto sin distinguir mayúsculas ni acentos, e interruptor «Mostrar entradas automáticas».
- **Alta**: «Nueva entrada» ofrece solo ámbitos dentro del alcance de quien escribe; el texto es obligatorio y de hasta 2000 caracteres; el autor y la fecha los pone el sistema. Desde el detalle de una alerta, «Registrar decisión» preselecciona el ámbito y vincula la entrada a la alerta, que aparece también en su historial.
- **Solo agregado**: no hay edición ni borrado (la base tampoco los permite). Una corrección es una entrada nueva: «Agregar corrección» abre el formulario con «Corrige la entrada del <fecha>: » y el mismo ámbito y alerta de la original. La base no tiene una columna que enlace una corrección con su original; el vínculo es el texto.
- **Lectura**: `tutor` y `lectura` ven las entradas de su alcance sin el botón «Nueva entrada».

## Insignia y aviso

El ítem de menú «Alertas» (orden 20) lleva una insignia con las alertas `abierta` y `en_revision` de **todo el alcance** (no cambia con los filtros globales), en color de crítica con el símbolo ■ cuando hay críticas y con la etiqueta accesible «5 alertas abiertas, 2 críticas»; pulsarla abre la bandeja filtrada por críticas. Con cero alertas no se dibuja; con la barra lateral colapsada se muestra también en el encabezado. Comparte la consulta con el Panorama (un solo pedido) y se vuelve a leer al volver el foco a la pestaña y cada 5 minutos.

El aviso **«N alertas nuevas desde tu última visita»** se evalúa al ingresar y al volver a la pestaña tras más de una hora, con las alertas vivas cuya apertura es posterior a la última visita registrada en el navegador (`localStorage`, por usuario). Nombra primero la crítica más reciente con su comisión y enlaza a la bandeja filtrada. La primera vez en un navegador solo registra la visita; si el almacenamiento falla o está bloqueado, el aviso se omite y el resto funciona.

## Seguridad y modo demo

- Todo respeta RLS: cada persona ve y gestiona solo lo que su alcance le deja (una alerta fuera del alcance responde `ALERTA_NO_ENCONTRADA`, igual que una inexistente). Ocultar botones por rol es comodidad; la barrera es la base.
- **Códigos de dominio**: la vista traduce `NO_AUTENTICADO`, `SIN_PERFIL`, `SIN_PERMISO`, `ALERTA_NO_ENCONTRADA`, `CAMBIO_VACIO`, `ESTADO_INVALIDO`, `RESPONSABLE_INVALIDO`, `NOTAS_INVALIDAS`, `TRANSICION_INVALIDA`, `ALERTA_VIGENTE_DUPLICADA`, `LOTE_VACIO` y `LOTE_DEMASIADO_GRANDE` a mensajes en castellano.
- **Modo demo**: `gestionar_alerta` y `gestionar_alertas` tienen su equivalente en memoria (`datos/rpcDemo.ts`, registrado con `registrarRpcDemo`) con la misma máquina de estados, los mismos códigos y las mismas entradas automáticas. Una prueba de paridad (`pruebas/paridad.test.ts`) corre 36 casos contra PGlite con las migraciones reales y contra el demo, y exige el mismo código, el mismo estado final y las mismas entradas de bitácora. Los cambios del demo viven en memoria y se pierden al recargar.
- Sin datos reales ni `service_role`: las pruebas usan solo el seed sintético y correos `@example.edu`.

## Dónde está cada cosa

| Qué | Dónde |
|---|---|
| Definición, ruta `/alertas/:id?` e insignia | `app/src/vistas/alertas/index.tsx` |
| Bandeja, detalle y bitácora | `paginas/` (`Bandeja`, `Bitacora`, `Alertas`) y `componentes/` |
| Máquina de estados y códigos | `datos/estados.ts`, `datos/mutaciones.ts` |
| Filtros, orden y lote | `datos/bandeja.ts`, `datos/parametros.ts` |
| Historial y bitácora | `datos/historial.ts`, `contexto/ambitos.ts` |
| Diccionario de tipos y enlaces | `contexto/tipos.ts`, `contexto/enlaces.ts` |
| Serie del minigráfico | `datos/serie.ts` |
| Equivalente demo de las funciones | `datos/rpcDemo.ts` |
| Pruebas | `pruebas/` (lógica pura, bandeja, bitácora, insignia, arquitectura y paridad con PGlite) |
