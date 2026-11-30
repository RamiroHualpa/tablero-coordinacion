# Tareas: tablero-panorama

## 1. Núcleo, acceso y layout

- [x] 1.1 Configurar Vite, TypeScript estricto, Mantine, alias de rutas y Vitest en `app/`; `base` leído de una variable de build. (sin alias de rutas: se usan imports relativos; `base` sale de `VITE_BASE`, por omisión relativa)
- [x] 1.2 Implementar `nucleo/registro.ts` con `DefinicionDeVista`, el descubrimiento por `import.meta.glob` y la validación de ids y rutas duplicados.
- [x] 1.3 Implementar el enrutado con `HashRouter`, la ruta 404 y la redirección al login conservando la ruta pedida.
- [x] 1.4 Implementar `useSesion()`: sesión de Supabase con PKCE, carga de `perfil` y `alcance`, y pantalla de acceso pendiente.
- [x] 1.5 Implementar login, «Olvidé mi contraseña», intercambio del `code` y pantalla «Nueva contraseña»; sin ruta de registro.
- [x] 1.6 Implementar el layout (barra lateral colapsable, cajón en móvil, encabezado, menú de usuario, ranura de insignia) y el tema claro/oscuro con tokens semánticos. (el cajón móvil es el `AppShell` de Mantine con corte en 768 px; las pruebas cubren barra colapsable, menú de usuario, insignia y tema, no el layout de píxeles)
- [x] 1.7 Implementar el cierre de sesión con purga de TanStack Query e IndexedDB del usuario.
- [x] 1.8 Pruebas: registro de vistas, redirección con enlace compartido, perfil ausente o inactivo, PKCE con cliente simulado, purga de cachés, ausencia de `signUp` en el código.

## 2. Capa de datos

- [x] 2.1 Definir la interfaz `ClienteDatos` y el tipado de filas por tabla (`datos/tipos.ts`).
- [x] 2.2 Implementar el adaptador supabase-js con `flowType: 'pkce'` y `detectSessionInUrl: false`, y la regla de lint que prohíbe importarlo fuera de `datos/`.
- [x] 2.3 Implementar el cliente demo en memoria con el subconjunto de operadores y el filtrado por alcance.
- [x] 2.4 Implementar las consultas con TanStack Query: `useCatalogo`, `useIndicadores`, `useAlertasAbiertas`, `useSnapshots`, `useBuscarAlumnos`, `usePerfilesDelAlcance` y la fábrica `clavesConsulta`.
- [x] 2.5 Implementar `useDetalleDictado` con paginación por clave de 1000 filas, progreso, reintento parcial y carga por comisión.
- [x] 2.6 Implementar la caché en IndexedDB (`idb`) con clave `(user_id, dictado_id, ultimo_corte)`, invalidación por `max(fecha_corte)` y degradación sin IndexedDB.
- [x] 2.7 Implementar el envoltorio `evaluarCondiciones` sobre `evaluarVarios` y `validarReglas` del change 6, y el selector de `estado_alumno.clasificacion` (lectura de la columna que guarda el change 7, sin recálculo en el cliente); verificar que el padrón muestra «sin clasificar» con valor nulo y «sin dato de acceso» con `acceso_materia = sin_dato`. (la prueba cubre el selector `clasificacionVisible`; el padrón de la vista Comisión, de la fase siguiente, lo usa)
- [x] 2.8 Pruebas: paridad entre cliente demo y PGlite con el esquema del change 3, paginación con falla a mitad, caché hit/miss/invalidada, IndexedDB bloqueado, búsqueda con menos de 3 caracteres.

## 3. Motor local

- [x] 3.1 Implementar `crearConjunto` con dimensiones indexadas y filtros por predicado.
- [x] 3.2 Implementar `agrupar` con una o más dimensiones, las medidas `conteo`, `suma`, `promedio`, `mediana`, `minimo`, `maximo` y `porcentaje` sobre el grupo padre, y medidas personalizadas `{ nombre, reducir }`.
- [x] 3.3 Manejar nulos y grupos vacíos, e informar las filas descartadas.
- [x] 3.4 Pruebas: casos unitarios por medida, vectores con resultados conocidos y prueba de rendimiento (15 000 filas, < 100 ms).

## 4. Filtros y selección cruzada

