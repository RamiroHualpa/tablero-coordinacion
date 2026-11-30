# Guía de coordinación: usar el tablero para decidir

Versión del sistema: 0.1.0

<!-- vistas: Panorama, Materia, Comisión, Alumno, Cargas, Alertas, Planificación, Simulador, Explorador, Administración -->

Esta guía es para la coordinación de carrera, de materia y quienes consultan el tablero. No hace falta saber programar. Cada sección responde una decisión concreta: qué mirar, qué tocar y cómo dejar registrado lo que se decidió.

> **Convención para quien edite esta guía.** Los nombres de las pantallas del menú se escriben en negrita después de la palabra «vista» (por ejemplo, «la vista **Panorama**»). Una prueba automática (`herramientas/pruebas_js/documentacion.test.mjs`) comprueba que cada una exista en el tablero; si se renombra una vista y la guía no se actualiza, la prueba falla. Los comandos de la skill se escriben con el prefijo `python -m relevamiento`.

## Antes de empezar: cómo se ve el tablero

El tablero muestra **hechos por comisión** que traen los tutores con la skill de relevamiento (ver [`guia-tutor.md`](guia-tutor.md)). Cada persona ve solo lo que su perfil permite: un tutor, su comisión; coordinación de materia, su materia; coordinación de carrera, toda la carrera.

El menú lateral tiene diez vistas:

| Vista | Para qué sirve |
|---|---|
| Panorama | Estado de toda la carrera de un vistazo |
| Materia | Comparar las comisiones de una materia |
| Comisión | Padrón y avance de una comisión |
| Alumno | Ficha de un alumno dentro de su alcance |
| Cargas | Qué comisiones están al día y cuáles no |
| Alertas | Bandeja de alertas y bitácora de decisiones |
| Planificación | Fecha del parcial y cuántos TP exigir |
| Simulador | Probar un cambio de condiciones sin aplicarlo |
| Explorador | Tablas dinámicas libres, vistas guardadas y exportación |
| Administración | Catálogo, reglas, umbrales y usuarios (según el rol) |

Arriba están los **filtros globales** (carrera, periodo, materia, comisión, fechas) y se aplican a casi todas las vistas. Los filtros activos se ven como etiquetas debajo del encabezado.

### Cómo leer el Panorama y los filtros cruzados

1. En el menú lateral abrí la vista **Panorama**.
2. Arriba hay siete indicadores que suman la última carga de cada comisión: matriculados, activos, en riesgo, inactivos, deserción, entregas al día y corrección pendiente.
3. El **mapa de calor** cruza materia y comisión. Elegí la medida (deserción o entregas al día). Desde 15 % de deserción el color es crítico; de 10 a 15 %, aviso; «sin datos» **no** es 0 %.
4. **Filtro cruzado:** un clic en una celda del mapa selecciona esa comisión y limita los indicadores, la tendencia semanal y las alertas de la pantalla a ella. Con Ctrl o Mayús sumás más. Para volver, quitá la etiqueta de selección. Desde ahí, «Abrir comisión» te lleva a la vista **Comisión**.
5. Mirá siempre la **frescura**: si una comisión no cargó datos hace más de una semana, sus números están viejos.

**Qué deberías ver:** los siete indicadores cambiando al seleccionar una comisión y una etiqueta que indica la selección.

## Decisión 1: ¿en qué fecha tomamos el parcial común?

La vista **Planificación** compara fechas candidatas; **no recomienda** una: muestra qué pasaría con cada una.

1. En el menú, abrí la vista **Planificación** y elegí la materia.
2. Poné la fecha propuesta del parcial como primera fecha candidata y, si querés comparar, una segunda (hasta tres).
3. En «Cuándo cuenta un TP» dejá «aprobado» (corregido y aprobado). Cambiá a «aprobado o entregado pendiente de corrección» solo si hay mucha corrección atrasada: la pantalla te dice de cuántas entregas sin corregir depende el resultado.
4. Mirá **Habilitados por comisión**: para cada comisión, cuántos alumnos están habilitados **hoy** (con los datos del último corte) y cuántos **se proyectan** a esa fecha, con un rango.
5. Mirá **Comparación de fechas**: lado a lado, con la diferencia en puntos porcentuales y «qué cambia entre fechas» (por ejemplo, qué TP vence entre una fecha y la otra).
6. Cambiá la base de «matriculados» a «activos» para ver el efecto real de la deserción.
7. Revisá el panel **Supuestos** (siempre visible): ventana de ritmo usada y tasas.
8. Con la decisión tomada, pulsá **Registrar decisión**, elegí la fecha y escribí el motivo. Queda en la bitácora con un resumen automático (materia, fecha, exigencia y porcentajes).

**Qué deberías ver:** una tabla de habilitados por comisión para dos fechas candidatas y, al final, una nueva entrada en la bitácora (vista **Alertas**, pestaña de bitácora).

