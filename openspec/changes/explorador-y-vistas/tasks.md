# Tareas: explorador-y-vistas

## 1. Fuentes y configuración

- [x] 1.1 Definir `ConfigPivot`, su esquema de validación (`ajv`), la versión 1 y la serialización a URL comprimida con límite de 1800 caracteres.
- [x] 1.2 Implementar las fuentes `resultados`, `alumnos` e `indicadores`: lista de campos con tipo y rol (dimensión o medida) y aplanado desde el detalle del dictado.
- [x] 1.3 Implementar las dimensiones derivadas (semana y mes de vencimiento, aprobada, días de entrega) y la codificación en enteros por categoría.
- [x] 1.4 Verificar con una prueba que ninguna fuente contiene identificadores ni nombres de alumno o docente.
- [x] 1.5 Pruebas: aplanado contra el seed, derivados con fechas límite de semana y mes, esquema con versiones desconocidas.

## 2. Cálculo de la tabla

- [x] 2.1 Implementar la agrupación por filas y columnas con el motor local y el reparto en grilla.
- [x] 2.2 Implementar las medidas `conteo`, `conteo distinto`, `suma`, `promedio`, `mediana`, `mínimo`, `máximo` y `porcentaje` con base de fila, columna o general; totales y subtotales recalculados sobre las filas.
- [x] 2.3 Implementar filtros por dimensión (valores y rangos), orden por etiqueta o valor, y expansión y colapso de niveles.
- [x] 2.4 Implementar la advertencia de más de 150 000 filas y el recorte de decimales y formato de porcentaje.
- [x] 2.5 Pruebas: tabla calculada a mano para casos chicos, promedio y mediana en totales, nulos, porcentaje por base, rendimiento con 100 000 filas (< 500 ms).

## 3. Interfaz del explorador

- [x] 3.1 Crear `app/src/vistas/explorador/index.ts` con la `DefinicionDeVista` (orden 40), el selector de fuente y las zonas de campos con arrastre y menús «Mover a…».
- [x] 3.2 Implementar el panel de filtros, los chips y la combinación con los filtros globales.
- [x] 3.3 Implementar la tabla con encabezados fijos, color condicional y selección cruzada (clic y perforar con doble clic).
- [x] 3.4 Implementar las plantillas de inicio.
- [x] 3.5 Implementar la carga progresiva de dictados con progreso y la actualización de la tabla.
- [x] 3.6 Pruebas: operación con teclado, límites de zonas, cambio de fuente conserva campos comunes, plantillas, accesibilidad con `vitest-axe`.

## 4. Gráfico asociado

- [x] 4.1 Implementar `sugerirGrafico` y la construcción de series desde la matriz de la tabla para barras agrupadas, apiladas, líneas y mapa de calor.
- [x] 4.2 Implementar el filtro cruzado en ambos sentidos, el límite de 12 series con selector y el aviso de series ocultas.
- [x] 4.3 Implementar la descarga PNG con pie de filtros y fecha de corte.
- [x] 4.4 Pruebas: sugerencia por estructura, más de 12 series, resaltado cruzado, PNG generado.

## 5. Vistas guardadas

- [x] 5.1 Implementar las consultas y mutaciones de `vista_guardada` (listar propias y compartidas, crear, reemplazar, renombrar, duplicar, borrar).
- [x] 5.2 Implementar el selector «Mis vistas / Compartidas conmigo», el diálogo de guardado con «Incluir filtros globales» y el interruptor de compartir.
- [x] 5.3 Implementar la apertura por `?v=<id>`, la omisión de campos desconocidos con aviso, el rechazo de versión mayor y los periodos relativos (`@periodo_actual`).
- [x] 5.4 Implementar «Copiar enlace» con `c=` y la alternativa «Guardar para compartir».
- [x] 5.5 Pruebas: ciclo completo con el cliente demo, vista ajena de solo lectura y duplicación, enlace a vista fuera del alcance, definición antigua, periodo relativo, contra PGlite con la RLS del change 3.

## 6. Exportación

- [x] 6.1 Implementar el CSV regional y estándar con BOM y neutralización de fórmulas.
- [x] 6.2 Implementar el XLSX con las hojas «Tabla», «Filtros» y «Notas» detrás de `escribirXlsx(libro)`.
- [x] 6.3 Implementar el cálculo del alcance en palabras, la advertencia de carga incompleta y el límite de 100 000 celdas.
- [x] 6.4 Implementar el diálogo de exportación con indicador de progreso y sin peticiones de red.
- [x] 6.5 Pruebas: CSV abre con columnas correctas, inyección de fórmulas, XLSX relee con números numéricos, perfil de tutor no filtra otras comisiones ni apellidos, tabla enorme rechazada.

## 7. Documentación y cierre

- [x] 7.1 Escribir `docs/explorador.md` con ejemplos de preguntas resueltas con la tabla dinámica y cómo compartir una vista.
- [x] 7.2 Verificar que no se escribió fuera de `app/src/vistas/explorador/` y `docs/explorador.md` (salvo dependencias) y que no existen dimensiones de personas.
- [x] 7.3 Revisión final: sin datos reales, sin `service_role`, todas las pruebas verdes.
