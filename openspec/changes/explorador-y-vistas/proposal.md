# Change 12: explorador-y-vistas

## Por qué

Las vistas de los changes 8 a 11 responden las preguntas previstas. La coordinación va a hacer otras que nadie previó: «entregas por tipo de actividad y semana, solo en Programación I de Mendoza», «mediana de días de entrega por comisión». Para eso hace falta la herramienta que más se parece a Power BI: una tabla dinámica libre, con un gráfico atado y la posibilidad de guardar el resultado y compartirlo, sin pedirle a nadie una consulta nueva.

## Qué cambia

- **Explorador (tabla dinámica libre)**: elegir fuente de datos, arrastrar o seleccionar dimensiones a filas y columnas, elegir medidas (conteo, porcentaje, promedio, mediana, mínimo, máximo, suma, conteo de alumnos distintos), agregar filtros por dimensión, totales y subtotales, orden, formato condicional y expansión de niveles.
- **Gráfico asociado**: barras agrupadas o apiladas, líneas y mapa de calor generados desde la misma configuración, con filtro cruzado hacia la tabla.
- **Vistas guardadas**: guardar la configuración como vista propia (`vista_guardada`), compartirla con otras personas, duplicarla, renombrarla y borrarla; enlaces a una vista guardada.
- **Exportación**: CSV y XLSX de la tabla tal como se ve (y gráfico como imagen), con las hojas de filtros y de notas, respetando el alcance del usuario y sin datos personales de alumnos.
- Tres fuentes de datos: `resultados` (por alumno y actividad, sin identificar alumnos), `alumnos` (estado por inscripción) e `indicadores` (serie por comisión).

## Impacto

- **Depende de**: change 8 (motor local, `useDetalleDictado`, `useIndicadores`, filtros globales, `GraficoBase`, `TablaDatos`, estados), change 3 (tabla `vista_guardada` y su RLS).
- **Lo usan**: change 13 (guía de coordinación) y, a futuro, los demás tipos de vista guardable.
- **Carpetas que toca**: solo `app/src/vistas/explorador/` (con `fuentes/`, `pivot/`, `exportacion/`, `vistas-guardadas/`, `componentes/`, `pruebas/`) y `docs/explorador.md`. No edita el change 8 ni importa de las carpetas de los changes 9, 10 y 11. Agrega a `app/package.json` solo la biblioteca de XLSX y `@dnd-kit/core`.
- **Menú**: `orden` 40.
- **Base de datos**: solo usa la tabla `vista_guardada` de la sección 5.

## Fuera de alcance

- Dimensión «alumno» (nombre o identificador) y cualquier tabla que liste personas con medidas: la ficha de alumno y el padrón de comisión ya cubren el detalle individual. Tampoco el docente como dimensión de filas o columnas (solo como filtro), para no armar comparaciones entre personas.
- Campos calculados definidos por el usuario con fórmulas.
- Unir fuentes de datos distintas en una misma tabla.
- Tableros guardados con varios paneles, programación de reportes o envío periódico por correo.
- Exportación de otras vistas (Comisión, Alertas, etc.): el servicio de exportación queda en esta carpeta y puede reutilizarse más adelante.
- Importar planillas externas.
- Edición colaborativa simultánea de una misma vista.
