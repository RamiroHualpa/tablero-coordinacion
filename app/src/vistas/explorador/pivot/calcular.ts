/**
 * Cálculo de la tabla dinámica sobre el motor local (`crearConjunto().filtrar().agrupar()`).
 *
 * Se agrupa por (filas ∪ columnas) para las celdas y se vuelve a agrupar por subconjuntos de dimensiones
 * para los totales y los subtotales: nunca se suman promedios ni medianas, cada total se recalcula sobre
 * las filas de su grupo. Las agrupaciones se piden de forma perezosa y se recuerdan: solo se calcula lo que
 * la tabla muestra.
 */

import { crearConjunto } from '../../../motor';
import type { Conjunto, Medida, Predicado } from '../../../motor';
import { campoDe, ordenDeCategorias } from '../fuentes/campos';
import { CLAVE_INTERNA, SIN_DATO } from '../fuentes/tipos';
import type { CampoDeFuente, FilaPlana } from '../fuentes/tipos';
import { PERIODO_ACTUAL, SEPARADOR_RUTA, etiquetaDeMedida } from './config';
import type { ConfigPivot, FiltroConfig, MedidaConfig, TipoMedida } from './config';

const SEP = '\u0001';

/** Conjunto del motor sobre las filas de una fuente. Se crea una vez por fuente: indexa cada dimensión al usarla. */
export function crearConjuntoDeFuente(filas: readonly FilaPlana[]): Conjunto<FilaPlana> {
  return crearConjunto<FilaPlana>(filas);
}

export interface OpcionesCalculo {
  /** Predicados adicionales (los filtros globales del encabezado). */
  extra?: readonly Predicado<FilaPlana>[];
  /** Código del periodo vigente, para resolver `@periodo_actual`. */
  periodoActual?: string | null;
}

export type FormatoMedida = 'entero' | 'decimal' | 'porcentaje';

export interface MedidaCalculada {
  indice: number;
  etiqueta: string;
  formato: FormatoMedida;
  /** Valores que no entraron al cálculo por ser nulos, y el nombre del campo, para el aviso «N sin nota excluidos». */
  excluidos: number;
  campo: string | null;
}

export interface ColumnaCalculada {
  id: string;
  /** Valores de las dimensiones de columna (vacío si no hay). */
  ruta: string[];
  medida: number;
  /** Columna de totales de la fila. */
  total: boolean;
}

/** Clave de la columna que se guarda como columna de orden (`null` = columna de totales). */
export function claveDeColumnaOrden(c: ColumnaCalculada): string | null {
  return c.total ? null : c.ruta.join(SEPARADOR_RUTA);
}

export type TipoFila = 'dato' | 'colapsada' | 'subtotal' | 'total';

export interface FilaCalculada {
  id: string;
  tipo: TipoFila;
  /** Valores de las dimensiones de fila hasta el nivel de esta fila (vacío en el total general). */
  ruta: string[];
  etiqueta: string;
  /** Un valor por columna calculada (`null` = sin dato). */
  celdas: (number | null)[];
}

export interface ResultadoPivot {
  filasDim: string[];
  columnasDim: string[];
  medidas: MedidaCalculada[];
  columnas: ColumnaCalculada[];
  filas: FilaCalculada[];
  /** Mínimo y máximo de cada medida entre las celdas de datos (para el color condicional). */
  rangos: ([number, number] | null)[];
  /** Filas de la fuente que quedaron tras los filtros. */
  filasEntrada: number;
  /** Cantidad de celdas de la tabla (filas por columnas), para el límite de exportación. */
  totalCeldas: number;
}

