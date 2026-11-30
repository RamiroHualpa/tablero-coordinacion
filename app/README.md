# Tablero de coordinación (app)

React + TypeScript + Vite + Mantine + Apache ECharts + TanStack Query. Es de **solo lectura** sobre Supabase (el tablero no escribe hechos) y deja la estructura sobre la que se apoyan las demás vistas (changes 9 a 12). Este documento es el **contrato compartido**: lo que cualquier vista puede importar y cómo se usa.

## Comandos

Desde la raíz del repositorio (`npm -w app run <script>`) o dentro de `app/`:

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo contra Supabase (necesita `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`, ver `.env.example`) |
| `npm run dev:demo` | Servidor de desarrollo en modo demostración (seed sintético, sin Supabase, sin login) |
| `npm run build` / `npm run build:demo` | Compilación real (`dist/`) y de demostración (`dist-demo/`, publicable bajo `/demo/`) |
| `npm test`, `npm run lint`, `npm run typecheck` | Vitest, ESLint (estricto) y TypeScript |
| `npm run seed:generar` | Regenera `src/datos/demo/seed.json` (ver «Modo demo») |

`VITE_BASE` fija la ruta base de la compilación (por omisión `./`, relativa: sirve en cualquier subruta). `VITE_MODO=demo` (o `--mode demo`) se decide **al compilar**: no existe forma de activarlo en tiempo de ejecución (`?demo=1` no hace nada).

## Estructura

```
app/src/
├─ nucleo/      arranque, registro de vistas, enrutado (HashRouter), sesión y acceso, layout, tema, páginas de sistema
├─ datos/       ClienteDatos (supabase / demo), consultas con TanStack Query, detalle de dictado, caché IndexedDB, evaluarCondiciones
├─ filtros/     filtros globales y selección cruzada (URL), FiltrosGlobales
├─ motor/       filtrado, agrupación y medidas locales (ver motor/README.md)
├─ ui/          componentes compartidos (tarjetas, gráficos, mapa de calor, tabla, estados, accesibilidad)
├─ reglas/      evaluador de reglas académicas (change 6; no se modifica)
├─ pruebas/     ayudas de prueba (no se importan desde la aplicación)
└─ vistas/<vista>/index.ts   cada vista, descubierta sola por el registro
```

Reglas de trabajo en paralelo: cada change escribe solo dentro de su carpeta `vistas/<vista>/` (con sus pruebas y sus consultas propias en `vistas/<vista>/datos/`). No edita `nucleo/`, `datos/`, `filtros/`, `motor/` ni `ui/`; si necesita algo de ahí, lo pide como cambio al change 8. Solo son válidas las ediciones aditivas de `package.json` y su archivo de bloqueo. **Nadie importa `@supabase/supabase-js` fuera de `datos/`** (lo prohíbe una regla de lint y una prueba de arquitectura), no existe `signUp` y la clave `service_role` nunca entra en la aplicación.

## Agregar una vista

Crear `app/src/vistas/<vista>/index.ts` (o `index.tsx`, si el ícono se escribe en JSX) que exporte por defecto una `DefinicionDeVista`. No se edita ningún archivo de `nucleo/`: la ruta y la entrada del menú aparecen solas.

```ts
// app/src/vistas/explorador/index.tsx
import { lazy } from 'react';

import { Icono } from '../../ui';
import type { DefinicionDeVista } from '../../nucleo/registro';

const definicion: DefinicionDeVista = {
  id: 'explorador',                 // único; nombra la selección cruzada de la vista
  ruta: '/explorador',              // única; con parámetros: '/materia/:dictadoId?' (opcional) o '/alumno/:alumnoId'
  titulo: 'Explorador',
  icono: <Icono nombre="explorador" />,   // cualquier ReactNode (en un .tsx)
  orden: 40,                        // posición en el menú (rangos abajo)
  roles: ['admin', 'coordinacion_carrera'],  // opcional: solo estos roles ven la entrada y la ruta
  componente: lazy(() => import('./Explorador')),  // carga diferida: el código no se descarga hasta visitarla
  insignia: undefined,              // opcional: ComponentType que se dibuja junto a la entrada (y en el encabezado con la barra colapsada)
};
export default definicion;
```

