# Planificación y Simulador

Dos herramientas para decidir con datos: **Planificación** (¿cuándo tomamos el parcial común y cuántos TP exigimos para habilitarlo?) y **Simulador** (¿qué pasaría si cambiamos una condición de regularidad o de promoción?). Las dos responden «qué pasa si»; **ninguna recomienda** una fecha ni una exigencia. Las dos son de solo lectura: lo único que escriben, y solo si la persona lo pide, es una entrada en la bitácora.

| Vista | Ruta | Menú |
|---|---|---|
| Planificación | `#/planificacion` | orden 30 |
| Simulador | `#/simulador` | orden 31 |

Código: `app/src/vistas/planificacion/` (con el módulo de cálculo `calculo/`, que también importa el simulador) y `app/src/vistas/simulador/`.

## Planificación de evaluaciones

### Qué se define

Un escenario tiene:

- **Materia** (uno o más dictados de esa materia dentro de los filtros globales; si hay dictados en distintos campus, cada uno se calcula por separado con sus propios TP).
- **De una a tres fechas candidatas.** La primera es la del parcial; las demás se comparan contra ella.
- **Exigencia**: «al menos N de los TP que vencen hasta la fecha» o una lista de claves de actividad (por ejemplo `tp1`, `tp2`, `tp3`).
- **Cuándo cuenta un TP**: «aprobado» (corregido con nota igual o mayor a `aprobacion_min`, es el valor por omisión) o «aprobado o entregado pendiente de corrección».
- **Base del porcentaje**: «matriculados» (inscripciones activas, por omisión) o «activos» (activos y en riesgo). La pantalla informa cuántos alumnos quedan fuera con «activos».
- **Ritmo** para proyectar: últimas 4 semanas (por omisión), últimas 2, todo el periodo, o manual.

El escenario vive en la dirección de la página, así que el botón «Copiar enlace del escenario» sirve para compartirlo: quien lo abra ve el mismo cálculo con los datos de **su** alcance.

```
#/planificacion?m=PROG1&f=2026-12-05,2026-12-12&n=5&c=entregado&b=activos&v=2s
```

| Clave | Significado |
|---|---|
| `m` | código de la materia |
| `f` | fechas candidatas, separadas por coma (hasta 3) |
| `n` / `k` | exigencia por cantidad (`n=5`) o por lista de claves (`k=tp1,tp2,tp3`) |
| `c` | `entregado` = «aprobado o entregado pendiente»; sin `c`, «aprobado» |
| `b` | `activos`; sin `b`, «matriculados» |
| `v` | ventana de ritmo: `2s`, `todo` o `manual` (sin `v`, 4 semanas) |
| `t` | con `v=manual`: `a_tiempo,tardia,aprobacion` en porcentajes |

### Qué muestra

1. **Habilitados por comisión.** Para cada comisión: alumnos de la base, habilitados **hoy** (cantidad y %) y habilitados **proyectados** a la fecha con su rango, más el total del dictado. «Hoy» significa «con los datos del último corte, contando solo los TP que vencen hasta la fecha candidata».
2. **Cuántos TP pedir.** Mapa de calor con una fila por cantidad exigida (de 0 a los TP disponibles) y una columna por comisión más el total. Marca la fila del escenario y la exigencia **vigente** de las reglas del dictado, si se puede determinar. Un clic en una celda fija esa cantidad en el escenario y selecciona la comisión.
3. **Comparación de fechas.** Las fechas lado a lado por comisión, con la diferencia en puntos porcentuales contra la primera, un gráfico de barras agrupadas y «qué cambia entre fechas» (por ejemplo «Suma `tp4` (vence 19/11)»). Todas las fechas se muestran con el mismo peso: no hay «mejor fecha».
4. **Supuestos de la proyección**, siempre visibles.
5. **Registrar decisión** (solo con `gestion_escribir`): guarda en la bitácora el texto elegido más un resumen automático (materia, fecha elegida, exigencia, porcentajes de las fechas comparadas). Ámbito dictado o carrera.

### Cómo se calcula «hoy»

Los habilitados salen de `evaluarVarios` (el evaluador de reglas del change 6) sobre una condición virtual: `cantidad_aprobadas { tipo: 'tp', min: N }` o `todas` de `aprobada` por clave. Los TP que vencen **después** de la fecha se pasan con `incluida = false` y el evaluador los poda solo. La vista no reimplementa ningún operador; por eso, si el escenario reproduce la condición de habilitación de las reglas del dictado, los habilitados «hoy» coinciden con los de la vista Comisión.

### Cómo se calcula la proyección

