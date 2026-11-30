# Explorador: tabla dinámica, vistas guardadas y exportación (change 12)

El Explorador es la parte «tipo Power BI» del tablero: una tabla dinámica libre para preguntas que nadie previó, con un gráfico atado a la misma configuración, la posibilidad de guardar el resultado como vista, compartirlo con otras personas y exportarlo. Vive en `app/src/vistas/explorador/` (ruta `/explorador`, orden 40 en el menú).

Todo el cálculo ocurre en el navegador, sobre los datos que la persona ya puede ver (RLS): no se pide nada nuevo a la base salvo la tabla `vista_guardada`.

## Cómo se usa

1. **Elegí la fuente de datos** (arriba a la izquierda) o empezá desde una plantilla.
2. **Armá la tabla**: llevá campos a las zonas *Filas* (hasta 3 dimensiones), *Columnas* (hasta 2), *Medidas* (hasta 3) y *Filtros*. Se arrastra con el puntero o con el teclado, o se usa el menú **⋯ → «Mover a filas / columnas / filtros»** de cada campo, que no depende de gestos.
3. **Mirá el gráfico asociado**, que se arma desde la misma configuración (barras agrupadas o apiladas, líneas o mapa de calor).
4. **Guardá la vista**, compartila con un enlace o exportá la tabla.

Un clic en un encabezado, una celda o una barra aplica una selección cruzada (`x.<dimensión>` en la URL, con Ctrl o Mayús para sumar). Si el clic viene de la tabla, el gráfico se limita a esa selección; si viene del gráfico, la tabla resalta la fila y atenúa las demás. El doble clic en una fila de datos permite **perforar** (agrega una dimensión a las filas y limita la tabla a esa fila); en un grupo, lo contrae o expande.

## Fuentes y campos

Ninguna fuente tiene nombre, apellido, `moodle_user_id` ni identificador de alumno, y el docente no es una dimensión (solo se filtra desde el encabezado). No hay rankings ni puntajes de personas. La clave interna `_k` que usa «alumnos distintos» es un índice numérico de la fila: nunca sale del módulo ni se exporta.

| Fuente | Una fila por… | Dimensiones principales | Medidas |
|---|---|---|---|
| `resultados` | inscripción y actividad incluida | carrera, campus, periodo, materia, comisión, tipo de actividad, actividad, obligatoria, semana / mes / fecha de vencimiento, vencida, estado del alumno, entrega, corrección, aprobada | nota, días de entrega, entregada, a tiempo, corregida, aprobada (0/1) |
| `alumnos` | inscripción (último corte) | catálogo, estado del alumno, acceso a la materia y al campus, activo en Moodle, motivo de baja, mes de primer registro | entregadas, vencidas sin entregar, días sin abrir, baja y en riesgo (0/1) |
| `indicadores` | comisión y fecha de corte | catálogo, fecha, semana, mes | matriculados, activos, en riesgo, inactivos, bajas, deserción, entregas esperadas / hechas / al día, corrección pendiente, espera máxima, frescura |

Dimensiones derivadas: la **semana** es ISO 8601 (lunes a domingo, año de la semana), el **mes** y el **día** salen de la hora de Mendoza (UTC-3, sin horario de verano), los **días de entrega** son `entregada_en − vence` (negativos si entregó antes) y **aprobada** usa el criterio de aprobación de cada actividad (nota mínima o etiquetas de escala) y solo existe en lo corregido.

Las medidas de tipo 0/1 se **promedian como porcentaje** (por ejemplo, el promedio de «Entregada» se muestra como «% entregadas»); su suma da la cantidad.

## Medidas

`conteo`, `conteo de alumnos distintos`, `suma`, `promedio`, `mediana`, `mínimo`, `máximo` y `porcentaje` con base en el total de la **fila**, de la **columna** o **general**. Los totales y subtotales se **recalculan sobre las filas** (no se suman promedios ni medianas). Los nulos se excluyen de las medidas numéricas y la tabla informa cuántos («30 sin nota excluidos»). Una medida numérica sobre una dimensión de texto no está disponible y se explica por qué.