- [x] 4.1 Implementar la serialización de filtros y selecciones a parámetros del hash, con escapes y multi-valor.
- [x] 4.2 Implementar `useFiltros()` con opciones en cascada según el catálogo y el alcance, y descarte de valores inválidos con aviso.
- [x] 4.3 Implementar `useSeleccionCruzada(vistaId)` con `alternar`, suma con Ctrl/Mayús y `predicado(excluyendoDim)`.
- [x] 4.4 Implementar los componentes `FiltrosGlobales`, `FiltrosActivos` y el panel desplegable móvil.
- [x] 4.5 Pruebas: ida y vuelta de URL, cascada, cruce de dos dimensiones, descarte al cambiar de vista, cero resultados.

## 5. Componentes de UI compartidos

- [x] 5.1 Implementar `TarjetaKpi`, `EstadoVacio`, `EstadoError`, `Cargando` y `ModalConfirmar`.
- [x] 5.2 Implementar el tema de ECharts claro/oscuro y `GraficoBase` con clic → selección, atenuado de no seleccionados y «Ver como tabla».
- [x] 5.3 Implementar `MapaDeCalor` con valor visible en la celda, marca de nivel y teclado.
- [x] 5.4 Implementar `TablaDatos` virtualizada con filtros por columna, orden y exportación de la vista actual lista para el change 12.
- [x] 5.5 Implementar `ChipFrescura` y el enlace «Saltar al contenido» y la región `aria-live`.
- [x] 5.6 Pruebas: accesibilidad con `vitest-axe`, operación por teclado, tabla equivalente de cada gráfico. (con `axe-core` directo: `vitest-axe` 0.1 está sin mantenimiento)

## 6. Vistas

- [x] 6.1 Vista Panorama: KPI, mapa de calor con selector de medida, tendencia semanal, alertas abiertas y frescura.
- [x] 6.2 Vista Materia: comparativa de comisiones, curva de entregas, demora de corrección, avance y tabla de actividades.
- [x] 6.3 Vista Comisión: padrón, matriz alumno × actividad, condiciones calculadas y contacto del docente.
- [x] 6.4 Vista Alumno: búsqueda con mínimo de 3 caracteres, ficha por dictado y homónimos.
- [x] 6.5 Vista Cargas: historial paginado, errores de validación y matriz de cobertura comisión × semana.
- [x] 6.6 Pruebas: cada vista contra el cliente demo (KPI esperados del seed, celdas críticas, comisión sin datos, dictado sin reglas, alumno en dos dictados), ausencia de columnas de posición o puntaje. (70 pruebas en Panorama, Materia y Cargas y 38 en Comisión y Alumno, con valores derivados del seed.)

## 7. Modo demo

- [x] 7.1 Generar `app/public/demo/seed.json` reducido con la semilla fija del generador del change 2 y agregar la regla de la guardia de datos personales. (seed en `app/src/datos/demo/seed.json` y no en `public/`, para que el build real no lo copie; la regla de emails de la guardia ya lo cubre y la procedencia de los nombres la verifica `seed.test.ts`)
- [x] 7.2 Implementar la activación por `VITE_MODO=demo`, la pantalla de configuración incompleta, la franja de demostración y el selector «Ver como».
- [x] 7.3 Implementar el prefijo `demo-` en IndexedDB y almacenamiento, y los scripts `dev:demo` y `build:demo` con `base` configurable.
- [x] 7.4 Pruebas: el build demo no incluye supabase-js, el real no incluye el seed, `?demo=1` no tiene efecto, aislamiento de almacenamiento.

## 8. Cierre

- [x] 8.1 Documentar en `app/README.md` el contrato compartido (tabla del diseño) y los rangos de `orden` del menú. (Contrato con ejemplos, rangos de `orden` y una sección por vista.)
- [x] 8.2 Medir y registrar los tiempos del Panorama y del filtrado con el seed (metas: contenido útil < 2 s, filtrar < 200 ms). (Build demo servido en local, 2026-11-30: contenido útil del Panorama (KPI y mapa) en 0,48-0,66 s y primer gráfico en 0,50-0,71 s en tres cargas; filtrar con un clic en el mapa, de 45 a 251 ms en seis mediciones, mediana unos 135 ms. Medido con el panel del navegador oculto, que ralentiza los temporizadores: es una cota pesimista. Ver `docs/rendimiento-tablero.md`.)
- [x] 8.3 Revisión final: sin datos reales en el repo, sin `service_role`, sin rankings, todas las pruebas verdes. (Guardia de datos sin infracciones; `service_role` solo en comentarios y en la prueba que lo prohíbe; las únicas «posiciones» del código son coordenadas del mapa; lint, tipos, pruebas y builds en verde.)