- **Rangos de `orden`**: 10-19 lectura (change 8), 20-29 gestión (10), 30-39 planificación (11), 40-49 exploración (12), 90-99 administración (9).
- Una ruta con parámetros **opcionales** aparece en el menú sin ellos; con parámetros **obligatorios** no aparece (se llega por enlace). `menu: false` la oculta siempre.
- La vista de inicio es la de ruta `/`, o la de `id: 'panorama'`, o la primera del menú. Con `roles` y un rol sin acceso, la ruta directa muestra «No tenés acceso a esta vista».
- Dos vistas con el mismo `id` o la misma `ruta` hacen fallar el arranque (y la prueba de registro) con un mensaje que nombra las dos carpetas.
- Íconos disponibles: `Icono` con `nombre` ∈ `panorama | materia | comision | alumno | cargas | alertas | planificacion | simulador | explorador | administracion`.
- La vista se monta dentro del layout (barra lateral, encabezado con filtros globales, chips de filtros y selección, `<main id="contenido-principal">`) y de un `PanelSeguro`. Envolvé cada panel de la vista en `PanelSeguro` para aislar los errores (ver más abajo).

## Sesión: `useSesion()`

`nucleo/sesion/contexto`. Solo dentro de una vista (el layout no las monta sin perfil activo):

```ts
const { usuario, perfil, alcances, puede, cerrarSesion } = useSesion();
// usuario: { id, email | null }   perfil: { rol, nombre }   alcances: Alcance[] ({ tipo: 'carrera'|'dictado'|'comision', ref_id })
// puede('catalogo_escribir') → boolean (capacidades de rol_capacidad: ingestar | catalogo_escribir | gestion_escribir | usuarios_administrar)
```

`puede` y `roles` ocultan opciones por comodidad: **la seguridad la da RLS** (una consulta fuera del alcance devuelve cero filas, no un error).

## Datos: `ClienteDatos` y consultas

```ts
import { useCliente } from '../../datos/cliente';
const cliente = useCliente();
const { data, error } = await cliente.from('alerta').select('*').in('estado', ['abierta']).order('abierta_en', { ascending: false }).limit(50);
```