## Ejemplos de preguntas resueltas

- **¿Qué porcentaje de las actividades se entrega en cada comisión, por tipo?** Plantilla «Entregas por comisión y actividad»: comisión en filas, tipo de actividad en columnas y el promedio de «Entregada» (% entregadas), con color condicional.
- **¿Cuál es la mediana de días de entrega por comisión?** Fuente `resultados`, comisión en filas y la medida *Mediana de días de entrega*; en el total se recalcula la mediana de todas las entregas.
- **¿Cómo viene la deserción de cada comisión semana a semana?** Plantilla «Deserción por comisión y semana» (fuente `indicadores`): el gráfico se sugiere como líneas porque hay una dimensión temporal.
- **¿Qué porcentaje aprobó cada tipo de actividad, por materia?** Plantilla «Aprobados por tipo y materia».
- **Entregas por tipo de actividad y semana, solo en una materia.** Tipo en filas y semana de vencimiento en columnas, con un filtro por materia (o el filtro global del encabezado).
- **¿Cuántos alumnos distintos entregaron algo en cada mes?** Mes de vencimiento en filas, filtro «Entrega = Entregada» y la medida *Alumnos distintos*.
- **¿Qué parte de cada comisión está en riesgo?** Fuente `alumnos`, comisión en filas, estado del alumno en columnas y *% del total de fila*: cada fila suma 100 %.

## Vistas guardadas y cómo compartirlas

- **Guardar**: el botón «Guardar vista» escribe una fila en `vista_guardada` (usuario, nombre y la definición versionada). Solo guarda la **configuración** (campos, filtros, orden y presentación): nunca datos ni resultados. «Incluir filtros globales» agrega la carrera, el periodo, la materia, el tipo y las fechas del encabezado y la selección cruzada; si el periodo es el vigente se puede guardar como **relativo** (`@periodo_actual`), y la vista mostrará el periodo vigente el día que se abra.
- **Compartir**: el interruptor «Compartir con otras personas» (`compartida = true`) hace que quienes tienen perfil activo la vean en «Compartidas conmigo». Cada persona la calcula con **su propio alcance**; si es menor, un aviso lo dice. Solo la propietaria puede modificarla o borrarla (ni siquiera `admin`); las demás ven los controles de guardar deshabilitados y pueden **duplicarla a sus vistas**.
- **Enlaces**: una vista guardada se abre con `#/explorador?v=<id>`. Un enlace a una vista que no existe o está fuera del alcance muestra «No encontramos esa vista», sin decir cuál de las dos cosas pasó. Una configuración **sin guardar** se comparte con «Copiar enlace» (`?c=`, JSON comprimido con `deflate-raw` en base64url, hasta 1800 caracteres); si no cabe, el botón pasa a «Guardar para compartir».
- **Cambios entre versiones**: al abrir una vista se valida la definición (`ajv`). Un campo que ya no existe se omite con el aviso «Se omitió el campo X que ya no existe» y una `version` mayor que la soportada se rechaza con un mensaje.
- El nombre es único por persona: la base no lo garantiza, lo controla el cliente (ofrece «Reemplazarla» o elegir otro nombre).

## Exportación

El botón «Exportar» ofrece CSV regional (`;` y coma decimal, por omisión), CSV estándar (`,` y punto decimal) y XLSX; el gráfico se baja como PNG desde su propio panel.

