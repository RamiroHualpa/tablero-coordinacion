# Diseño: tablero-panorama

## Contexto

Primera pieza del tablero (sección 9 de `docs/arquitectura.md`). Es de solo lectura sobre Supabase y deja la estructura sobre la que los changes 9-12 construyen en paralelo. Stack fijado: React + TypeScript + Vite, Mantine, Apache ECharts, TanStack Query, supabase-js, `HashRouter`.

## Estructura de carpetas

```
app/src/
├─ nucleo/        main, rutas (HashRouter + registro), layout, sesión/acceso, tema, errores   [change 8]
├─ datos/         ClienteDatos, cliente-supabase, cliente-demo, caché IndexedDB, consultas    [change 8]
├─ filtros/       useFiltros, useSeleccionCruzada, FiltrosGlobales                            [change 8]
├─ motor/         filtrado, agrupación, medidas (TS puro)                                     [change 8]
├─ ui/            componentes compartidos (ver tabla)                                         [change 8]
├─ reglas/        evaluador del lenguaje de reglas                                            [change 6, se usa]
└─ vistas/
   ├─ panorama/ materia/ comision/ alumno/ cargas/                                            [change 8]
   ├─ administracion/                                                                          [change 9]
   ├─ alertas/        (incluye la bitácora como subruta)                                      [change 10]
   ├─ planificacion/ simulador/                                                                [change 11]
   └─ explorador/                                                                              [change 12]
```

### Reparto para el trabajo en paralelo (changes 9-12)

Cada change posterior SHALL escribir solo dentro de su carpeta `app/src/vistas/<vista>/` (incluidas sus pruebas y sus consultas propias en `app/src/vistas/<vista>/datos/`). No edita `nucleo/`, `datos/`, `filtros/`, `motor/` ni `ui/`: si necesita algo de ahí, lo pide como cambio a este change o lo resuelve dentro de su carpeta. Las únicas ediciones permitidas fuera de la carpeta son aditivas y de merge trivial: `app/package.json` (dependencias nuevas) y su archivo de bloqueo.

## Contrato compartido (lo que reusan los changes 9-12)

| Pieza | Ruta | Contrato |
|---|---|---|
| `DefinicionDeVista` | `nucleo/registro.ts` | `{ id, ruta, titulo, icono, orden, roles?, componente: LazyExoticComponent, insignia?: ComponentType }`; cada vista la exporta por defecto desde `vistas/<v>/index.ts` |
| `useSesion()` | `nucleo/sesion` | `{ usuario, perfil: {rol, nombre}, alcances[], puede(accion), cerrarSesion }` |
| `ClienteDatos` / `useCliente()` | `datos/cliente.ts` | subconjunto PostgREST (`from().select/eq/in/gte/lte/ilike/order/range/limit/insert/update/upsert/delete`, `rpc`) |
| `useCatalogo()` | `datos/consultas` | carreras, campus, periodos, materias, dictados, comisiones dentro del alcance, con índices por id |
| `useIndicadores(filtros)` | `datos/consultas` | último `indicador_comision` por comisión y serie por fecha |
| `useDetalleDictado(dictadoId)` | `datos/consultas` | `{ estado, progreso, filas: { alumnos, inscripciones, actividades, resultados, estados } }` con caché |
| `useAlertasAbiertas(filtros)` | `datos/consultas` | alertas `abierta` y `en_revision` del alcance (solo lectura) |
| `useFiltros()` | `filtros/` | `{ valores, set(parcial), limpiar(), aplicarAFilas(filas) }`, sincronizado con la URL |
| `useSeleccionCruzada(vistaId)` | `filtros/` | `{ seleccion, alternar(dim, valor, {sumar}), limpiar(), predicado(excluyendoDim) }` |
| Motor local | `motor/` | `crearConjunto(filas).filtrar(predicados).agrupar({ por, medidas })` → filas `{ clave, valores }`; medidas `conteo, suma, promedio, mediana, minimo, maximo, porcentaje` |
| `usePerfilesDelAlcance()` | `datos/consultas` | `{ nombre(userId) }` con nombres de perfiles visibles (autores de bitácora, responsables, quien subió una carga); llama a la función `perfiles_del_alcance()` del change 3 (`user_id`, `nombre`, `rol`); un `user_id` que no figura en la respuesta se muestra como «otra persona» |
| `clavesConsulta` | `datos/consultas` | fábrica de claves de TanStack Query (`catalogo`, `indicadores`, `alertas`, `detalle(dictadoId)`…) para que las vistas de escritura invaliden lo que modifican |
| `evaluarCondiciones(dictado, alumnos)` | `datos/evaluarCondiciones.ts` | envoltorio sobre `evaluarVarios(reglas, catalogo, alumnos)` y `validarReglas` del change 6 (`app/src/reglas/`): arma el catálogo desde `actividad` y los resultados por `clave`, y devuelve `{cumple, faltan, texto}` por condición, nota final y estado final |
| `TarjetaKpi`, `GraficoBase`, `MapaDeCalor`, `TablaDatos`, `EstadoVacio`, `EstadoError`, `Cargando`, `ChipFrescura`, `FiltrosActivos`, `ModalConfirmar` | `ui/` | `GraficoBase` envuelve ECharts con tema, clic → selección cruzada y «Ver como tabla»; `TablaDatos` es virtualizada con filtros por columna y orden |
| Tokens de tema | `nucleo/tema` | colores semánticos (`aviso`, `critica`, `ok`, escalas de calor), tema ECharts claro y oscuro |