function numeroDeFiltro(valor: string | number | null): number | null {
  if (valor === null || valor === '') return null;
  const n = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

/** Predicado de un filtro de la tabla; `null` si no filtra nada. */
export function predicadoDeFiltro(f: FiltroConfig, periodoActual: string | null): Predicado<FilaPlana> | null {
  if (f.tipo === 'valores') {
    if (f.valores.length === 0) return null;
    const valores = f.valores.flatMap((v) => (v === PERIODO_ACTUAL ? (periodoActual === null ? [] : [periodoActual]) : [v]));
    return { dimension: f.campo, en: valores };
  }
  const campo = f.campo;
  const numerico = typeof f.desde === 'number' || typeof f.hasta === 'number' || !esFecha(f);
  if (numerico) {
    const desde = numeroDeFiltro(f.desde);
    const hasta = numeroDeFiltro(f.hasta);
    if (desde === null && hasta === null) return null;
    return (fila) => {
      const v = fila[campo];
      const n = typeof v === 'number' ? v : typeof v === 'string' && v !== SIN_DATO ? Number(v) : null;
      if (n === null || !Number.isFinite(n)) return false;
      return (desde === null || n >= desde) && (hasta === null || n <= hasta);
    };
  }
  const desde = typeof f.desde === 'string' && f.desde !== '' ? f.desde : null;
  const hasta = typeof f.hasta === 'string' && f.hasta !== '' ? f.hasta : null;
  if (desde === null && hasta === null) return null;
  return (fila) => {
    const v = fila[campo];
    if (typeof v !== 'string' || v === SIN_DATO) return false;
    return (desde === null || v >= desde) && (hasta === null || v <= hasta);
  };
}

/** Un rango es de fechas si los límites son texto con forma de fecha (`AAAA-MM-DD`). */
function esFecha(f: Extract<FiltroConfig, { tipo: 'rango' }>): boolean {
  const fecha = (v: string | number | null): boolean => typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?$/.test(v);
  return fecha(f.desde) || fecha(f.hasta);
}

/** Medidas que se pueden recomponer a partir de los grupos más finos sin volver a recorrer las filas. */
const DESCOMPONIBLES: ReadonlySet<TipoMedida> = new Set<TipoMedida>(['suma', 'promedio', 'minimo', 'maximo']);

/**
 * Medidas que se piden al motor. En la agrupación más fina van todas; el promedio se pide como suma y
 * cantidad de valores válidos (así sus totales se recomponen sin recorrer otra vez las filas). Con
 * `soloNoDescomponibles` van únicamente las que no se pueden recomponer (mediana y alumnos distintos).
 */
function medidasDelMotor(medidas: readonly MedidaConfig[], fuente: ConfigPivot['fuente'], soloNoDescomponibles: boolean): Medida<FilaPlana>[] {
  const salida: Medida<FilaPlana>[] = [];
  medidas.forEach((m, i) => {
    const nombre = `m${String(i)}`;
    // El conteo y el porcentaje salen del tamaño del grupo; no hacen falta medidas del motor.
    if (m.tipo === 'conteo' || m.tipo === 'porcentaje') return;
    if (soloNoDescomponibles && DESCOMPONIBLES.has(m.tipo)) return;
    if (m.tipo === 'distintos') {
      salida.push({
        nombre,
        reducir: (filas) => {
          const vistos = new Set<number>();
          for (const f of filas) {
            const k = f[CLAVE_INTERNA];
            if (typeof k === 'number') vistos.add(k);
          }
          return vistos.size;
        },
      });
      return;
    }
    if (m.campo === undefined || campoDe(fuente, m.campo) === undefined) {
      salida.push({ nombre, reducir: () => null });
    } else if (m.tipo === 'promedio') {
      salida.push({ nombre, tipo: 'suma', campo: m.campo }, { nombre: `n${String(i)}`, tipo: 'conteo', campo: m.campo });
    } else {
      salida.push({ nombre, tipo: m.tipo, campo: m.campo });
    }
  });
  return salida;
}

/** Un grupo ya calculado: tamaño, valor final de cada medida y lo necesario para recomponer promedios. */
interface Grupo {
  filas: number;
  valores: Record<string, number | null>;
  sumas: Record<string, number | null>;
  cuentas: Record<string, number>;
}

interface EntradaDeDatos {
  fila: string[];
  columna: string[];
  grupo: Grupo;
}

function formatoDe(m: MedidaConfig, campo: CampoDeFuente | undefined): FormatoMedida {
  switch (m.tipo) {
    case 'conteo':
    case 'distintos':
      return 'entero';
    case 'porcentaje':
      return 'porcentaje';
    case 'suma':
      return campo?.entero === true ? 'entero' : 'decimal';
    case 'minimo':
    case 'maximo':
      if (campo?.fraccion === true) return 'porcentaje';
      return campo?.entero === true ? 'entero' : 'decimal';
    default:
      return campo?.fraccion === true ? 'porcentaje' : 'decimal';
  }
}

const limpiar = (v: number): number => Math.round(v * 1e9) / 1e9;

interface Nodo {
  ruta: string[];
  hijos: Nodo[];
}

/** Calcula la tabla. `conjunto` debe ser el de la fuente de `config` (ver `crearConjuntoDeFuente`). */
export function calcularPivot(
  conjunto: Conjunto<FilaPlana>,
  config: ConfigPivot,
  opciones: OpcionesCalculo = {},
): ResultadoPivot {
  const { fuente, filas: dimsF, columnas: dimsC } = config;
  const R = dimsF.length;
  const C = dimsC.length;
  const periodoActual = opciones.periodoActual ?? null;

  const predicados: Predicado<FilaPlana>[] = [...(opciones.extra ?? [])];
  for (const f of config.filtros) {
    const p = predicadoDeFiltro(f, periodoActual);
    if (p !== null) predicados.push(p);
  }
  const base = predicados.length === 0 ? conjunto : conjunto.filtrar(predicados);
  const motorTodas = medidasDelMotor(config.medidas, fuente, false);
  const motorNoDescomponibles = medidasDelMotor(config.medidas, fuente, true);

  // --- Agrupaciones perezosas ---------------------------------------------------------------------
  // Las filas se recorren una sola vez para la agrupación más fina (filas ∪ columnas). Los totales y los
  // subtotales se recomponen desde esos grupos con las mismas reglas (suma de sumas y de cantidades,
  // mínimo de mínimos...), sin sumar promedios; solo la mediana y los alumnos distintos vuelven a recorrer
  // las filas del grupo.
  const resultadoFino = base.agrupar({ por: [...dimsF, ...dimsC], medidas: motorTodas });
  const entradas: EntradaDeDatos[] = resultadoFino.filas.map((g) => {
    const valores: Record<string, number | null> = {};
    const sumas: Record<string, number | null> = {};
    const cuentas: Record<string, number> = {};
    config.medidas.forEach((m, i) => {
      const nombre = `m${String(i)}`;
      if (m.tipo === 'conteo' || m.tipo === 'porcentaje') return;
      const v = g.valores[nombre] ?? null;
      if (m.tipo === 'promedio') {
        const n = g.valores[`n${String(i)}`] ?? 0;
        sumas[nombre] = v;
        cuentas[nombre] = n;
        valores[nombre] = v !== null && n > 0 ? v / n : null;
      } else valores[nombre] = v;
    });
    return {
      fila: dimsF.map((d) => String(g.clave[d])),
      columna: dimsC.map((d) => String(g.clave[d])),
      grupo: { filas: g.filas, valores, sumas, cuentas },
    };
  });
  const descartadasFinas = resultadoFino.descartadas;

  const memoria = new Map<string, Map<string, Grupo>>();
  const agrupacion = (k: number, conColumnas: boolean): { filas: Map<string, Grupo> } => {
    const usaColumnas = conColumnas && C > 0;
    const id = `${String(k)}|${usaColumnas ? '1' : '0'}`;
    let previa = memoria.get(id);
    if (previa === undefined) {
      const nueva = new Map<string, Grupo>();
      previa = nueva;
      const claveDe = (e: EntradaDeDatos): string => [...e.fila.slice(0, k), ...(usaColumnas ? e.columna : [])].join(SEP);
      if (k === R && (usaColumnas || C === 0)) {
        for (const e of entradas) nueva.set(claveDe(e), e.grupo);
      } else {
        for (const e of entradas) {
          const clave = claveDe(e);
          let acc = nueva.get(clave);
          if (acc === undefined) {
            acc = { filas: 0, valores: {}, sumas: {}, cuentas: {} };
            nueva.set(clave, acc);
          }
          acc.filas += e.grupo.filas;
          config.medidas.forEach((m, i) => {
            const nombre = `m${String(i)}`;
            const v = e.grupo.valores[nombre] ?? null;
            if (m.tipo === 'suma') {
              acc.valores[nombre] = v === null ? (acc.valores[nombre] ?? null) : (acc.valores[nombre] ?? 0) + v;
            } else if (m.tipo === 'promedio') {
              const s = e.grupo.sumas[nombre] ?? null;
              if (s !== null) acc.sumas[nombre] = (acc.sumas[nombre] ?? 0) + s;
              acc.cuentas[nombre] = (acc.cuentas[nombre] ?? 0) + (e.grupo.cuentas[nombre] ?? 0);
            } else if (m.tipo === 'minimo') {
              acc.valores[nombre] = v === null ? (acc.valores[nombre] ?? null) : Math.min(acc.valores[nombre] ?? v, v);
            } else if (m.tipo === 'maximo') {
              acc.valores[nombre] = v === null ? (acc.valores[nombre] ?? null) : Math.max(acc.valores[nombre] ?? v, v);
            }
          });
        }
        config.medidas.forEach((m, i) => {
          if (m.tipo !== 'promedio') return;
          const nombre = `m${String(i)}`;
          for (const acc of nueva.values()) {
            const n = acc.cuentas[nombre] ?? 0;
            const s = acc.sumas[nombre] ?? null;
            acc.valores[nombre] = s !== null && n > 0 ? s / n : null;
          }
        });
        if (motorNoDescomponibles.length > 0) {
          // La mediana y los alumnos distintos no se recomponen: se calculan sobre las filas del grupo.
          const por = [...dimsF.slice(0, k), ...(usaColumnas ? dimsC : [])];
          const r = base.agrupar({ por, medidas: motorNoDescomponibles });
          for (const g of r.filas) {
            const acc = nueva.get(por.map((d) => String(g.clave[d])).join(SEP));
            if (acc !== undefined) Object.assign(acc.valores, g.valores);
          }
        }
        // Sin filas, el grupo de totales existe igual (con el conteo en cero).
        if (nueva.size === 0 && k === 0 && !usaColumnas) nueva.set('', { filas: 0, valores: {}, sumas: {}, cuentas: {} });
      }
      memoria.set(id, nueva);
    }
    return { filas: previa };
  };

  const unir = (a: readonly string[], b: readonly string[]): string => [...a, ...b].join(SEP);

  const campoDeMedida = (m: MedidaConfig): CampoDeFuente | undefined => (m.campo === undefined ? undefined : campoDe(fuente, m.campo));

  /** Valor de una medida en la celda (fila `ruta`, columna `col`; `col = null` es el total de la fila). */
  const valorDe = (ruta: readonly string[], col: readonly string[] | null, indice: number): number | null => {
    const m = config.medidas[indice];
    if (m === undefined) return null;
    const k = ruta.length;
    const conColumnas = col !== null && C > 0;
    const g = agrupacion(k, conColumnas).filas.get(unir(ruta, conColumnas ? col : []));
    if (g === undefined) return null;
    if (m.tipo === 'conteo') return g.filas;
    if (m.tipo === 'porcentaje') {
      const basePct = m.base ?? 'fila';
      let b: Grupo | undefined;
      if (basePct === 'fila') b = agrupacion(k, false).filas.get(unir(ruta, []));
      else if (basePct === 'columna') b = agrupacion(0, conColumnas).filas.get(unir([], conColumnas ? col : []));
      else b = agrupacion(0, false).filas.get('');
      if (b === undefined || b.filas === 0) return null;
      return limpiar((g.filas / b.filas) * 100);
    }
    const v = g.valores[`m${String(indice)}`];
    if (v === null || v === undefined) return null;
    const campo = campoDeMedida(m);
    if (campo?.fraccion === true && m.tipo !== 'suma') return limpiar(v * 100);
    return limpiar(v);
  };

  // --- Rutas de filas y columnas ----------------------------------------------------------------------
  const rutasFila = new Map<string, string[]>();
  const rutasColumna = new Map<string, string[]>();
  for (const e of entradas) {
    rutasFila.set(e.fila.join(SEP), e.fila);
    rutasColumna.set(e.columna.join(SEP), e.columna);
  }
  if (rutasFila.size === 0) rutasFila.set('', []);
  if (rutasColumna.size === 0) rutasColumna.set('', []);

  /** Posición de cada categoría en el orden de presentación de su dimensión, por nivel. */
  const rangosDe = (dims: readonly string[], rutas: Iterable<string[]>): Map<string, number>[] => {
    const lista = [...rutas];
    return dims.map((d, nivel) => {
      const campo = campoDe(fuente, d);
      const unicos = [...new Set(lista.map((r) => r[nivel] ?? ''))];
      const ordenadas = campo === undefined ? unicos.sort() : ordenDeCategorias(campo, unicos);
      return new Map(ordenadas.map((v, i) => [v, i]));
    });
  };
  const rangoFila = rangosDe(dimsF, rutasFila.values());
  const rangoColumna = rangosDe(dimsC, rutasColumna.values());
  const comparador = (rangos: readonly Map<string, number>[]) => (a: readonly string[], b: readonly string[]): number => {
    for (let n = 0; n < rangos.length; n++) {
      const d = (rangos[n]?.get(a[n] ?? '') ?? 0) - (rangos[n]?.get(b[n] ?? '') ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  };
  const columnasRuta = [...rutasColumna.values()].sort(comparador(rangoColumna));

  // --- Columnas -------------------------------------------------------------------------------------
  const columnas: ColumnaCalculada[] = [];
  for (const ruta of columnasRuta) {
    config.medidas.forEach((_m, medida) => {
      columnas.push({ id: `c:${ruta.join(SEP)}:${String(medida)}`, ruta, medida, total: false });
    });
  }
  const conTotalColumna = config.totales.totales && C > 0;
  if (conTotalColumna) {
    config.medidas.forEach((_m, medida) => {
      columnas.push({ id: `t:${String(medida)}`, ruta: [], medida, total: true });
    });
  }

  const celdasDe = (ruta: readonly string[]): (number | null)[] =>
    columnas.map((c) => valorDe(ruta, c.total ? null : c.ruta, c.medida));

  // --- Árbol de filas, con orden por etiqueta o por valor ------------------------------------------------
  const raiz: Nodo = { ruta: [], hijos: [] };
  const porClave = new Map<string, Nodo>();
  const rutasOrdenadas = [...rutasFila.values()].sort(comparador(rangoFila));
  for (const ruta of rutasOrdenadas) {
    let padre = raiz;
    for (let n = 1; n <= ruta.length; n++) {
      const parcial = ruta.slice(0, n);
      const clave = parcial.join(SEP);
      let nodo = porClave.get(clave);
      if (nodo === undefined) {
        nodo = { ruta: parcial, hijos: [] };
        porClave.set(clave, nodo);
        padre.hijos.push(nodo);
      }
      padre = nodo;
    }
  }

  if (config.orden.por === 'valor' && R > 0) {
    const referencia = config.orden.columna === null ? null : config.orden.columna.split(SEPARADOR_RUTA);
    const medida = Math.min(config.orden.medida, config.medidas.length - 1);
    const signo = config.orden.direccion === 'asc' ? 1 : -1;
    const ordenar = (nodo: Nodo): void => {
      const valores = new Map(nodo.hijos.map((h) => [h, valorDe(h.ruta, referencia, medida)]));
      nodo.hijos.sort((a, b) => {
        const va = valores.get(a) ?? null;
        const vb = valores.get(b) ?? null;
        if (va === null && vb === null) return 0;
        if (va === null) return 1;
        if (vb === null) return -1;
        return signo * (va - vb);
      });
      nodo.hijos.forEach(ordenar);
    };
    ordenar(raiz);
  }

  // --- Filas -------------------------------------------------------------------------------------------
  const colapsados = new Set(config.colapsados.map((r) => r.join(SEP)));
  const filas: FilaCalculada[] = [];
  const etiquetaDe = (ruta: readonly string[]): string => ruta[ruta.length - 1] ?? '';
  const emitir = (tipo: TipoFila, ruta: string[], etiqueta: string): void => {
    filas.push({ id: `${tipo}:${ruta.join(SEP)}`, tipo, ruta, etiqueta, celdas: celdasDe(ruta) });
  };
  const recorrer = (nodo: Nodo): void => {
    const nivel = nodo.ruta.length;
    if (nivel === R) {
      emitir('dato', nodo.ruta, etiquetaDe(nodo.ruta));
      return;
    }
    if (colapsados.has(nodo.ruta.join(SEP))) {
      emitir('colapsada', nodo.ruta, etiquetaDe(nodo.ruta));
      return;
    }
    nodo.hijos.forEach(recorrer);
    if (config.totales.subtotales) emitir('subtotal', nodo.ruta, `Subtotal ${etiquetaDe(nodo.ruta)}`);
  };
  if (R === 0) {
    emitir('total', [], 'Todas las filas');
  } else {
    raiz.hijos.forEach(recorrer);
    if (config.totales.totales) emitir('total', [], 'Total');
  }

  // --- Medidas, rangos para el color y excluidos ------------------------------------------------------------
  const descartadas = descartadasFinas;
  const medidas: MedidaCalculada[] = config.medidas.map((m, indice) => {
    const campo = campoDeMedida(m);
    return {
      indice,
      etiqueta: etiquetaDeMedida(m, fuente),
      formato: formatoDe(m, campo),
      excluidos: m.tipo === 'conteo' || m.tipo === 'porcentaje' ? 0 : (descartadas[`m${String(indice)}`] ?? 0),
      campo: campo?.etiqueta ?? null,
    };
  });
  const rangos: ([number, number] | null)[] = config.medidas.map(() => null);
  for (const fila of filas) {
    if (fila.tipo === 'total' || fila.tipo === 'subtotal') continue;
    fila.celdas.forEach((v, i) => {
      const col = columnas[i];
      if (v === null || col === undefined || col.total) return;
      const previo = rangos[col.medida];
      rangos[col.medida] = previo === null || previo === undefined ? [v, v] : [Math.min(previo[0], v), Math.max(previo[1], v)];
    });
  }

  return {
    filasDim: dimsF,
    columnasDim: dimsC,
    medidas,
    columnas,
    filas,
    rangos,
    filasEntrada: base.tamano,
    totalCeldas: filas.length * columnas.length,
  };
}