Es un **modelo simple de tasas**, determinista (sin simulación aleatoria):

1. Para cada alumno de la base se miran los TP que vencen hasta la fecha y todavía no cuentan.
2. Cada uno tiene una probabilidad de terminar contando:
   - entrega pendiente de corrección → `aprobacion`;
   - sin entrega y que aún no venció al corte → `a_tiempo × aprobacion`;
   - sin entrega y ya vencido al corte → `tardia × aprobacion`;
   - desaprobado o sin criterio de aprobación → 0 (no se proyectan recuperatorios ni prórrogas).
3. Con esas probabilidades se obtiene la distribución de la cantidad final de TP que cuentan (Poisson-binomial por programación dinámica). De ese mismo vector sale la probabilidad de llegar a **cada** N, así que la tabla «cuántos TP pedir» no cuesta más que un escenario.
4. El valor esperado de habilitados de una comisión es la suma de esas probabilidades sobre sus alumnos. Se muestra redondeado; el valor sin redondear está en el detalle (al pasar el mouse por la celda).

**Las probabilidades individuales viven solo dentro del cálculo.** Las funciones del módulo `calculo/` devuelven únicamente agregados por comisión y total; ninguna pantalla ni exportación muestra la probabilidad ni un puntaje de un alumno.

### Tasas y ventana de ritmo

Las tres tasas son frecuencias observadas en los TP **vencidos hasta el corte dentro de la ventana**:

- `a_tiempo`: entregas antes del vencimiento sobre alumnos × TP observados.
- `tardia`: de quien no llegó a tiempo, la fracción que entregó después.
- `aprobacion`: aprobadas sobre corregidas.

Se estiman por **comisión × estado del alumno** (activo, en riesgo, inactivo). Con menos de 10 observaciones el segmento usa la tasa de la comisión y, si tampoco alcanza, la del dictado; el panel de supuestos dice de dónde salió cada una. Si la ventana no tiene vencimientos se usa todo el periodo y se avisa; si no venció ningún TP no hay proyección y se muestra solo el estado de hoy.

**Rango.** Se recalcula con la peor y la mejor **semana** de la ventana (semana = lunes del vencimiento). Es una cota de sensibilidad, no un intervalo de confianza: «según el ritmo de las últimas semanas». Con una sola semana de datos o con ritmo manual no hay rango.

**Manual.** Permite fijar las tres tasas a mano (por ejemplo «¿y si recuperamos el ritmo de la primera mitad?»); lo proyectado se rotula «supuesto manual».

### Casos y avisos

- **Fecha anterior al último corte**: se muestra solo el estado al corte, sin proyección, con un aviso.
- **Comisión con datos viejos o sin datos**: se marca («Datos desactualizados» con la fecha del corte) y se **excluye del total** en lugar de contarla como cero; el total dice de cuántas comisiones se compone. El umbral es `frescura_aviso_dias` del dictado (7 por omisión).
- **Dictado sin TP clasificados** (sin tipo `tp` ni clave): no se calcula nada y se enlaza a la clasificación de actividades.
- **Exigencia mayor a los TP disponibles**: nadie queda habilitado y se avisa.
- **Bajas**: las inscripciones dadas de baja no cuentan como matriculados.

### Límites de la proyección

- Supone que cada TP es independiente de los demás y que el ritmo reciente se mantiene.
- No conoce prórrogas, recuperatorios, cambios de fecha ni feriados.
- Los alumnos «sin clasificar» quedan en un segmento propio y fuera de la base «activos».
- Con el criterio «aprobado o entregado pendiente», una entrega **futura** sin corregir no se proyecta como aprobada (supuesto conservador); las que ya están entregadas sí cuentan.
- Un modelo de tasas con pocos datos es frágil: mirá siempre el rango y el panel de supuestos antes de decidir.

### Ejemplo de decisión paso a paso

1. Abrí **Planificación** y elegí la materia (por ejemplo Programación I). Quedan visibles los filtros de periodo y comisión.
2. Poné como fecha candidata la del parcial que se propone (por ejemplo 12/12) y, en «Cuándo cuenta un TP», dejá «aprobado».
3. En **Cuántos TP pedir** mirá la columna «Total»: por ejemplo, exigir 4 TP habilita hoy al 38 % y proyecta 55 % (47–63 %), y exigir 3 proyecta 71 %. Compará con la fila marcada «vigente».
4. Si una comisión preocupa, hacé clic en su celda: el escenario pasa a esa exigencia y las tablas se limitan a la comisión.
5. Agregá una segunda fecha (por ejemplo 19/12) y mirá «qué cambia entre fechas» y la diferencia en puntos.
6. Cambiá la base a «activos» para ver el efecto real de la deserción, y a «aprobado o entregado pendiente» si hay corrección atrasada: la fila indica de cuántas entregas sin corregir depende.
7. Revisá el panel de supuestos: ventana usada, tasas por segmento y de dónde salen.
8. Con la decisión tomada, pulsá **Registrar decisión**, elegí la fecha, escribí el texto y confirmá. La entrada queda en la bitácora con el resumen y los porcentajes de las fechas comparadas.