`ClienteDatos` es el subconjunto de PostgREST que usa el tablero: `from(tabla)` con `select(columnas?, { count: 'exact', head })`, `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `ilike`, `is`, `order`, `range`, `limit`, `insert`, `update`, `upsert`, `delete`, `maybeSingle()`, y `rpc(nombre, args)`. Nunca lanza por errores de la base: devuelve `{ data, error, count }` con `error: { message, code, esRed }`. Hay dos implementaciones (supabase-js y demo en memoria) y una prueba de paridad contra PGlite con las migraciones reales; el demo falla fuerte con lo que no soporta (relaciones incrustadas en `select`, columnas inexistentes). `desenvolver(respuesta)` lanza `ErrorConsulta` si hay error (para `queryFn`). Tipos de fila de cada tabla: `datos/tipos` (`TablasDatos`).

- **Paginación**: `paginarPorId(base)` / `leerTodo(base)` (`datos/paginar`) pagina por clave (`id` mayor que el último) de a 1000 filas con reintentos; `base` arma la consulta con `select` y filtros, sin `order` ni `limit`.
- **Escrituras de las vistas de gestión**: `cliente.from('bitacora').insert(...)`; después invalidar con `queryClient.invalidateQueries({ queryKey: clavesConsulta.alertas() })`. En el demo las escrituras viven en memoria durante la sesión y se pierden al recargar. Si la vista llama a una función de la base (`cliente.rpc('gestionar_alerta', ...)`), registrar su equivalente en memoria con `registrarRpcDemo(nombre, (args, { usuarioId, tabla }) => resultado)` (`datos/rpc-demo`) para que funcione en el demo, dentro de `if (import.meta.env.VITE_MODO !== '') { … }`: el build real fija `VITE_MODO` en `''` y descarta el registro (y sus datos ficticios) al compilar; `nucleo/builds.test.ts` lo verifica.
- **Reloj**: `useAhora()` (`datos/entorno`) devuelve «hoy»: la fecha real, o en el demo la referencia fija del seed (así las frescuras no caducan). Usarlo en lugar de `new Date()` para calcular antigüedades.

### Hooks de consulta (`datos/consultas`)

Todos devuelven un `UseQueryResult` de TanStack Query (`data`, `isPending`, `isError`, `error`, `refetch`) salvo donde se indica.

| Hook | Devuelve |
|---|---|
| `useCatalogo()` | `Catalogo`: `carreras`, `campus`, `periodos`, `materias`, `dictados`, `comisiones`, `docentes`, índices `*PorId`, `comisionesCompletas: ComisionCompleta[]` (`{ comision, dictado, materia, carrera, periodo, campus, docentes }`), `completaPorComisionId` y `comisionesDeDictado`. Dentro del alcance del usuario |
| `useIndicadores(filtros)` | `{ ultimos: IndicadorComision[], serie: IndicadorComision[] }`: el último por comisión (hasta `hasta`) y la serie por fecha de las comisiones filtradas. Se lee una vez y se filtra localmente (cambiar un filtro no hace pedidos) |
| `useAlertasAbiertas(filtros)` | `Alerta[]` `abierta` y `en_revision` del alcance y los filtros, críticas primero (solo lectura) |
| `useSnapshots(filtros, { pagina, porPagina = 50, estado, desde, hasta, comisionId })` | `{ filas: Snapshot[], total }`, por fecha de carga descendente, con conteo exacto |
| `useCortesAplicados()` | `{ id, comision_id, fecha_corte }[]` de los snapshots aplicados (base de la matriz de cobertura) |
| `useBuscarAlumnos(texto)` | `{ alumno, inscripciones }[]`; con menos de 3 caracteres no consulta (`fetchStatus: 'idle'`); busca en el servidor con el alcance del usuario y trata `%` y `_` como texto |
| `usePerfilesDelAlcance()` | `{ nombre(userId), perfiles, cargando, error }`; `nombre()` devuelve «otra persona» si el `user_id` no figura |
| `useFrescura(filtros)` | `{ listo, ultimoCorte, desactualizadas: { comisionId, nombre, ultimoCorte }[], umbralDias }` (umbral `frescura_aviso_dias` del dictado, 7 por defecto) |
| `useDetalleDictado(dictadoId \| null, { comisiones? })` | ver abajo |
| `clavesConsulta` | `todo()`, `catalogo()`, `indicadores()`, `alertas()`, `snapshots(params?)`, `cortes()`, `detalle(dictadoId)`, `alumnos(texto?)`, `perfiles()` |

`filtros` es el objeto de `useFiltros()` (cumple estructuralmente lo que piden): `useIndicadores(useFiltros())`.

```tsx
const filtros = useFiltros();
const indicadores = useIndicadores(filtros);
if (indicadores.isPending) return <Cargando />;
if (indicadores.isError) return <EstadoError error={indicadores.error} alReintentar={() => void indicadores.refetch()} />;
const { ultimos, serie } = indicadores.data;
```

### `useDetalleDictado(dictadoId, { comisiones? })`

Carga bajo demanda y por páginas de 1000 el detalle de un dictado. Devuelve `{ estado, progreso, filas, error, desdeCache, ultimoCorte, reintentar }`:

- `estado`: `inactivo` (sin `dictadoId`), `cargando` (las filas ya recibidas se pueden dibujar: el resumen no espera al final), `completo`, `incompleto` (una página falló tras los reintentos: lo recibido se conserva y `reintentar()` pide **solo lo que falta**) o `error`.
- `progreso`: `{ recibidas, total, fraccion }` de las filas de `resultado` (conteo exacto previo).
- `filas`: `{ alumnos, inscripciones, actividades, resultados, estados }`; `estados` trae el `estado_alumno` del último corte de cada inscripción (con `clasificacion` y `motivos` guardados por el cálculo del change 7).
- Con el mismo `ultimoCorte` el detalle sale de la caché de IndexedDB (clave `(user_id, dictado_id, ultimo_corte)`) sin pedir `resultado`; sin IndexedDB funciona solo con memoria. Con `{ comisiones: [id] }` carga solo esas comisiones. Los nombres de alumnos no se guardan en `localStorage` ni en la URL; la caché se purga al cerrar sesión.
- Una vista que modifica el dictado llama a `useDatos().invalidarDetalle(dictadoId)` para recargarlo.

### Clasificación y condiciones

```ts
import { clasificacionVisible, ultimoEstadoPorInscripcion } from '../../datos/clasificacion';
const { etiqueta, texto } = clasificacionVisible(estado); // 'activo' | 'en_riesgo' | 'inactivo' | 'baja' | 'sin_clasificar' | 'sin_dato_de_acceso'
```

La clasificación **no se recalcula en el cliente**: se lee de `estado_alumno.clasificacion` del último corte. Valor nulo: «Sin clasificar», o «Sin dato de acceso» si `acceso_materia` es `sin_dato`.

```ts
import { evaluarCondiciones } from '../../datos/evaluarCondiciones';
const r = evaluarCondiciones(dictado, actividades, inscripciones.map((i) => ({ id: i.id, resultados: resultadosDe(i.id) })));
// r.estado: 'ok' | 'sin_reglas' | 'invalidas'; r.hallazgos (validarReglas); r.condiciones: { id, nombre }[]
// r.porAlumno.get(inscripcionId) → { condiciones: { [id]: { cumple, faltan, texto } }, notaFinal, estadoFinal }
```

Es un envoltorio sobre `evaluarVarios` y `validarReglas` del change 6 (`app/src/reglas/`, que no se reimplementa). Con reglas vacías o inválidas el tablero lo informa y sigue sin condiciones.

## Filtros y selección cruzada (`filtros/`)

`useFiltros()` — filtros globales en la URL (`#/ruta?carrera=TUP&periodo=2026-2C&materia=PROG1,PROG2`):