## Decisiones técnicas

1. **`ClienteDatos` como costura única.** En vez de abstraer por entidad, se abstrae el cliente con el subconjunto de PostgREST que el tablero usa. El cliente demo lo implementa sobre arreglos en memoria (`from` + filtros encadenables + `range`). Así los changes 9-12 escriben su acceso a datos una vez y funciona en real y en demo. Se cubre con pruebas de paridad: las mismas consultas contra el cliente demo y contra PGlite con el esquema del change 3.
2. **Vistas registradas por convención (`import.meta.glob`).** Evita que cuatro changes en paralelo editen el mismo archivo de rutas y menú. El orden del menú sale de `orden`; los changes reservan rangos: 10-19 lectura (change 8), 20-29 gestión (10), 30-39 planificación (11), 40-49 exploración (12), 90-99 administración (9).
3. **Filtros globales y selección cruzada, ambos en la URL.** Los filtros globales son parámetros (`carrera`, `campus`, `periodo`, `materia`, `comision`, `docente`, `tipo`, `desde`, `hasta`). Las selecciones por clic usan el prefijo `x.` y se descartan al cambiar de vista. Ambos se leen con un solo hook y se serializan con una librería de parámetros propia (sin dependencias) para controlar comas y escapes.
4. **Cada elemento filtra a los demás, no a sí mismo.** Al calcular los datos de un gráfico se aplica la selección de todas las dimensiones excepto la suya (comportamiento de Power BI). `predicado(excluyendoDim)` lo resuelve.
5. **PKCE por el `HashRouter`.** Los enlaces de recuperación de Supabase devuelven tokens en el fragmento (`#access_token=...`), que choca con el hash de la ruta. Con `flowType: 'pkce'` y `detectSessionInUrl: false` el retorno es `?code=...` antes del `#`, y el intercambio se hace a mano. La URL de redirección debe figurar en la lista de permitidas de Supabase (lo documenta el change 13).
6. **Dos niveles de datos.** Panorama lee agregados (decenas de filas). El detalle de un dictado se pide por páginas de 1000 (límite por defecto de PostgREST) con paginación por clave `id > último` para que no se degrade con el tamaño, y se guarda **como un blob por dictado** en IndexedDB (más rápido de leer que miles de registros), con clave `(user_id, dictado_id, ultimo_corte)`. La invalidación es una consulta barata de `max(fecha_corte)` del dictado.
7. **Caché solo del usuario, purgada al salir.** El detalle contiene nombres de alumnos: se guarda sin cifrado propio en el almacenamiento del navegador (riesgo aceptado: equipo personal de coordinación); los controles son la purga al cerrar sesión y la clave con `user_id`. No se usa `localStorage` para datos de alumnos.
8. **Motor local propio y pequeño.** Se prefiere una implementación en TypeScript con columnas por dimensión indexadas (enteros por categoría) a incorporar DuckDB-WASM o similares: con 15 mil filas por dictado alcanza y no agrega megabytes. El motor es la base de la tabla dinámica del change 12; por eso se diseña con medidas y dimensiones declarativas.
9. **Medidas en el panorama.** Deserción, activos y riesgo vienen de `indicador_comision` calculados por SQL (change 7); las medidas del detalle (entrega al día, porcentaje por actividad) se calculan localmente y no se persisten.
10. **Evaluador de reglas del change 6.** La vista Comisión y la Alumno llaman al evaluador con el `reglas jsonb` del dictado; nunca se reimplementa. Si las reglas son inválidas el tablero lo informa y sigue funcionando sin condiciones.
11. **Modo demo por build.** `VITE_MODO=demo` elige el cliente demo al arrancar con `import()` dinámico: el build demo no incluye supabase-js y el real no incluye el seed. Se descartó activarlo en tiempo de ejecución para que nadie confunda datos de ejemplo con reales. El demo se publica en `/demo/` con `base` propia y prefijo `demo-` en almacenamientos.
12. **Sin rankings.** Las tablas con personas se ordenan por apellido; el orden por columna existe pero ninguna tabla numera posiciones ni muestra puntajes. Las comparativas entre comisiones usan hechos (porcentajes) y ordenan por nombre por defecto. El docente aparece como dato de contacto en la ficha de comisión, no como columna de comparación.
13. **Gráficos accesibles.** `GraficoBase` genera siempre la tabla equivalente y expone los elementos con teclado (ECharts no lo trae de fábrica): la selección cruzada se opera desde esa tabla cuando se navega con teclado.
14. **Errores aislados por panel.** Cada panel tiene su `QueryErrorResetBoundary` y su estado; que falle un indicador no tumba el Panorama.
15. **Pruebas.** Vitest para motor, serialización de filtros, cliente demo y caché (con `fake-indexeddb`); Testing Library para las vistas contra el cliente demo; pruebas de rendimiento con el seed; pruebas de accesibilidad automáticas con `vitest-axe`. Ninguna requiere instalar servicios.