- **CSV**: UTF-8 con marca de orden de bytes (Excel respeta los acentos). Las etiquetas que empiezan con `=`, `+`, `-` o `@` llevan una comilla simple delante para que no se lean como fórmula (los números negativos no se tocan). Nombre: `explorador_<nombre-de-la-vista>_<AAAA-MM-DD>.csv`, sin caracteres no válidos.
- **XLSX** (`write-excel-file`, detrás de `escribirXlsx(libro)`): hojas «Tabla» (números numéricos con su formato y totales), «Filtros» (fuente, filtros globales y de la tabla, selección, medidas, fecha y hora de la exportación y de los cortes) y «Notas» (alcance en palabras —por ejemplo «Comisiones de PROG1 2026-2C: 3 de 12»—, comisiones sin datos o desactualizadas y valores descartados por nulos).
- **PNG**: ECharts dibuja el gráfico en SVG sin pantalla; se compone con el título y un pie con los filtros activos y la fecha del último corte, y se rasteriza en un `<canvas>`.
- Todo se genera en el navegador: **no hay peticiones de red**. Si tarda más de un segundo se muestra un indicador de progreso. Se avisa cuando los datos pueden estar incompletos y se rechazan las tablas de más de 100 000 celdas.
- Contiene solo lo que la persona puede ver: un tutor con una comisión exporta solo esa comisión y la hoja «Notas» lo aclara; la prueba automática comprueba que no aparecen otras comisiones ni apellidos del seed.

## Rendimiento y límites

- Meta: una tabla sobre 100 000 filas se calcula en menos de 500 ms (prueba automática con la mejor de tres pasadas; los totales y subtotales se recomponen desde los grupos más finos sin volver a recorrer las filas; solo la mediana y los alumnos distintos las recorren de nuevo, y con la mediana, dos filas, columnas, totales y subtotales la tabla queda por debajo de 2 s aun con la máquina cargada). El cálculo usa `crearConjunto().filtrar().agrupar()` del motor local y agrupaciones perezosas: solo se calcula lo que la tabla muestra. El módulo `pivot/` es puro y se puede mover a un Web Worker si una medición futura lo exige.
- Antes de cargar se estima la cantidad de filas; con **más de 150 000** se pide confirmación y se ofrece restringir por periodo o materia. Los dictados se cargan de a páginas y la tabla se recalcula con lo recibido.
- La tabla dibuja hasta 1500 filas; la exportación incluye todas.
- Los componentes, el cálculo y la exportación XLSX se cargan con `import()` diferido: no engordan el paquete inicial.

## Estructura

```
app/src/vistas/explorador/
├─ index.tsx / Explorador.tsx     definición de la vista y pantalla
├─ fuentes/                       campos, aplanado, derivadas de fecha, codificación en enteros, carga (useFuente)
├─ pivot/                         configuración, esquema (ajv), cálculo, operaciones, gráfico, plantillas, URL
├─ componentes/                   zonas de campos, tabla, gráfico, filtros, opciones, diálogos
├─ vistas-guardadas/              consultas y mutaciones de vista_guardada, apertura desde la URL
├─ exportacion/                   CSV, XLSX, PNG, notas y filtros del libro
└─ pruebas/                       Vitest + Testing Library (cliente demo y PGlite con la RLS real)
```

## Decisiones y supuestos

- Tabla dinámica propia en lugar de una librería de pivot (pesadas o poco accesibles); `@dnd-kit/core` para el arrastre accesible y menús «Mover a…» como alternativa.
- «Alumnos distintos» cuenta **inscripciones** distintas (un alumno en dos comisiones cuenta dos veces).
- `resultados` incluye solo actividades `incluida`; una actividad sin entrega que todavía no venció no cuenta como no entregada (su indicador 0/1 queda sin dato).
- Los filtros globales `tipo` y `desde`/`hasta` se aplican sobre `resultados` (al tipo de actividad y a la fecha de vencimiento); en `indicadores`, `desde`/`hasta` ya vienen aplicados a la serie; `alumnos` no los usa.
- Con el cliente demo, la escritura de `vista_guardada` exige la capacidad `gestion_escribir` (el tutor del demo no puede guardar vistas); en la base real basta un perfil activo y ser la propietaria.