```ts
const { valores, set, limpiar, aplicarAFilas, opciones, descartados, comisionIds, dictadoIds, carreraIds, hayFiltros, desde, hasta, tipos, listo } = useFiltros();
```

- `valores`: `{ carrera, campus, periodo, materia, comision, docente, tipo: string[]; desde, hasta: string | null }` (ya validados contra el catálogo y el alcance). `carrera` = código, `campus` = alias, `periodo` = código, `materia` = código, `comision` = **id**, `docente` = `moodle_user_id`, `tipo` = tipo de actividad.
- `set(parcial)` reemplaza los filtros indicados (conserva los demás y las selecciones `x.*`); `limpiar()` quita todos los filtros globales.
- `opciones`: opciones de cada filtro en cascada (según los otros filtros y el alcance); `descartados`: valores de la URL que no existen y se ignoraron.
- `comisionIds` / `dictadoIds` / `carreraIds`: lo que cumple los filtros. `aplicarAFilas(filas)` filtra filas con `comision_id` o `dictado_id`.
- `FiltrosGlobales` (encabezado) y los chips los dibuja el layout; las vistas solo leen `useFiltros()`.

`useSeleccionCruzada(vistaId)` — clic en una barra, celda o fila filtra a los demás elementos; vive en la URL (`x.<dimension>=valor`), se suma con Ctrl o Mayús + clic y se descarta al navegar a otra vista por un enlace sin `x.*`:

```ts
const { seleccion, alternar, quitar, limpiar, predicado, hayEleccion } = useSeleccionCruzada('materia');
// seleccion: { comision: ['id1'], estado: ['en_riesgo'] }
// alternar(dimension, valor, { sumar })   limpiar()   quitar(dimension, valor)
// predicado(excluyendoDim?) → (fila) => boolean   (fila[dimension] debe existir; AND entre dimensiones)
```

Cada elemento filtra a los demás pero **no a sí mismo**: sus datos se calculan con `predicado('suDimension')` y su resaltado usa `seleccion['suDimension']`.

```tsx
const { seleccion, alternar, predicado } = useSeleccionCruzada('materia');
const filasDelGrafico = filas.filter(predicado('comision'));          // aplica las otras dimensiones
const tablaDelEstado = filas.filter(predicado('estado'));
<GraficoBase dimension="comision" seleccion={seleccion.comision ?? []} alAlternar={alternar} /* … */ />
```

`useEnlaceConFiltros()` arma enlaces internos que **conservan los filtros globales y descartan las selecciones**; con `extra` se puede dejar una selección aplicada en la vista de destino (por ejemplo desde una alerta):

```tsx
const enlace = useEnlaceConFiltros();
<Link to={enlace('/materia/' + dictadoId, { 'x.comision': [comisionId] })}>Ver la comisión</Link>
```

Para agrupar y medir sobre filas ya cargadas está el motor local: ver `motor/README.md`.

## Errores aislados por panel

`PanelSeguro` (de `ui`) envuelve un panel: si un componente lanza o una consulta falla, ese panel muestra «Reintentar» (resetea TanStack Query) y el resto de la vista sigue. No registra el error (podría traer nombres de alumnos). Estados de carga, vacío y error: `Cargando`, `EstadoVacio`, `EstadoError` (con `permiso` para el error de permiso sin pistas).

```tsx
<PanelSeguro titulo="Tendencia semanal"><Tendencia /></PanelSeguro>
```

## Validación con JSON Schema (`validadores/`)

El sitio se publica con una política de contenido (CSP) que no permite `eval` ni `new Function`, y `ajv.compile` los usa: **ninguna vista compila esquemas en el navegador**. Los validadores se precompilan (ajv «standalone») en `src/validadores/generados/` y se importan de `src/validadores` (`validarEsquemaDeReglas`, `validarEsquemaDePivot`), con la misma interfaz que una función de ajv (`true`/`false` y `.errors`). Si cambia un esquema: `npm run validadores:generar -w app` (la prueba `validadores.test.ts` falla si el código versionado quedó desactualizado). Para un esquema nuevo, agregalo en `src/validadores/codigo.ts`. `nucleo/builds.test.ts` verifica que el compilador de ajv no llegue al bundle.

## Modo demo

