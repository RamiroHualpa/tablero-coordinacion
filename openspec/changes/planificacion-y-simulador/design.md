# Diseño: planificacion-y-simulador

## Contexto

Vistas 9.5 y 9.6 de `docs/arquitectura.md`. Responden preguntas de decisión («¿qué fecha?», «¿cuántos TP?», «¿y si cambiamos la condición?») con cálculo local sobre el detalle del dictado y el evaluador de reglas del change 6. Todo es de solo lectura salvo las entradas de bitácora que el usuario pide.

## Carpetas y componentes compartidos

Escribe **solo** en:

```
app/src/vistas/planificacion/   DefinicionDeVista { id:'planificacion', ruta:'/planificacion', orden:30 }
├─ calculo/        módulo puro (TS, sin React): modelo de tasas, distribución de aprobados, tabla N×comisión, comparación
├─ componentes/    FormularioEscenario, TablaHabilitados, TablaCuantosTP, ComparadorDeFechas, PanelSupuestos
├─ datos/          carga de varios dictados, registro de decisión en bitácora
└─ pruebas/
app/src/vistas/simulador/       DefinicionDeVista { id:'simulador', ruta:'/simulador', orden:31 }
├─ parametros/     extracción y aplicación de parámetros editables sobre el árbol de reglas
├─ componentes/    PanelParametros, TablaDelta, MatrizDeEstados, FormularioPropuesta
└─ pruebas/
```

El simulador puede importar `planificacion/calculo/` (mismo change). **Ninguno importa de las carpetas de los changes 9, 10 y 12**; se comunican con ellos por URL (por ejemplo `#/administracion/reglas`) y por la tabla `bitacora`.

Reusa del change 8: `DefinicionDeVista`, `useSesion`, `useCliente`, `useCatalogo`, `useFiltros`, `useSeleccionCruzada`, `useDetalleDictado`, motor local (agrupar y medidas), `GraficoBase`, `MapaDeCalor`, `TablaDatos`, `ChipFrescura`, `EstadoVacio`, `EstadoError`, `Cargando`, `ModalConfirmar`, `evaluarCondiciones`. Fuera de las carpetas solo `docs/planificacion-y-simulador.md` y, si falta, `ajv` en `app/package.json`.

## Decisiones técnicas

1. **Reusar el evaluador con reglas virtuales.** La exigencia de un escenario se traduce a un documento de reglas con una condición `{ cantidad_aprobadas: { tipo: 'tp', min: N } }` (o `todas` de `aprobada` por clave) y se evalúa con `evaluarVarios(reglas, catalogo, alumnos)` del change 6. Para limitar la cuenta a los TP que vencen hasta la fecha candidata, se pasa un catálogo en el que las actividades posteriores a esa fecha tienen `incluida = false`: el evaluador las poda solo (semántica «actividades no incluidas» del change 6). Garantiza que los habilitados «hoy» coincidan con los de la vista Comisión.
2. **Proyección por distribución, no por simulación aleatoria.** Para cada alumno: `k` = TP ya contados; `r` actividades pendientes con probabilidad `p_i` de pasar a contar. La distribución de la cantidad final se obtiene con la convolución de Bernoulli (Poisson-binomial, programación dinámica `O(r·M)`). La probabilidad de alcanzar N para todos los N sale del mismo vector, de modo que la tabla «cuántos TP pedir» no cuesta más que un escenario. Determinista y reproducible (sin Monte Carlo, sin semillas).
3. **`p_i` desde tasas observadas, segmentadas.** `p = tasa_entrega × tasa_aprobacion` con `tasa_entrega` = `a_tiempo` para actividades futuras y `tardia` para vencidas sin entrega. Si el criterio es «aprobado o entregado pendiente de corrección», una entrega sin corregir cuenta como aprobada con probabilidad `tasa_aprobacion`. Segmentos: comisión × estado del alumno (activo, en riesgo, inactivo), con respaldo a comisión y a dictado si hay menos de 10 observaciones. Las tasas se estiman con las actividades vencidas dentro de la ventana de ritmo.
4. **Rango con peor y mejor semana.** Se recalcula con la tasa semanal mínima y máxima de la ventana; es una cota de sensibilidad, no un intervalo de confianza, y la interfaz lo dice («rango según el ritmo de las últimas semanas»).
5. **Sin probabilidades por alumno en la interfaz.** El cálculo usa probabilidades individuales internamente; la salida son agregados por comisión. Las funciones exportadas del módulo `calculo/` devuelven solo agregados (así es imposible filtrarlas por accidente en un componente).
6. **Denominador explícito.** Base «matriculados» (por defecto) o «activos»; siempre se informa cuántos alumnos quedan fuera. Los inactivos cuentan como no habilitados salvo que se pase a «activos», que es lo que la coordinación necesita para ver el efecto real de la deserción.
7. **Modo de ritmo manual.** Se permite fijar `a_tiempo`, `tardia` y `aprobacion` a mano (por ejemplo para «¿y si recuperamos el ritmo de la primera mitad?»); la proyección con esos valores se rotula «supuesto manual».
8. **Escenario en la URL.** `#/planificacion?m=<materia>&f=2026-12-05,2026-12-12&n=5&c=aprobado&b=matriculados&v=4s`. Se lee con el parser de filtros del change 8 usando claves propias (sin colisionar con los globales) y se serializa con valores cortos.
9. **Carga de varios dictados.** Un escenario por materia puede abarcar dictados de distintos campus: se piden con `useDetalleDictado` en paralelo con progreso por dictado y se calcula por dictado; el total combina solo las comisiones con datos frescos.
10. **Simulador: parámetros por recorrido del árbol.** `parametros/extraer.ts` recorre `condiciones[*].si` y `nota_final` y produce una lista de descriptores `{ ruta, tipo, valor, min, max, etiqueta }`; `parametros/aplicar.ts` devuelve un clon de las reglas con los cambios (inmutable, con `structuredClone`). Los cambios por actividad (`aprobacion_min`, `incluida`) se aplican como sustituciones sobre una copia del conjunto de actividades antes de evaluar, sin tocar la tabla.
11. **Delta con el mismo evaluador.** Se evalúa el detalle con las reglas vigentes y con las simuladas, y se agrega por comisión (cantidades, porcentajes, diferencia en puntos porcentuales y matriz de transición de `estado_final`). Sin nombres de alumnos. Si el volumen lo exige, el cálculo se mueve a un Web Worker sin cambiar el contrato (el módulo es puro).
12. **Proponer ≠ guardar.** «Proponer el cambio» solo inserta en `bitacora` (ámbito dictado) el motivo, el resumen de parámetros y el efecto agregado. Para aplicar el cambio, la persona copia el JSON y lo carga en Administración (la vista ofrece el enlace si el rol puede).
13. **Rendimiento.** Metas: un escenario de 20 comisiones × 500 alumnos < 300 ms; recálculo del simulador < 300 ms. Se verifican en pruebas de humo con el seed ampliado.
14. **Pruebas.** Vitest sobre el módulo puro con casos de mano (alumnos construidos para dar probabilidades 0 y 1, donde el resultado es exacto), propiedad de monotonía en N, coincidencia con el evaluador en «hoy», y vectores del change 6 para el simulador; Testing Library para las vistas con el cliente demo.