## Entidades que lee (sin modificar)

`carrera`, `campus`, `periodo`, `materia`, `dictado`, `comision`, `docente_comision`, `actividad`, `alumno`, `inscripcion`, `resultado`, `estado_alumno`, `snapshot`, `indicador_comision`, `alerta`, `perfil`, `alcance`.

## Riesgos

- **Dictados muy grandes**: más de 30 mil resultados pueden pesar en memoria móvil. Mitigación: cargar por comisión cuando el filtro ya la fija (`useDetalleDictado(dictadoId, { comisiones })`).
- **Límite de filas de PostgREST** (1000 por defecto, configurable): la paginación por clave lo respeta; si el proyecto lo cambia no se rompe.
- **Divergencia entre cliente demo y PostgREST**: se acota el subconjunto soportado y se prueba la paridad; operadores no soportados fallan fuerte en demo.
- **Plan gratis de Supabase pausado**: el primer pedido devuelve error de red; la interfaz explica que el proyecto puede estar reactivándose y ofrece reintentar.

## Supuestos

- Los nombres de tablas y columnas son los de la sección 5 de `docs/arquitectura.md`; los changes 3, 4 y 7 pueden agregar columnas, no renombrarlas.
- Se alinea con el diseño del change 3 tal como está escrito: `snapshot.estado` ∈ {`aplicado`, `rechazado`} con `errores jsonb` y `resumen jsonb`; `indicador_comision` única por (`comision_id`, `fecha`); `inscripcion.estado` ∈ {`activa`, `baja`}; `actividad` con `clasificada` e `incluida` (por defecto falso); `dictado.estado` ∈ {`activo`, `cerrado`}; `alerta.clave`, `responsable_id`, `notas`; `bitacora.autor_id` y `fecha` (tipo fecha).
- La clasificación de cada alumno (activo, en riesgo, inactivo, baja) la calcula y guarda el change 7 en `estado_alumno.clasificacion` (con `motivos`) para cada snapshot; el tablero solo la lee del último snapshot de cada inscripción y MUST NOT recalcularla en el cliente. Una fila con `clasificacion` nula se muestra «sin clasificar», o «sin dato de acceso» si `acceso_materia` es `sin_dato`. El modo demo trae la columna ya completa en sus datos de ejemplo.
- Nombres de otros usuarios (autores, responsables, quien subió una carga): la política de `perfil` del change 3 solo deja leer el propio perfil a quien no es administrador; los nombres se resuelven con `perfiles_del_alcance()`, función que el change 3 ya ofrece (`security definer`, devuelve `user_id`, `nombre` y `rol` del perfil propio y de los perfiles cuyo alcance se cruza con el del usuario). El cliente demo implementa la misma función sobre su seed.
- El evaluador del change 6 vive en `app/src/reglas/` y exporta `validarReglas(reglas, catalogo)`, `evaluar` y `evaluarVarios(reglas, catalogo, alumnos)`; por condición devuelve `{cumple, faltan, texto}` y además `nota_final` y el estado final. Si los nombres cambian, se ajusta solo `datos/evaluarCondiciones.ts`.
- El motor local acepta, además de las medidas incluidas, medidas personalizadas `{ nombre, reducir(filas) }` (las usa el change 12).
- El generador sintético del change 2 puede emitir un JSON con la forma de las tablas; si no, la tarea 7.1 lo adapta dentro de `app/scripts/`.
- Las vistas `docente_comision` y la lista de docentes se pueden leer con el rol del usuario; la ficha de comisión muestra el nombre del docente como dato de contacto.
- El umbral de frescura de 7 días es el de la sección 6; se lee de `umbrales.frescura_dias` si existe.
- Zona horaria de visualización: `America/Argentina/Mendoza`.
- Perfiles de ejemplo del demo: uno por cada tipo de alcance relevante, definidos en el seed.
- Motor local (tarea 3): la clave de cada grupo es un objeto `{ dimensión: categoría }` y el resultado de `agrupar` es `{ filas, descartadas, filasEntrada }` (descartadas por medida); `porcentaje` va de 0 a 100 y su padre es el grupo sin la última dimensión de `por` (el total si hay una sola); una medida sin valores válidos da `null` (`conteo` da 0); `filtrar` acepta funciones o `{ dimension, en }`; una medida puede llevar `donde` y `campo`, y el conjunto acepta dimensiones derivadas.

