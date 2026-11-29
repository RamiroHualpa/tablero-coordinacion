# Vistas de lectura

## ADDED Requirements

### Requirement: Panorama de carrera
La vista Panorama SHALL mostrar tarjetas de KPI (matriculados, activos, en riesgo, inactivos, tasa de deserción, entregas al día, corrección pendiente), un mapa de calor materia × comisión con selector de medida (deserción o entregas al día), una tendencia semanal de la medida elegida, el listado de alertas abiertas y el estado de frescura, leyendo solo datos agregados.

#### Scenario: KPIs con filtros
- **WHEN** se filtra por periodo 2026-2C y materia PROG1
- **THEN** los KPI suman únicamente las comisiones de ese dictado, usando el `indicador_comision` más reciente de cada una

#### Scenario: Mapa de calor
- **WHEN** se muestra el mapa de calor de deserción
- **THEN** cada celda muestra el valor numérico además del color, las celdas con tasa ≥ 15 % llevan marca de «crítica» y las de 10 % a 15 % de «aviso»

#### Scenario: Clic en una celda
- **WHEN** el usuario hace clic en una celda materia × comisión
- **THEN** se aplica la selección cruzada y la tendencia y las alertas se limitan a esa comisión; un segundo control «Abrir comisión» navega a la vista Comisión

#### Scenario: Sin datos en una comisión
- **WHEN** una comisión no tiene ningún indicador
- **THEN** su celda se muestra vacía con la leyenda «sin datos» y no cuenta como 0 %

### Requirement: Vista de materia (dictado)
La vista Materia SHALL mostrar, para un dictado, la comparativa de comisiones (barras por medida elegida), la curva de entregas por actividad ordenada por fecha de vencimiento, la demora de corrección por comisión, el avance del curso (actividades vencidas sobre total) y la tabla de actividades con su clave y tipo.

#### Scenario: Curva de entregas
- **WHEN** se abre un dictado
- **THEN** el eje X son las actividades incluidas por vencimiento, la serie es el porcentaje de entregas sobre matriculados activos por comisión y las actividades sin clasificar se marcan

#### Scenario: Actividades no incluidas
- **WHEN** una actividad tiene `incluida = false`
- **THEN** no aparece en los gráficos ni en los porcentajes y se lista aparte como «excluida» o, si `clasificada = false`, como «sin clasificar»

#### Scenario: Comparación sin ranking
- **WHEN** se ordena la comparativa de comisiones
- **THEN** el orden por defecto es el del nombre de comisión, el orden por valor lo pide explícitamente el usuario y ninguna columna numera posiciones

### Requirement: Vista de comisión
La vista Comisión SHALL mostrar el padrón con estado de cada alumno (activo, en riesgo, inactivo, baja), la matriz alumno × actividad con el estado de entrega y la nota, las condiciones calculadas con el evaluador de reglas del dictado y los datos de contacto del docente a cargo.

#### Scenario: Matriz de entregas
- **WHEN** se abre una comisión
- **THEN** cada celda muestra símbolo y texto accesible (entregada, borrador, sin entrega, corregida con nota), las columnas siguen el orden de vencimiento y el encabezado fija su posición al desplazar

#### Scenario: Condiciones calculadas
- **WHEN** el dictado tiene reglas válidas
- **THEN** cada alumno muestra las condiciones (por ejemplo «Habilitado al 2.º parcial») calculadas en el navegador con `evaluar` y el resumen cuenta cuántos las cumplen

#### Scenario: Dictado sin reglas
- **WHEN** `reglas` está vacío o es inválido
- **THEN** la columna de condiciones se reemplaza por un aviso «Este dictado no tiene reglas válidas» con enlace a Administración si el rol lo permite

#### Scenario: Orden del padrón
- **WHEN** se abre el padrón
- **THEN** se ordena por apellido y nombres, no muestra puntajes ni posición y permite filtrar por estado

### Requirement: Estado del alumno leído, no recalculado
Las vistas SHALL mostrar el estado de cada alumno (activo, en riesgo, inactivo, baja) tomándolo de `estado_alumno.clasificacion` del último snapshot de su inscripción, y MUST NOT recalcularlo en el navegador.

#### Scenario: Clasificación guardada
- **WHEN** la fila del último snapshot trae `clasificacion = en_riesgo` y `motivos = {racha}`
- **THEN** el padrón muestra «en riesgo» con el motivo y no aplica ningún criterio propio

#### Scenario: Sin dato de acceso
- **WHEN** `clasificacion` es nula y `acceso_materia` es `sin_dato`
- **THEN** el padrón muestra «sin dato de acceso» y no lo cuenta como inactivo

### Requirement: Vista de alumno
La vista Alumno SHALL buscar alumnos por apellido o nombres (mínimo 3 caracteres, dentro del alcance) y mostrar una ficha con sus inscripciones en el campus: dictado, comisión, estado, avance por actividad, accesos y condiciones calculadas.

#### Scenario: Alumno en varias materias
- **WHEN** el alumno cursa dos dictados del mismo campus
- **THEN** la ficha muestra una sección por dictado dentro del alcance del usuario y omite en silencio los que quedan fuera

#### Scenario: Homónimos
- **WHEN** la búsqueda devuelve dos alumnos con el mismo nombre
- **THEN** la lista los distingue por campus y comisión sin mostrar email ni DNI

#### Scenario: Sin ficha de contacto personal
- **WHEN** se abre una ficha
- **THEN** no hay email, DNI ni teléfono; el contacto se hace por el campus y la ficha enlaza al perfil del alumno en Moodle solo con el `moodle_user_id` y la URL del campus

### Requirement: Alertas abiertas en modo lectura
El tablero SHALL ofrecer el hook `useAlertasAbiertas(filtros)` que devuelve las alertas abiertas o en revisión dentro del alcance, y el Panorama SHALL listarlas con tipo, nivel, ámbito, valor y umbral, enlazando al contexto.

#### Scenario: Alerta crítica de deserción
- **WHEN** una comisión supera el 15 %
- **THEN** el listado la muestra con nivel «crítica», el valor y el umbral, y el enlace abre la vista Comisión de esa comisión

#### Scenario: Gestión no disponible
- **WHEN** el change de alertas todavía no está instalado
- **THEN** el listado es de solo lectura y no muestra controles de estado ni de responsable
