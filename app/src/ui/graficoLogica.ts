/** Opción de ECharts (objeto plano). */
export type OpcionGrafico = Record<string, unknown>;

/** Opacidad de los elementos no seleccionados. */
export const OPACIDAD_ATENUADA = 0.3;
const COLOR_BORDE_SELECCION = '#6d28d9';

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function categoriasDe(opcion: OpcionGrafico): string[] {
  for (const clave of ['xAxis', 'yAxis']) {
    const eje = opcion[clave];
    const ejes = Array.isArray(eje) ? (eje as unknown[]) : [eje];
    for (const unico of ejes) {
      if (esObjeto(unico) && Array.isArray(unico.data)) return (unico.data as unknown[]).map(String);
    }
  }
  return [];
}

function nombreDe(item: unknown, indice: number, categorias: readonly string[]): string | undefined {
  if (esObjeto(item) && (typeof item.name === 'string' || typeof item.name === 'number')) return String(item.name);
  const categoria = categorias[indice];
  if (categoria !== undefined) return categoria;
  if (Array.isArray(item) && item[0] !== undefined) return String(item[0]);
  return undefined;
}

/**
 * Atenúa los elementos no seleccionados (sin quitarlos) y resalta los seleccionados. Función pura:
 * con selección vacía devuelve la misma opción. El nombre de cada elemento es su `name` o la
 * categoría del eje en su posición.
 */
export function aplicarSeleccion(opcion: OpcionGrafico, seleccion: readonly string[]): OpcionGrafico {
  if (seleccion.length === 0) return opcion;
  const series = opcion.series;
  if (!Array.isArray(series)) return opcion;
  const categorias = categoriasDe(opcion);
  const nuevas = (series as unknown[]).map((serie) => {
    if (!esObjeto(serie) || !Array.isArray(serie.data) || serie.type === 'heatmap') return serie;
    const data = (serie.data as unknown[]).map((item, indice) => {
      const nombre = nombreDe(item, indice, categorias);
      if (nombre === undefined) return item;
      const elegido = seleccion.includes(nombre);
      const base = esObjeto(item) ? item : { value: item };
      const estiloPrevio = esObjeto(base.itemStyle) ? base.itemStyle : {};
      return {
        ...base,
        name: nombre,
        itemStyle: {
          ...estiloPrevio,
          opacity: elegido ? 1 : OPACIDAD_ATENUADA,
          ...(elegido ? { borderWidth: 2, borderColor: COLOR_BORDE_SELECCION } : {}),
        },
      };
    });
    return { ...serie, data };
  });
  return { ...opcion, series: nuevas };
}

export interface ColumnaEquivalente {
  id: string;
  titulo: string;
  /** La celda es un botón que alterna la selección de la dimensión con ese valor. */
  esDimension?: boolean;
  formato?: (valor: string | number | null) => string;
}

export type FilaEquivalente = Record<string, string | number | null>;

export interface TablaEquivalente {
  columnas: readonly ColumnaEquivalente[];
  filas: readonly FilaEquivalente[];
}
