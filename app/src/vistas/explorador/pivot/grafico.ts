/**
 * Gráfico asociado: se construye desde la matriz ya calculada de la tabla (no recalcula nada). Elige un
 * tipo según la estructura, limita las series visibles y arma la opción de ECharts, la tabla equivalente y
 * el pie de la imagen.
 */

import { campoDe } from '../fuentes/campos';
import type { ConfigPivot, TipoGrafico } from './config';
import type { MedidaCalculada, ResultadoPivot } from './calcular';

export type TipoConcreto = Exclude<TipoGrafico, 'auto'>;

/** Máximo de series que se dibujan a la vez. */
export const LIMITE_SERIES = 12;

export const ETIQUETA_TIPO_GRAFICO: Record<TipoConcreto, string> = {
  barras: 'Barras agrupadas',
  apiladas: 'Barras apiladas',
  lineas: 'Líneas',
  calor: 'Mapa de calor',
};

const esTemporal = (config: ConfigPivot, id: string): boolean => campoDe(config.fuente, id)?.temporal === true;

/**
 * Tipo sugerido según la estructura: una dimensión temporal en filas o columnas → líneas; dos dimensiones
 * categóricas → barras agrupadas; cualquier otro caso → barras.
 */
export function sugerirGrafico(config: ConfigPivot): TipoConcreto {
  if ([...config.filas, ...config.columnas].some((id) => esTemporal(config, id))) return 'lineas';
  return 'barras';
}

export function tipoDeGrafico(config: ConfigPivot): TipoConcreto {
  return config.grafico.tipo === 'auto' ? sugerirGrafico(config) : config.grafico.tipo;
}

/** Un valor del eje (categoría) o una serie: sus dimensiones y los valores que identifican cada una. */
export interface ElementoGrafico {
  id: string;
  etiqueta: string;
  dims: string[];
  ruta: string[];
}

export interface SerieGrafico extends ElementoGrafico {
  valores: (number | null)[];
}

export interface DatosGrafico {
  tipo: TipoConcreto;
  medida: MedidaCalculada;
  categorias: ElementoGrafico[];
  series: SerieGrafico[];
  /** Todas las series posibles (para el selector cuando hay más de 12). */
  todasLasSeries: ElementoGrafico[];
  ocultas: number;
  /** El eje son las columnas y las series son las filas (líneas con el tiempo en las columnas). */
  transpuesto: boolean;
  vacio: boolean;
}

const unir = (ruta: readonly string[]): string => ruta.join(' · ');

export interface OpcionesDatosGrafico {
  /** Selección cruzada de la tabla: deja solo lo que coincide (filtra el gráfico). */
  filtro?: Readonly<Record<string, readonly string[]>> | null;
}

function pasa(el: ElementoGrafico, filtro: Readonly<Record<string, readonly string[]>> | null | undefined): boolean {
  if (filtro === null || filtro === undefined) return true;
  return el.dims.every((dim, i) => {
    const valores = filtro[dim];
    return valores === undefined || valores.length === 0 || valores.includes(el.ruta[i] ?? '');
  });
}