`npm run dev:demo` / `npm run build:demo`. El seed es **sintético y de semilla fija** (`src/datos/demo/seed.json`: 3 materias, 4 comisiones cada una, 18 a 22 alumnos por comisión, 12 actividades, 10 cortes semanales; clasificación, indicadores y alertas calculados con las funciones SQL reales sobre PGlite). Se regenera con `npm run seed:generar` (corre `scripts/generar_cortes_demo.py` con `.venv\Scripts\python` y el cálculo del change 7); regenerar dos veces da el mismo archivo. Solo tiene emails `@example.edu`.

- El build demo no incluye supabase-js y el real no incluye el seed (pruebas en `nucleo/builds.test.ts`).
- Franja permanente «Modo demostración · datos sintéticos» con el selector «Ver como» (administración, coordinación de carrera, tutor de una comisión); el cliente demo aplica el mismo filtrado por alcance que RLS.
- IndexedDB y almacenamiento llevan el prefijo `demo-`.

## Pruebas

Vitest + Testing Library + jsdom. Ayudas en `src/pruebas/` (no se usan desde la aplicación): `crearDemo(perfil)` (cliente demo con el seed y su reloj), `crearEnvoltura({ cliente, entorno, ruta, usuarioId })` (Mantine, TanStack Query, datos y router para `renderHook`), `crearClienteControlable()` (cliente «real» con autenticación simulada), `espiarCliente()` (registra y hace fallar consultas), `crearCacheEnMemoria()`, `vistaDePrueba()`, `verificarAccesibilidad()` (axe-core, reglas WCAG 2 A y AA) y `crearClientePglite()` (consultas como un usuario contra las migraciones reales). `datos/paridad.test.ts` compara el cliente demo con PGlite para los 9 roles de la matriz del change 3.


## Componentes de UI compartidos (`app/src/ui/`)

Todo se importa de `../../ui` (barrel `ui/index.ts`). Los componentes necesitan el `MantineProvider` de la aplicación. Ningún componente numera posiciones ni muestra puntajes de personas: `TablaDatos` rechaza (lanza) columnas con id `posicion`, `ranking`, `puntaje` o `puesto`.

Tema (`nucleo/tema`): `coloresSemanticos(esquema)` → `{ ok, aviso, critica, neutro, texto, fondoPanel, borde }` (AA), `escalaCalor(esquema)` (8 colores cálidos, de menor a mayor: para medidas que son peores cuanto más altas, como deserción o demora), `escalaNeutra(esquema)` (8 azules: para medidas buenas o sin valoración, como entregas, habilitados o cobertura), `colorDeEscala(esquema, valor, dominio, tipo?: 'calor' | 'neutra')`, `marcaDeNivel(nivel)` → `{ simbolo, texto }`, `temaEcharts(esquema)`, `PALETA_CATEGORICA` (Okabe-Ito). El nivel nunca se comunica solo con color.

Formato (`ui/formato`): `formatearEntero(n)`, `formatearPorcentaje(fraccion, { decimales?, escala?: 'fraccion' | 'porcentaje' })`, `formatearCorte(iso)` → `28/11 10:00`, `formatearFechaHora(iso)` → `28/11/2026 10:00`, `desfaseZona(iso?)` → `UTC-03:00`; todo en `America/Argentina/Mendoza`. Valores nulos dan `—`.

### Selección cruzada: cómo se conectan los gráficos

`useSeleccionCruzada(vistaId)` devuelve `{ seleccion: Record<dimension, string[]>, alternar(dim, valor, { sumar }), limpiar(), predicado(excluyendoDim) }`. Cada elemento filtra a los demás pero no a sí mismo: sus datos se calculan con `predicado(suDimension)` y su resaltado se pasa por `seleccion`.

```tsx
const { seleccion, alternar, predicado } = useSeleccionCruzada('materia');

// Datos del gráfico por comisión: aplican la selección de las OTRAS dimensiones.
const filasComision = filas.filter(predicado('comision'));

<GraficoBase
  titulo="Entregas al día por comisión"
  opcion={{
    xAxis: { type: 'category', data: nombres },
    yAxis: { type: 'value' },
    series: [{ type: 'bar', data: valores }],
  }}
  tabla={{
    columnas: [
      { id: 'comision', titulo: 'Comisión', esDimension: true },
      { id: 'entregas', titulo: 'Entregas al día (%)' },
    ],
    filas: nombres.map((n, i) => ({ comision: n, entregas: valores[i] ?? null })),
  }}
  dimension="comision"
  seleccion={seleccion.comision ?? []}
  alAlternar={alternar}
/>
```

`alAlternar(dimension, valor, { sumar })` tiene la misma firma que `alternar`, así que se pasa directo. `MapaDeCalor` usa la misma convención (ver abajo).

