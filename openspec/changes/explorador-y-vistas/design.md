# Diseño: explorador-y-vistas

## Contexto

Vista 9.7 de `docs/arquitectura.md`: tabla dinámica libre, vistas guardadas propias o compartidas y exportación CSV/XLSX. Es el componente más «Power BI» del tablero y se apoya en el motor local del change 8 (agrupación y medidas en el navegador sobre datos ya cargados).

## Carpetas y componentes compartidos

Escribe **solo** en `app/src/vistas/explorador/`:

```
explorador/
├─ index.ts           DefinicionDeVista { id:'explorador', ruta:'/explorador', orden:40 }
├─ fuentes/           definición de las 3 fuentes (campos, tipos, derivados), aplanado de filas
├─ pivot/             configuración, cálculo de tabla (filas, columnas, medidas, totales), filtros
├─ componentes/       ZonasDeCampos, TablaDinamica, GraficoDerivado, PanelFiltros, SelectorDeVistas
├─ vistas-guardadas/  consultas y mutaciones de vista_guardada, esquema y migración de definiciones
├─ exportacion/       csv.ts, xlsx.ts, png.ts, hoja de filtros y notas
└─ pruebas/
```

Reusa del change 8: `DefinicionDeVista`, `useSesion`, `useCliente`, `useCatalogo`, `useFiltros`, `useSeleccionCruzada`, `useDetalleDictado`, `useIndicadores`, el motor local (`crearConjunto`, `agrupar`, medidas), `GraficoBase`, `MapaDeCalor`, `ChipFrescura`, `FiltrosActivos`, `EstadoVacio`, `EstadoError`, `Cargando`, `ModalConfirmar`. **No importa de las carpetas de los changes 9, 10 y 11.** Fuera de la carpeta solo `docs/explorador.md` y dependencias en `app/package.json`.

## Decisiones técnicas