El escenario vive en la dirección de la página: el botón «Copiar enlace del escenario» sirve para compartirlo. Quien lo abra ve el mismo cálculo con los datos **de su** alcance.

## Decisión 2: ¿cuántos TP exigimos para habilitar?

1. En la vista **Planificación**, sección **Cuántos TP pedir**: hay una fila por cantidad exigida (de 0 al total de TP) y una columna por comisión, más el total.
2. Compará la columna «Total» entre filas. Por ejemplo, «exigir 4 TP habilita hoy al 38 % y proyecta 55 % (47 a 63 %); exigir 3 proyecta 71 %». Los números del ejemplo son inventados.
3. Buscá la fila marcada «vigente»: es lo que hoy dicen las reglas del dictado.
4. Un clic en una celda fija esa cantidad en el escenario y limita las tablas a esa comisión.
5. Registrá la decisión como en el caso anterior.

**Qué deberías ver:** cómo sube o baja el porcentaje de habilitados al exigir más o menos TP, y qué comisiones sufren más el cambio.

## Decisión 3: ¿qué pasa si cambiamos una condición de regularidad o promoción?

El simulador trabaja sobre **una copia** de las reglas; cerrar la pantalla sin proponer no cambia nada.

1. Abrí la vista **Simulador** y elegí el dictado.
2. Cambiá un parámetro: por ejemplo, la nota mínima de una actividad, la cantidad de TP aprobados, los pesos de la nota final o qué actividades se piden.
3. Mirá el **efecto por comisión**: cuántos alumnos más (o menos) cumplen cada condición, en cantidad y en puntos porcentuales, comparando reglas vigentes y simuladas. La matriz de **estado final** muestra, por ejemplo, cuántos pasan de «Regular» a «Promocionado».
4. Si los pesos de la nota final no suman 1, la pantalla lo avisa y bloquea solo esa parte.
5. Para llevarlo adelante: **Proponer el cambio** (con motivo obligatorio) deja una entrada en la bitácora con lo cambiado y su efecto. **No modifica las reglas.** Para aplicarlo, copiá las reglas simuladas (botón «Copiar» o «Descargar») y pegalas en la vista **Administración**, página Reglas y umbrales.

**Qué deberías ver:** una tabla comisión por condición con la diferencia («+14 (+3,8 pp)») y la propuesta en la bitácora.

## Decisión 4: una alerta de deserción al 15 %

La alerta crítica de deserción aparece cuando 15 % o más de los alumnos de la base inicial de una comisión se dieron de baja o están inactivos (el 10 % abre un aviso).

1. Abrí la vista **Alertas**. La bandeja muestra las abiertas y en revisión; las críticas van primero.
2. Abrí la alerta. Verás el valor frente al umbral, desde cuándo está abierta y un minigráfico de las últimas semanas.
3. Pulsá **Ver en contexto**: abre la vista **Comisión**, filtrada a los alumnos inactivos y en riesgo de esa comisión, para entender quiénes y por qué.
4. Pulsá **Tomar**: pasa a «en revisión» y te asigna como responsable (podés elegir a otra persona).
5. Escribí una nota con lo que se hizo (por ejemplo, «Se escribió a los tutores para recontactar a los inactivos»). Las notas son de solo agregado: no se editan ni se borran.
6. Cuando la situación se resolvió, **Marcar como resuelta**. Si decidís no actuar, **Descartar** pide un motivo que queda en el historial.

**Qué deberías ver:** la alerta pasando a «resuelta» (o «descartada»), con su historial de cambios y notas.

El sistema también cierra alertas solo, pero únicamente las que nadie gestionó. Una alerta que tomaste sigue abierta, con la marca «Condición resuelta, pendiente de cierre», hasta que la cierres vos.

## Bitácora de decisiones

En la vista **Alertas** hay una pestaña de bitácora: una línea de tiempo de las decisiones, por carrera, materia y comisión. Sirve para dejar asentado el porqué.

- **Nueva entrada:** escribí el texto (hasta 2000 caracteres) y elegí el ámbito. El autor y la fecha los pone el sistema.
- **Solo agregado:** no se edita ni se borra. Para corregir, «Agregar corrección» crea una entrada nueva que referencia la anterior.
- **Filtros:** ámbito, fechas, autor, solo con alerta y búsqueda de texto. Las entradas automáticas (cambios de estado de alertas) se pueden ocultar.

## Explorador, vistas guardadas y exportación

La vista **Explorador** es una tabla dinámica libre, para preguntas que nadie previó.

1. Elegí la **fuente de datos** (resultados por actividad, alumnos o indicadores) o empezá desde una plantilla (por ejemplo «Entregas por comisión y actividad»).
2. Llevá campos a **Filas**, **Columnas**, **Medidas** y **Filtros** (arrastrando o con el menú «Mover a…» de cada campo).
3. El gráfico se arma desde la misma configuración.
4. **Guardar vista** conserva la configuración (no los datos). Con «Compartir con otras personas» la ven quienes tienen perfil activo; cada una la calcula con **su propio alcance**.
5. **Exportar:** CSV regional (punto y coma, para Excel en español), CSV estándar o XLSX. El libro XLSX incluye hojas de filtros y de notas con el alcance real de quien exportó. Todo se genera en tu navegador.
6. Ninguna fuente tiene nombre de alumnos ni rankings de personas.