## Simulador de condiciones

### Qué hace

Clona en memoria las `reglas` del dictado elegido y opera **solo** sobre la copia. Cambiar un parámetro recalcula, en el navegador y sin pedidos a la red, qué alumnos cumplen cada condición con las reglas vigentes y con las simuladas. Cerrar la vista sin proponer no deja ningún cambio en la base.

### Parámetros editables

- `nota_min` (porcentaje mínimo de una actividad).
- `cantidad_aprobadas.min` y el `n` de `al_menos`.
- Los pesos de `nota_final.ponderada`.
- La lista de claves `aprobada` de cada `todas`, `alguna` y `al_menos` (agregar o quitar una clave).
- Por actividad, como **sustituciones sobre una copia del catálogo** (la tabla `actividad` no se toca): `aprobacion_min` e `incluida`.

Cada parámetro muestra su valor vigente y el simulado, y se revierte por separado o todos juntos. Los operadores que el extractor no conoce se listan como «no editables» y se usan tal cual.

### Qué muestra

- **Efecto por comisión**: para cada condición, cantidad y porcentaje de matriculados que la cumplen en cada versión y la diferencia («+14 (+3,8 pp)»), con símbolo ▲ ▼ = además del color. «Sin diferencias con las reglas vigentes» si no hay cambios.
- **Estado final**: matriz de estado vigente por estado simulado (por ejemplo de «Regular» a «Promocionado»).
- Todo agregado, sin nombres de alumnos.

### Validación

- Las reglas simuladas se validan contra el JSON Schema del change 6 (`contrato/reglas/reglas.schema.json`, con `ajv`) y con `validarReglas`. Si no validan se muestra el error, no se calcula y la copia queda deshabilitada.
- **Pesos que no suman 1**: se avisa y se bloquea solo la nota final; las condiciones y el estado final siguen calculándose.
- Claves desconocidas o actividades sin criterio de aprobación son tolerables (cuentan como «no cumple») y se informan como avisos.
- **Dictado sin reglas**: se ofrece una plantilla del change 6 como base de simulación; el «vigente» es la plantilla sin cambios y la pantalla aclara que no es la regla vigente.

### Proponer el cambio y exportar

- **Copiar / Descargar reglas simuladas**: el JSON formateado, validado contra el esquema, listo para pegar en Administración (`#/administracion/reglas`).
- **Proponer el cambio** (roles con `gestion_escribir`): motivo obligatorio; inserta en la bitácora (ámbito dictado) el motivo, los parámetros cambiados (vigente → simulado) y el efecto agregado. **No** modifica las reglas: para aplicar el cambio se cargan en Administración. El enlace a Administración solo aparece si el rol tiene `catalogo_escribir`.
- **Modo exploración**: los roles `tutor` y `lectura` usan el simulador sobre su alcance y no ven los botones de proponer ni de enlazar a Administración.

## Qué no hacen

- No modifican reglas, actividades ni dictados.
- No predicen el abandono ni el rendimiento de personas; no hay resultados, probabilidades ni rankings por alumno.
- No optimizan ni recomiendan fecha o exigencia.
- No consideran calendarios de la facultad, feriados ni otras materias.
- No notifican la propuesta a nadie: queda en la bitácora.

## Detalles de implementación

- `planificacion/calculo/`: `preparar` (indexa el dictado y evalúa cada actividad con el evaluador), `tasas` (estimación y respaldo), `proyeccion` (Poisson-binomial), `calcular` (escenario, tabla N × comisión, comparación), `escenario` (URL), `vigente` (exigencia de las reglas).
- `simulador/parametros/`: `extraer`, `aplicar`, `validar`, `plantillas`. `simulador/calculo/`: `delta`, `simular`, `resumen`.
- Rendimiento: un dictado de 20 comisiones y 500 alumnos se calcula en menos de 300 ms (escenario con tres fechas y simulación), verificado en las pruebas.
- La única escritura es `bitacora` (`automatica = false`, es una decisión humana). Capacidad `gestion_escribir` y alcance sobre el ámbito; la seguridad real la da RLS.