/** Arma las series del gráfico desde la matriz de la tabla. */
export function construirDatosGrafico(resultado: ResultadoPivot, config: ConfigPivot, opciones: OpcionesDatosGrafico = {}): DatosGrafico {
  const tipo = tipoDeGrafico(config);
  const indiceMedida = Math.min(config.grafico.medida, resultado.medidas.length - 1);
  const medida = resultado.medidas[indiceMedida] ?? resultado.medidas[0];
  if (medida === undefined) throw new Error('La tabla no tiene medidas');

  const filasDato = resultado.filas.filter((f) => f.tipo === 'dato' || f.tipo === 'colapsada' || (f.tipo === 'total' && resultado.filasDim.length === 0));
  const columnasDato = resultado.columnas
    .map((c, indice) => ({ c, indice }))
    .filter(({ c }) => !c.total && c.medida === indiceMedida);

  const elementosFila: ElementoGrafico[] = filasDato.map((f) => ({
    id: f.id,
    etiqueta: f.ruta.length === 0 ? 'Todas las filas' : unir(f.ruta),
    dims: resultado.filasDim.slice(0, f.ruta.length),
    ruta: f.ruta,
  }));
  const elementosColumna: ElementoGrafico[] = columnasDato.map(({ c }) => ({
    id: c.id,
    etiqueta: c.ruta.length === 0 ? medida.etiqueta : unir(c.ruta),
    dims: resultado.columnasDim,
    ruta: c.ruta,
  }));

  // Con una dimensión temporal solo en las columnas, el tiempo va en el eje: se traspone.
  const tiempoEnColumnas = resultado.columnasDim.some((d) => esTemporal(config, d));
  const tiempoEnFilas = resultado.filasDim.some((d) => esTemporal(config, d));
  const transpuesto = tipo === 'lineas' && tiempoEnColumnas && !tiempoEnFilas && resultado.columnasDim.length > 0;

  const valorDe = (f: number, c: number): number | null => {
    const fila = filasDato[f];
    const columna = columnasDato[c];
    return fila === undefined || columna === undefined ? null : (fila.celdas[columna.indice] ?? null);
  };

  const categoriasTodas = transpuesto ? elementosColumna : elementosFila;
  const seriesTodas = transpuesto ? elementosFila : elementosColumna;
  const categorias = categoriasTodas.filter((e) => pasa(e, opciones.filtro));
  const seriesPosibles = seriesTodas.filter((e) => pasa(e, opciones.filtro));

  const elegidas = config.grafico.series.length > 0 ? seriesPosibles.filter((s) => config.grafico.series.includes(s.etiqueta)) : [];
  const visibles = (elegidas.length > 0 ? elegidas : seriesPosibles).slice(0, LIMITE_SERIES);

  const indiceDe = (lista: readonly ElementoGrafico[], el: ElementoGrafico): number => lista.findIndex((x) => x.id === el.id);
  const series: SerieGrafico[] = visibles.map((s) => ({
    ...s,
    valores: categorias.map((cat) => {
      const f = transpuesto ? indiceDe(elementosFila, s) : indiceDe(elementosFila, cat);
      const c = transpuesto ? indiceDe(elementosColumna, cat) : indiceDe(elementosColumna, s);
      return valorDe(f, c);
    }),
  }));

  return {
    tipo,
    medida,
    categorias,
    series,
    todasLasSeries: seriesPosibles,
    ocultas: Math.max(seriesPosibles.length - visibles.length, 0),
    transpuesto,
    vacio: categorias.length === 0 || series.length === 0,
  };
}

const SIMBOLOS = ['circle', 'rect', 'triangle', 'diamond', 'roundRect', 'pin', 'arrow'] as const;

/** Opción de ECharts de barras, barras apiladas o líneas. Para el mapa de calor ver `opcionMapaDeCalor`. */
export function opcionBarrasOLineas(datos: DatosGrafico, formato: (v: number) => string): Record<string, unknown> {
  const apilado = datos.tipo === 'apiladas';
  return {
    animation: false,
    tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => (typeof v === 'number' ? formato(v) : '—') },
    legend: { show: datos.series.length > 1, type: 'scroll', top: 0 },
    grid: { left: 48, right: 16, top: datos.series.length > 1 ? 40 : 16, bottom: 56, containLabel: true },
    xAxis: { type: 'category', data: datos.categorias.map((c) => c.etiqueta), axisLabel: { interval: 0, rotate: datos.categorias.length > 6 ? 30 : 0 } },
    yAxis: { type: 'value', name: datos.medida.etiqueta, nameLocation: 'end' },
    series: datos.series.map((s, i) => ({
      name: s.etiqueta,
      type: datos.tipo === 'lineas' ? 'line' : 'bar',
      ...(apilado ? { stack: 'total' } : {}),
      ...(datos.tipo === 'lineas' ? { symbol: SIMBOLOS[i % SIMBOLOS.length], symbolSize: 8 } : {}),
      data: s.valores,
    })),
  };
}

/** Opción de ECharts de un mapa de calor (se usa para la imagen PNG; en pantalla va `MapaDeCalor`). */
export function opcionMapaDeCalor(datos: DatosGrafico, escala: readonly string[]): Record<string, unknown> {
  const valores: number[] = [];
  const celdas: [number, number, number | string][] = [];
  datos.series.forEach((s, x) => {
    s.valores.forEach((v, y) => {
      if (v !== null) valores.push(v);
      celdas.push([x, y, v ?? '-']);
    });
  });
  return {
    animation: false,
    tooltip: { position: 'top' },
    grid: { left: 48, right: 16, top: 16, bottom: 72, containLabel: true },
    xAxis: { type: 'category', data: datos.series.map((s) => s.etiqueta), splitArea: { show: true } },
    yAxis: { type: 'category', data: datos.categorias.map((c) => c.etiqueta), splitArea: { show: true } },
    visualMap: {
      min: valores.length === 0 ? 0 : Math.min(...valores),
      max: valores.length === 0 ? 1 : Math.max(...valores),
      calculable: false,
      orient: 'horizontal',
      left: 'center',
      bottom: 8,
      inRange: { color: [...escala] },
    },
    series: [{ type: 'heatmap', data: celdas, label: { show: true } }],
  };
}