### `GraficoBase`

Envuelve ECharts (SVG, carga diferida en un chunk aparte), con tema claro/oscuro, reajuste de tamaño y «Ver como tabla».

| Prop | Tipo | Notas |
|---|---|---|
| `titulo` | `string` | Obligatoria; también es el nombre accesible. |
| `descripcion?` | `string` | Texto de apoyo. |
| `opcion` | `OpcionGrafico` (`Record<string, unknown>`, opción de ECharts) | Series `bar`, `line`, `pie`, `heatmap`. Los nombres de elemento son `name` o la categoría del eje. |
| `tabla` | `{ columnas: ColumnaEquivalente[]; filas: FilaEquivalente[] }` | Tabla equivalente con los mismos datos; la arma la vista. Una columna con `esDimension: true` dibuja botones que alternan la selección (operable con teclado). |
| `dimension?` | `string` | Dimensión de selección cruzada (`comision`, `materia`, `estado`…). |
| `seleccion?` | `readonly string[]` | Valores seleccionados de esa dimensión; los demás se atenúan (opacidad 0,3) sin desaparecer. |
| `alAlternar?` | `(dimension, valor, { sumar }) => void` | Clic en el elemento (`sumar` con Ctrl, Mayús o Cmd). |
| `valorDeClic?` | `(params) => string \| undefined` | Por omisión `String(params.name)`; `undefined` ignora el clic. |
| `alto?` | `number` | Px, por omisión 300. |

`ColumnaEquivalente = { id, titulo, esDimension?, formato?(valor) }`, `FilaEquivalente = Record<string, string | number | null>`. Función pura `aplicarSeleccion(opcion, seleccion)` para pruebas.

### `MapaDeCalor`

Tabla HTML accesible; cada celda es un botón con el valor visible, color de la escala y marca de nivel (`✓ ▲ ■`).

```tsx
<MapaDeCalor
  titulo="Deserción por materia y comisión"
  filas={materias.map((m) => ({ id: m.id, etiqueta: m.nombre }))}
  columnas={comisiones.map((c) => ({ id: c.id, etiqueta: c.nombre }))}
  celdas={{ [claveCelda(materia.id, comision.id)]: { valor: 17.2, texto: '17,2 %', nivel: 'critica' } }}
  dominio={[0, 25]}
  dimensionFila="materia"
  dimensionColumna="comision"
  seleccion={seleccion}
  alAlternar={alternar}
/>
```

Props: `titulo`, `filas: ItemEje[]`, `columnas: ItemEje[]`, `celdas: Record<claveCelda(filaId, colId), { valor: number | null; texto?; nivel?: 'ok' | 'aviso' | 'critica' } | undefined>`, `formato?(n)`, `dominio?: [min, max]`, `dimensionFila?`, `dimensionColumna?`, `seleccion?: Record<dimension, readonly string[]>` (se pasa directo `seleccion` del hook), `alAlternar?`, `alClicCelda?(filaId, colId, mod)` (reemplaza a `alAlternar`; una sola llamada por clic) `sinDato?` (por omisión «sin datos») y `escala?: 'calor' | 'neutra'` (por omisión `calor`; usar `neutra` si más no es peor). Con `alAlternar`, un clic llama primero a la dimensión de fila y luego a la de columna con `{ sumar: true }`. Celdas ausentes o `valor: null` muestran `—`.

### `TablaDatos<T>`

Tabla virtualizada con filtro por columna (contiene, sin acentos ni mayúsculas) y orden por encabezado (`aria-sort`; nulos al final).

```tsx
const control = useRef<ControlTabla<Fila>>(null);
<TablaDatos
  etiqueta="Padrón de la comisión"
  columnas={[
    { id: 'apellido', titulo: 'Apellido', valor: (f) => f.apellido },
    { id: 'entregas', titulo: 'Entregas', valor: (f) => f.entregas, tipo: 'numero' },
  ]}
  filas={filas}
  idFila={(f) => f.id}
  alClicFila={(f) => navegar(`/alumno/${f.id}`)}
  ref={control}
/>
```

`ColumnaTabla<T> = { id, titulo, valor(fila): string | number | null | Date, formato?(valor, fila), render?(fila): ReactNode, ancho?, alineacion?, filtrable? = true, ordenable? = true, tipo?: 'texto' | 'numero' | 'fecha' }`. Props: `columnas`, `filas`, `idFila`, `alto?` (420), `alClicFila?` (filas enfocables; Enter y Espacio), `filaSeleccionada?`, `vacio?`, `etiqueta` (obligatoria), `ref?`. `ControlTabla<T>`: `obtenerVista(): { columnas: {id, titulo}[]; filas: Record<string, string | number | null>[] }` (filtrada y ordenada, todas las filas, fechas ISO) y `obtenerFilas()`. `aCsv(vista)` genera CSV RFC 4180 (CRLF, comillas escapadas, prefijo `'` contra fórmulas) para el change 12.