## Entidades

Lee: `dictado` (`reglas`, `umbrales`), `actividad`, `comision`, `inscripcion`, `resultado`, `estado_alumno`, `snapshot` (frescura), `bitacora`. Escribe: `bitacora` (solo inserta).

## Riesgos

- **Sobreinterpretación de la proyección.** Un modelo de tasas es simple. Mitigación: panel de supuestos siempre visible, rangos, rótulo «proyección» y nada de recomendaciones automáticas.
- **Actividades sin clasificar** que vuelvan engañosos los TP disponibles: se bloquea el cálculo con un aviso hacia Administración.
- **Reglas con operadores nuevos** que el extractor de parámetros no conoce: se muestran como «no editable» y el simulador sigue funcionando con las reglas tal cual.
- **Comisiones con datos viejos** distorsionando totales: se excluyen del total con indicación.

## Supuestos

- Se alinea con el change 3 (tablas y capacidades) y el change 6 (`validarReglas`, `evaluar`, `evaluarVarios`, `cantidad_aprobadas`, plantillas, semántica de actividades no incluidas) tal como están escritos; el envoltorio `evaluarCondiciones` del change 8 adapta los datos.
- Insertar en `bitacora` requiere la capacidad `gestion_escribir` y alcance sobre el ámbito (`admin`, `coordinacion_carrera`, `coordinacion_materia`); por eso `tutor` y `lectura` no ven los botones de registrar.
- El estado del alumno (activo, en riesgo, inactivo) viene de `clasificarAlumno` o de la columna que agregue el change 7 (ver change 8); la base «activos» usa esa clasificación.
- La entrada de bitácora de una propuesta o decisión se inserta con `automatica = false` (es una decisión humana); las notas del change 9 llevan `automatica = true`.
- «Aprobada» significa corregida con nota ≥ `aprobacion_min` de la actividad (definición del change 6); «entregada» significa `entrega = entregada`.
- `bitacora` acepta ámbito `dictado` o `carrera` y permite insertar a los roles de gestión.
- La tabla `actividad` trae `vence`, `tipo`, `clave`, `incluida` y `aprobacion_min` (sección 5).
- La ventana de ritmo se mide en semanas desde la fecha de corte del dictado, no desde hoy.
- Las claves de la URL propias de esta vista (`m`, `f`, `n`, `c`, `b`, `v`) no colisionan con las de los filtros globales del change 8.
- El simulador solo actúa sobre un dictado por vez.