1. **Tabla dinámica propia, no una librería.** Las bibliotecas de pivot de React son pesadas o poco accesibles. Con el motor local (`agrupar` por varias dimensiones, medidas declarativas) la tabla se arma en `pivot/` con ~600 líneas: agrupar por (filas ∪ columnas), repartir en una grilla y agregar totales con la misma función de medida (no sumando promedios: los totales se recalculan sobre las filas, lo que da promedios y medianas correctos).
2. **Fuentes aplanadas una sola vez.** `fuentes/` convierte el detalle de cada dictado a filas planas con dimensiones precomputadas como enteros de categoría (carrera, periodo, comisión, tipo, semana de vencimiento, etc.). Las filas de `resultados` no llevan identificador de alumno: la medida «alumnos distintos» se calcula con un índice numérico interno de inscripción que nunca sale del módulo ni se exporta.
3. **Dimensiones sin personas.** No hay dimensión `alumno` ni `docente` (este último solo como filtro global). La comparación entre comisiones usa hechos. Las tablas ordenan por etiqueta por defecto; ordenar por valor es una elección explícita y no hay columna de posición.
4. **Medidas personalizadas en el motor.** `conteo_distintos` y `porcentaje` con base de fila/columna/general se resuelven con reductores propios pasados al `agrupar` del change 8 (que admite medidas con función `reducir`); no se modifica el motor.
5. **Estado de la configuración en un solo objeto serializable** `ConfigPivot { version, fuente, filas[], columnas[], medidas[], filtros[], orden, totales, color, grafico, opciones }`. Es la misma estructura que se guarda en `vista_guardada.definicion`, se codifica en la URL (`c=`, JSON comprimido en base64url, límite 1800 caracteres) y se valida con un esquema (`ajv`) para rechazar versiones desconocidas.
6. **Selección cruzada compartida.** La tabla y el gráfico escriben y leen `useSeleccionCruzada('explorador')`; resaltado y atenuado, sin recomputar la tabla (la selección cruzada afecta al gráfico y al resaltado; el filtro de verdad lo fija el panel de filtros).
7. **Gráfico derivado.** `GraficoBase` recibe series construidas desde la matriz de la tabla; el tipo sugerido sale de una función pura `sugerirGrafico(config, camposDeFuente)`. Más de 12 series se paginan y se avisa.
8. **Arrastre accesible.** `@dnd-kit/core` para el arrastre con puntero y teclado, más menús «Mover a…» en cada campo como alternativa que no depende de gestos.
9. **Vistas guardadas con RLS del change 3.** `vista_guardada(usuario_id, nombre, definicion jsonb, compartida)`: cada usuario ve las propias y las compartidas (con perfil activo); solo el propietario escribe, ni siquiera `admin`. La definición lleva `version` y se migra al abrir. Los periodos pueden ser relativos (`@periodo_actual`) resueltos con el catálogo. El nombre es único por usuario (chequeo en cliente).
10. **Vistas compartidas se evalúan con el alcance de quien las abre.** La definición no contiene datos; el aviso de alcance reducido es un hecho que la interfaz informa.
11. **Exportación local.** Sin enviar datos a ningún servidor. CSV: UTF-8 con BOM, regional por defecto (`;` y coma decimal) y alternativa estándar; neutralización de fórmulas con prefijo `'`. XLSX con `write-excel-file` (pequeña, sin dependencias, licencia MIT) en lugar del paquete `xlsx` de npm (sin mantenimiento y con vulnerabilidades conocidas); hojas «Tabla», «Filtros» y «Notas». PNG con `getDataURL` de ECharts. El nombre de archivo se sanea.
12. **Notas de exportación con el alcance.** Antes de exportar se calcula el alcance en palabras (X de Y comisiones del dictado) comparando las comisiones visibles con el catálogo visible; es información orientativa y no revela comisiones fuera del alcance (solo cantidades dentro de lo visible).
13. **Rendimiento.** Meta: 100 000 filas en menos de 500 ms. Precomputación de columnas categóricas y agrupación por clave compuesta numérica; cálculo en un Web Worker si la medición lo exige (el módulo `pivot/` es puro y portable).
14. **Pruebas.** Vitest: cálculo de la tabla contra resultados calculados a mano, totales con promedio y mediana, nulos, porcentaje por base, migración de definiciones, serialización URL, CSV con inyección de fórmula, XLSX abre y se relee con la misma biblioteca, ausencia de campos identificatorios, no filtración con el perfil de tutor del seed. Testing Library para las zonas de campos y el teclado.

## Entidades

Lee: detalle de dictados (`inscripcion`, `resultado`, `actividad`, `estado_alumno`), `indicador_comision`, catálogo. Escribe: `vista_guardada`.

## Riesgos

- **Memoria con muchos dictados**: el límite de 150 000 filas y la carga progresiva lo acotan; en teléfonos se sugiere restringir filtros.
- **Definiciones antiguas**: versionado y omisión con aviso.
- **Mal uso para comparar personas**: no hay dimensiones de persona; el riesgo residual es comparar comisiones con un solo tutor, que la arquitectura permite como hecho de comisión.
- **XLSX**: la biblioteca elegida debe revisarse antes de implementar (licencia y mantenimiento); es reemplazable porque la exportación está detrás de una función `escribirXlsx(libro)`.

## Supuestos

- Se alinea con el change 3 tal como está escrito: `vista_guardada(usuario_id, nombre, definicion jsonb, compartida)` con lectura para el dueño o, si `compartida`, para cualquier perfil activo, y escritura solo del dueño. El nombre único por usuario no está garantizado por la base: se valida en el cliente.
- El estado del alumno (`activo`, `en_riesgo`, `inactivo`, `baja`) está disponible como atributo por inscripción (columna `clasificacion` que podría agregar el change 7, o `clasificarAlumno` del change 8 con las reglas de la sección 6; `baja` sale de `inscripcion.estado`); se usa como dimensión.
- La medida «días de entrega» es `entregada_en − vence` en días, negativa si entregó antes.
- La semana de vencimiento sigue ISO 8601 y la zona horaria es `America/Argentina/Mendoza`.
- El motor local del change 8 acepta reductores personalizados además de las medidas incluidas.
- El resumen de «Filtros» del XLSX incluye la fecha del último corte de cada dictado incluido.