### `TarjetaKpi`

`{ titulo, valor: ReactNode, detalle?, nivel?: 'ok' | 'aviso' | 'critica' | 'neutro', tendencia?: { texto, direccion: 'sube' | 'baja' | 'igual' }, descripcion?, cargando? }`. Con nivel distinto de `neutro` muestra símbolo y texto («▲ Atención»).

### `EstadoVacio`, `EstadoError`, `Cargando`, `ModalConfirmar`

- `EstadoVacio({ titulo, descripcion?, accion?: { etiqueta, alClic }, causas?: string[] })`.
- `EstadoError({ error?, alReintentar?, permiso? })`: con `permiso` muestra «No tenés acceso a estos datos» sin detalle ni botón; sin `permiso` muestra el mensaje y «Reintentar» si hay `alReintentar`.
- `Cargando({ etiqueta? = 'Cargando…', lineas? = 3 })` (`role="status"`).
- `ModalConfirmar({ abierto, titulo, mensaje, etiquetaConfirmar?, peligro?, alConfirmar, alCancelar })`.

### `ChipFrescura`

`{ ultimoCorte: string | null, desactualizadas: { nombre, ultimoCorte: string | null }[], umbralDias? = 7 }`. Sin desactualizadas: «Datos al 28/11 10:00» (neutro). Con N: «N comisiones sin datos recientes» (aviso) y un popover con cada comisión, su último corte y la zona con desfase.

### `FiltrosActivos`

`{ filtros: ChipFiltro[], selecciones: ChipFiltro[], conteo?: { cantidad, etiqueta }, alQuitar(chip), alLimpiarSeleccion?, alLimpiarFiltros? }` con `ChipFiltro = { clave, etiqueta, valor, tipo: 'filtro' | 'seleccion' }`. Cada chip tiene un botón «Quitar etiqueta: valor». Con `conteo.cantidad === 0` muestra un estado vacío que nombra los filtros y «Limpiar filtros».

### Accesibilidad global

- `SaltarAlContenido`: enlace «Saltar al contenido» (visible con foco) que enfoca el elemento `#contenido-principal` (`ID_CONTENIDO_PRINCIPAL`) sin tocar el hash de la ruta. El layout debe tener `<main id="contenido-principal">`.
- `ProveedorAnuncios` envuelve la aplicación y dibuja una región `aria-live="polite"`; `useAnunciar()` devuelve `anunciar('Mostrando 4 comisiones')`. Sin proveedor es un no-op.
- Pruebas: `pruebas/renderizar.tsx` (`renderizar(elemento)` con `MantineProvider`) y `pruebas/axe.ts` (`verificarAccesibilidad(contenedor)`, axe-core con reglas WCAG 2 A y AA; sin `color-contrast`, que no funciona en jsdom).

## Vistas de lectura: Comisión y Alumno

Ambas leen el detalle del dictado con `useDetalleDictado` y la búsqueda con `useBuscarAlumnos`; nada de alumnos va a `localStorage` ni a la URL (solo ids). La clasificación se lee de `estado_alumno.clasificacion` del último corte («Sin clasificar» o «Sin dato de acceso» si es nula) y las condiciones se calculan en el navegador con `evaluarCondiciones`. Ninguna tabla numera posiciones ni muestra puntajes: el padrón sale ordenado por apellido y nombres. Cada panel va en `PanelSeguro`.

