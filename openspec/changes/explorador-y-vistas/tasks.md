# Tareas: explorador-y-vistas

## 1. Fuentes y configuración

- [ ] 1.1 Definir `ConfigPivot`, su esquema de validación (`ajv`), la versión 1 y la serialización a URL comprimida con límite de 1800 caracteres.
- [ ] 1.2 Implementar las fuentes `resultados`, `alumnos` e `indicadores`: lista de campos con tipo y rol (dimensión o medida) y aplanado desde el detalle del dictado.
- [ ] 1.3 Implementar las dimensiones derivadas (semana y mes de vencimiento, aprobada, días de entrega) y la codificación en enteros por categoría.
- [ ] 1.4 Verificar con una prueba que ninguna fuente contiene identificadores ni nombres de alumno o docente.
- [ ] 1.5 Pruebas: aplanado contra el seed, derivados con fechas límite de semana y mes, esquema con versiones desconocidas.

## 2. Cálculo de la tabla

- [ ] 2.1 Implementar la agrupación por filas y columnas con el motor local y el reparto en grilla.
- [ ] 2.2 Implementar las medidas `conteo`, `conteo distinto`, `suma`, `promedio`, `mediana`, `mínimo`, `máximo` y `porcentaje` con base de fila, columna o general; totales y subtotales recalculados sobre las filas.
- [ ] 2.3 Implementar filtros por dimensión (valores y rangos), orden por etiqueta o valor, y expansión y colapso de niveles.
- [ ] 2.4 Implementar la advertencia de más de 150 000 filas y el recorte de decimales y formato de porcentaje.
- [ ] 2.5 Pruebas: tabla calculada a mano para casos chicos, promedio y mediana en totales, nulos, porcentaje por base, rendimiento con 100 000 filas (< 500 ms).

## 3. Interfaz del explorador

- [ ] 3.1 Crear `app/src/vistas/explorador/index.ts` con la `DefinicionDeVista` (orden 40), el selector de fuente y las zonas de campos con arrastre y menús «Mover a…».
- [ ] 3.2 Implementar el panel de filtros, los chips y la combinación con los filtros globales.
- [ ] 3.3 Implementar la tabla con encabezados fijos, color condicional y selección cruzada (clic y perforar con doble clic).
- [ ] 3.4 Implementar las plantillas de inicio.
- [ ] 3.5 Implementar la carga progresiva de dictados con progreso y la actualización de la tabla.
- [ ] 3.6 Pruebas: operación con teclado, límites de zonas, cambio de fuente conserva campos comunes, plantillas, accesibilidad con `vitest-axe`.

## 4. Gráfico asociado

- [ ] 4.1 Implementar `sugerirGrafico` y la construcción de series desde la matriz de la tabla para barras agrupadas, apiladas, líneas y mapa de calor.
- [ ] 4.2 Implementar el filtro cruzado en ambos sentidos, el límite de 12 series con selector y el aviso de series ocultas.
- [ ] 4.3 Implementar la descarga PNG con pie de filtros y fecha de corte.
- [ ] 4.4 Pruebas: sugerencia por estructura, más de 12 series, resaltado cruzado, PNG generado.

## 5. Vistas guardadas

- [ ] 5.1 Implementar las consultas y mutaciones de `vista_guardada` (listar propias y compartidas, crear, reemplazar, renombrar, duplicar, borrar).
- [ ] 5.2 Implementar el selector «Mis vistas / Compartidas conmigo», el diálogo de guardado con «Incluir filtros globales» y el interruptor de compartir.
- [ ] 5.3 Implementar la apertura por `?v=<id>`, la omisión de campos desconocidos con aviso, el rechazo de versión mayor y los periodos relativos (`@periodo_actual`).
- [ ] 5.4 Implementar «Copiar enlace» con `c=` y la alternativa «Guardar para compartir».
- [ ] 5.5 Pruebas: ciclo completo con el cliente demo, vista ajena de solo lectura y duplicación, enlace a vista fuera del alcance, definición antigua, periodo relativo, contra PGlite con la RLS del change 3.

## 6. Exportación

- [ ] 6.1 Implementar el CSV regional y estándar con BOM y neutralización de fórmulas.
- [ ] 6.2 Implementar el XLSX con las hojas «Tabla», «Filtros» y «Notas» detrás de `escribirXlsx(libro)`.
- [ ] 6.3 Implementar el cálculo del alcance en palabras, la advertencia de carga incompleta y el límite de 100 000 celdas.
- [ ] 6.4 Implementar el diálogo de exportación con indicador de progreso y sin peticiones de red.
- [ ] 6.5 Pruebas: CSV abre con columnas correctas, inyección de fórmulas, XLSX relee con números numéricos, perfil de tutor no filtra otras comisiones ni apellidos, tabla enorme rechazada.

## 7. Documentación y cierre

- [ ] 7.1 Escribir `docs/explorador.md` con ejemplos de preguntas resueltas con la tabla dinámica y cómo compartir una vista.
- [ ] 7.2 Verificar que no se escribió fuera de `app/src/vistas/explorador/` y `docs/explorador.md` (salvo dependencias) y que no existen dimensiones de personas.
- [ ] 7.3 Revisión final: sin datos reales, sin `service_role`, todas las pruebas verdes.