**Qué deberías ver:** una tabla con totales recalculados (no sumas de promedios) y la nota de cuántos datos nulos se excluyeron.

## Administración

La vista **Administración** es para coordinación de carrera y administración del sistema. Tiene cuatro páginas:

- **Catálogo:** carreras, campus, periodos, materias, dictados y comisiones. Nada se borra: se cierran. Si la skill avisó «comisión no catalogada», se da de alta acá con su número de grupo.
- **Actividades:** clasifica las actividades que llegan de Moodle (tipo, si es obligatoria, nota mínima, si cuenta). Es lo que permite que Planificación y las reglas funcionen.
- **Reglas y umbrales:** las reglas de «habilitado» y «promociona» por dictado, y los umbrales de alertas (por ejemplo, 10 % y 15 % de deserción). Los cambios se reflejan en las alertas **después de la próxima carga**.
- **Usuarios** (solo administración): alta de tutores (invitación en Supabase y perfil acá), alcances y bajas. El detalle paso a paso está en [`administracion.md`](administracion.md).

## Glosario

| Término | Definición exacta en este sistema |
|---|---|
| **Corte** | Momento en que la skill leyó Moodle para armar una carga (la fecha de corte). Todos los plazos se miden contra el corte, no contra la fecha de hoy |
| **Frescura** | Tiempo transcurrido desde el último corte de una comisión. Por omisión, aviso a los 7 días y crítica a los 14 |
| **Matriculado** | Inscripción activa en la comisión (las bajas no cuentan) |
| **Activo** | Abrió la materia en los últimos 14 días o entregó algo en ese lapso (valores por omisión, configurables por dictado) |
| **En riesgo** | Aunque no esté inactivo: dos o más actividades vencidas seguidas sin entregar; o entró al campus pero hace más de 7 días que no abre la materia; o más de 14 días sin abrir con alguna vencida sin entregar |
| **Inactivo** | Más de 21 días sin abrir la materia y sin entregar ninguna de las dos últimas actividades vencidas; o nunca abrió la materia pasados 21 días del inicio |
| **Sin dato de acceso** | Moodle no informó los accesos. Nunca se lo trata como inactivo ni como «nunca entró» |
| **Deserción** | Alumnos de la **base inicial** (los inscriptos en las primeras semanas del periodo) que hoy están dados de baja o son inactivos, dividido por esa base. Si el sistema empezó a usarse con el periodo avanzado, se mide «desde la primera carga» |
| **Habilitado** | Cumple la condición que fijan las reglas del dictado (por ejemplo, tener aprobados N TP). En Planificación, cumple la exigencia que elegiste en el escenario |
| **Proyección** | Estimación de cuántos alumnos llegarían a cumplir una condición en una fecha futura, con supuestos visibles y un rango. Ver «Límites de interpretación» |
| **Alcance** | Las carreras, materias o comisiones que tu perfil puede ver |

Los valores por omisión y su definición completa están en [`indicadores.md`](indicadores.md).

## Límites de interpretación (leer antes de usar los números)

- **La proyección no es una predicción.** Es un modelo simple de tasas basado en el ritmo reciente: supone que cada TP es independiente y que el ritmo se mantiene, y no conoce prórrogas, recuperatorios, feriados ni cambios de fecha. El rango es una cota de sensibilidad (peor y mejor semana reciente), no un intervalo de confianza. Con pocos datos es frágil: mirá siempre el rango y el panel de supuestos.
- **El tablero no evalúa personas.** Muestra hechos por comisión. No hay rankings ni puntajes de alumnos ni de tutores. Los nombres de tutores aparecen como dato de contacto y de ruteo, no como medida de desempeño. Los números son insumos para decidir, no calificaciones.
- **Una comisión con datos viejos no es una comisión sin problemas.** Las comisiones desactualizadas se excluyen de los totales y se marcan; el total dice de cuántas comisiones se compone.
- **Un 0 no es lo mismo que «sin datos».** Mirá siempre si la comisión cargó.
- **Quien ve menos, ve distinto.** Un enlace compartido muestra el cálculo con el alcance de quien lo abre.
- **Los alumnos no deben ser contactados a partir de una sola cifra.** El tablero señala dónde mirar; la decisión y el contacto siguen siendo humanos.

## Pedir un relevamiento completo (coordinación)

Quien tiene rol de coordinación de carrera puede relevar todo el campus desde su PC con `python -m relevamiento relevar --todo` (ver [`guia-tutor.md`](guia-tutor.md) para la instalación). Se recomienda hacerlo una vez por semana y registrar en la bitácora cuando se detecte una comisión sin datos.