| Vista | Ruta | Qué muestra | Filtros que usa |
|---|---|---|---|
| Comisión (`vistas/comision/`, orden 12) | `/comision/:comisionId?` | Resumen (inscriptos por estado y cuántos cumplen cada condición), contacto del docente (nombre, rol y perfil en el campus), padrón con estado, motivo, último acceso, entregadas, vencidas sin entregar y una columna por condición, y matriz alumno × actividad (actividades incluidas por vencimiento; símbolo y texto por celda: ✓ entregada o corregida con nota, ◐ borrador, ✗ sin entrega, – no aplica). Un clic en una fila del padrón abre la ficha del alumno. | El parámetro de ruta manda; sin él, el filtro global `comision` (primer valor). El selector de la vista ofrece las comisiones que cumplen los filtros globales y el alcance; carga solo esa comisión (`useDetalleDictado(dictado, { comisiones: [id] })`). Un dictado sin reglas o con reglas inválidas muestra el aviso «Este dictado no tiene reglas válidas» (con enlace a `/administracion` solo si el rol tiene `catalogo_escribir`) y sigue sin condiciones. Una comisión sin inscriptos muestra un estado vacío con el contacto. |
| Alumno (`vistas/alumno/`, orden 13) | `/alumno/:alumnoId?` | Búsqueda por apellido o nombres (mínimo 3 caracteres; con menos no se consulta), lista que distingue homónimos por campus y comisiones, y ficha con una sección por dictado dentro del alcance (estado y motivo, accesos, entregadas y vencidas, condiciones y estado final calculados, avance por actividad). Sin email, DNI ni teléfono; enlaza al perfil en Moodle con la URL del campus y el `moodle_user_id`. | Respeta el alcance del usuario (RLS); los filtros globales se conservan en los enlaces. El texto buscado vive solo en memoria (si se abre `/alumno/<id>` por enlace directo, hay que volver a buscar). Desde Comisión se llega con `state: { texto: apellido }`, no con el nombre en la URL. |

Lógica pura reutilizable en `vistas/comision/datos/armarComision.ts` (`armarComision`, `describirResultado`, `evaluarInscripciones`, `resumirComision`) y `vistas/alumno/datos/fichaAlumno.ts` (`armarFicha`, `idsHomonimos`). Las pruebas derivan los valores esperados del seed (`crearDemo`), sin copiarlos a mano.

## Vistas de lectura: Panorama, Materia, Cargas

Las tres leen datos ya agregados (indicadores, alertas, snapshots) o el detalle de un dictado bajo demanda, aíslan cada panel con `PanelSeguro` y distinguen cargando, vacío y error con los componentes compartidos. Ninguna tabla numera posiciones ni muestra puntajes. Las piezas comunes están en `vistas/_lectura/` (`Panel`, `ConConsulta`, fechas; no es una vista porque no tiene `index`). Las pruebas montan la vista contra el cliente demo con `vistas/_lectura/ayudasDePrueba.tsx` y derivan los valores esperados del seed.

| Vista | Ruta (`orden`) | Qué muestra | Filtros que usa |
|---|---|---|---|
| Panorama (`vistas/panorama/`) | `/` (10) | Siete KPI (matriculados, activos, en riesgo, inactivos, tasa de deserción, entregas al día, corrección pendiente) que suman el último `indicador_comision` de cada comisión (las tasas salen de las sumas); mapa de calor materia × comisión con selector de medida (deserción o entregas al día; desde 15 % crítica, de 10 a 15 % aviso, «sin datos» no es 0 %); tendencia semanal de la medida; alertas abiertas en solo lectura; frescura de los datos. | Todos los globales (`useIndicadores`, `useAlertasAbiertas` y `useFrescura` reciben `useFiltros()`). Selección cruzada `x.comision` desde las celdas del mapa: limita KPI, tendencia y alertas (el mapa no se filtra a sí mismo) y ofrece «Abrir comisión» hacia `/comision/<id>`. |
| Materia (`vistas/materia/`) | `/materia/:dictadoId?` (11) | Selector de dictado (sin parámetro, el primero dentro de los filtros); comparativa de comisiones (deserción, entregas al día o en riesgo; por nombre y por valor solo si se pide); demora de corrección; curva de entregas por actividad (por vencimiento, porcentaje sobre matriculados activos, una línea por comisión); avance del curso; tabla de actividades con clave y tipo (las excluidas o sin clasificar, aparte). La curva usa `useDetalleDictado` (con progreso y reintento) y las actividades, una consulta liviana propia (`vistas/materia/datos/actividades.ts`). | Los globales fijan los dictados del selector y las comisiones (si dejan un subconjunto, el detalle se pide solo para ellas). Selección cruzada `x.comision` desde las barras, las líneas o sus tablas equivalentes: los gráficos resaltan la comisión y la columna «Entregas» de la tabla de actividades se recalcula con las elegidas. |
| Cargas (`vistas/cargas/`) | `/cargas` (14) | Matriz de cobertura comisión × semana (cortes aplicados por semana; las comisiones sin corte dentro del umbral de frescura figuran como «desactualizadas» con la fecha de su último corte) e historial de snapshots paginado de a 50 (fecha de corte, comisión, modo, herramienta, contrato, estado, resumen y quién subió la carga); las cargas rechazadas se expanden y muestran los errores de validación guardados (solo códigos, rutas y valores escalares). | Globales de catálogo (comisiones y periodo) y `desde`/`hasta` para el historial; filtro local de estado. Selección cruzada `x.comision` y `x.semana` desde la matriz: acota el historial a esas comisiones y semanas. |
