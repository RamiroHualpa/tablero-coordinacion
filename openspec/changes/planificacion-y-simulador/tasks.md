# Tareas: planificacion-y-simulador

## 1. Módulo de cálculo (puro)

- [ ] 1.1 Definir los tipos del escenario (materia, dictados, fechas, exigencia, criterio, base, ventana) y la serialización a la URL.
- [ ] 1.2 Implementar la selección de TP disponibles a una fecha (tipo `tp`, incluidos, con `vence` hasta la fecha), el catálogo con `incluida = false` para las actividades posteriores y la construcción de la condición virtual para `evaluarVarios` del change 6.
- [ ] 1.3 Implementar el cálculo de «hoy»: habilitados por comisión con criterio «aprobado» o «aprobado o entregado pendiente» y base «matriculados» o «activos».
- [ ] 1.4 Implementar la estimación de tasas (`a_tiempo`, `tardia`, `aprobacion`) por comisión y estado con respaldo a comisión y dictado, y la ventana de ritmo (4 semanas, 2 semanas, todo, manual).
- [ ] 1.5 Implementar la distribución de aprobados por alumno (programación dinámica) y la agregación a valor esperado por comisión y total, con rango por peor y mejor semana.
- [ ] 1.6 Implementar la tabla N × comisión desde el mismo vector y la comparación de hasta 3 fechas con diferencias y TP que se suman.
- [ ] 1.7 Pruebas: casos de probabilidad 0 y 1 con resultado exacto, monotonía en N, coincidencia de «hoy» con el evaluador, fecha anterior al corte, ventana sin vencimientos, segmento chico con respaldo, ausencia de salidas por alumno, rendimiento (< 300 ms con 500 alumnos).

## 2. Vista de planificación

- [ ] 2.1 Crear `app/src/vistas/planificacion/index.ts` con la `DefinicionDeVista` (orden 30) y el estado del escenario en la URL.
- [ ] 2.2 Implementar el formulario de escenario (materia, fechas, exigencia por cantidad o por lista de claves, criterio, base, ritmo).
- [ ] 2.3 Implementar la tabla de habilitados por comisión (hoy, proyectado con rango) y los avisos de datos desactualizados, dictado sin clasificar y comisión excluida.
- [ ] 2.4 Implementar la tabla «cuántos TP pedir» como mapa de calor, con marca de la exigencia vigente y clic que fija N y selecciona la comisión.
- [ ] 2.5 Implementar el comparador de fechas con gráfico de barras agrupadas, diferencias y «qué cambia entre fechas».
- [ ] 2.6 Implementar el panel de supuestos (tasas usadas, ventana, base, segmentos con respaldo) y los textos de «proyección».
- [ ] 2.7 Implementar «Registrar decisión» en `bitacora` con el resumen del escenario y de las fechas comparadas.
- [ ] 2.8 Pruebas de vista contra el cliente demo: escenario por cantidad y por claves, materia en dos campus, enlace compartido, registro de decisión, rol sin gestión.

## 3. Simulador

- [ ] 3.1 Implementar `parametros/extraer` y `parametros/aplicar` sobre el árbol de reglas con clon inmutable y marca de «no editable» para operadores desconocidos.
- [ ] 3.2 Implementar las sustituciones simuladas de `aprobacion_min` e `incluida` por actividad.
- [ ] 3.3 Implementar el cálculo del delta por comisión y total (cantidad, porcentaje, diferencia en pp) y la matriz de transición de `estado_final`.
- [ ] 3.4 Crear `app/src/vistas/simulador/index.ts` con la `DefinicionDeVista` (orden 31), el selector de dictado y el panel de parámetros con «Revertir».
- [ ] 3.5 Implementar la validación contra el schema del change 6 y el aviso de pesos que no suman 1.
- [ ] 3.6 Implementar «Proponer el cambio» (motivo obligatorio, inserción en `bitacora`) y «Copiar/Descargar reglas simuladas» con enlace a Administración según rol.
- [ ] 3.7 Implementar el modo exploración para `tutor` y `lectura`.
- [ ] 3.8 Pruebas: reglas vigentes → delta 0, cambios de cantidad y de nota mínima con resultado conocido en el seed, pesos que no suman, reglas inválidas, no escritura en `dictado` (el cliente demo registra intentos de escritura), recálculo < 300 ms sin red.

## 4. Documentación y cierre

- [ ] 4.1 Escribir `docs/planificacion-y-simulador.md` con cómo leer la proyección, sus límites y un ejemplo de decisión paso a paso.
- [ ] 4.2 Verificar que no se escribió fuera de `app/src/vistas/planificacion/`, `app/src/vistas/simulador/` y `docs/planificacion-y-simulador.md`, y que ninguna pantalla muestra probabilidades o puntajes por alumno.
- [ ] 4.3 Revisión final: sin datos reales, sin `service_role`, todas las pruebas verdes.