### Supuestos de la fase A (núcleo, datos, filtros, UI y demo)

- **Umbral de frescura**: las migraciones del change 7 lo llaman `frescura_aviso_dias` (y `frescura_critica_dias`), no `frescura_dias`; el tablero lee `dictado.umbrales.frescura_aviso_dias` y usa 7 por defecto. Mandan las migraciones.
- **Seed del demo** en `app/src/datos/demo/seed.json` (no en `app/public/demo/`): se importa como chunk (`?raw`) solo en la rama demo, así el build real no lo copia ni lo referencia y el demo lo versiona con hash. Lo genera `npm run seed:generar` ingestando 10 cortes semanales del generador sintético (configuración propia de 1 campus, 3 materias y 4 comisiones por materia; el paquete del generador no se modificó) en PGlite con las migraciones reales, de modo que `clasificacion`, `indicador_*` y `alerta` salen del cálculo del change 7. `estado_alumno` conserva solo el último corte de cada comisión (las series salen de `indicador_comision`). El reloj del demo queda fijo en `meta.referencia`.
- **Guardia de datos**: la regla de emails existente ya cubre el seed (solo `@example.edu`); en vez de una regla nueva en Python, `seed.test.ts` verifica que los nombres provienen de las listas del generador.
- **`ClienteDatos`** suma a los operadores del diseño `neq`, `gt`, `lt`, `is`, `maybeSingle` y las opciones `count: 'exact'` y `head` de `select`, necesarios para la paginación por clave y los conteos exactos. No hay relaciones incrustadas en `select` (el demo falla fuerte si se piden): el detalle de un dictado junta tablas con lotes de 100 ids para no pasar el largo máximo de la URL.
- **Paridad demo y RLS**: la prueba contra PGlite mostró que cada usuario lee su propio `perfil` y sus `alcance` aunque el perfil esté inactivo; el cliente demo lo replica. Las escrituras del demo exigen la capacidad del rol (`rol_capacidad`) y las tablas de hechos no se pueden escribir.
- **Registro de vistas**: el glob es `/src/vistas/*/index.{ts,tsx}` (una vista con ícono en JSX usa `index.tsx`); `DefinicionDeVista.icono` es un `ReactNode`, y se agrega el campo opcional `menu` para ocultar una entrada. Las rutas con parámetros opcionales (`/:id?`) salen en el menú sin ellos; las de parámetros obligatorios no salen. La vista de inicio es la de ruta `/`, o la de `id: 'panorama'`, o la primera del menú.
- **Filtros en la URL**: `carrera` = código, `campus` = alias, `periodo` = código, `materia` = código, `comision` = id, `docente` = `moodle_user_id` (nunca nombres), `tipo` = tipo de actividad, `desde`/`hasta` = `AAAA-MM-DD`. Los valores se escapan con `encodeURIComponent` y las listas se unen con coma sin un segundo escape. `set()` parte de los valores válidos (descarta lo inválido que traía la URL); `limpiar()` no toca las selecciones `x.*`.
- **Selección cruzada**: `GraficoBase` y `MapaDeCalor` reciben `seleccion` y `alAlternar(dimension, valor, { sumar })` por props (la firma de `alternar` del hook, que se pasa directo) y no importan `filtros/`. El `vistaId` del hook solo identifica a la vista: la selección vive en la URL y se descarta porque los enlaces del menú y `useEnlaceConFiltros` no llevan `x.*`.
- **Sesión**: `useSesion()` solo vale dentro del layout (perfil activo); `useEstadoSesion()` expone el estado completo. El perfil se relee cada 5 minutos para detectar una desactivación.
- **Vistas de gestión en el demo**: las funciones de la base que llaman las vistas de los changes 9 a 12 (`gestionar_alerta`, etc.) se registran con `registrarRpcDemo` (`datos/rpc-demo.ts`, sin importar el seed); una función no registrada devuelve el error `PGRST202`.
- **Almacenamiento**: el nombre de la base de IndexedDB y la clave del esquema de color en `localStorage` llevan `demo-` en el build demo.
- **Modo demo en el build**: `vite.config.ts` fija `import.meta.env.VITE_MODO` como constante al compilar (`--mode demo` o `VITE_MODO=demo`) para que el compilador descarte la rama contraria; en las pruebas no se fija para poder simularlo con `vi.stubEnv`. El build real necesita `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` al compilar (si no, el compilador descarta el cliente de Supabase y la aplicación muestra «Configuración incompleta»). La franja y el selector «Ver como» están en el layout de ambos builds pero solo se muestran con un cliente de modo `demo`.
- **Sin alias de rutas** (tarea 1.1): se usan imports relativos; **sin `vitest-axe`**: la accesibilidad automática usa `axe-core` directo (`pruebas/axe.ts`).
- **Reglas de la aplicación**: `eslint.config.js` prohíbe `@supabase/*` fuera de `app/src/datos/`; `arquitectura.test.ts` además prohíbe `signUp`, `service_role` en el código y datos de alumnos en `localStorage` o consola.
