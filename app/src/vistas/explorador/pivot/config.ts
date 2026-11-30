/**
 * Configuración de la tabla dinámica. Es un único objeto serializable: es lo que se guarda en
 * `vista_guardada.definicion`, lo que se codifica en la URL (`c=`) y lo que valida el esquema. No contiene
 * datos, solo cómo mirarlos.
 */

import { camposDe, campoDe } from '../fuentes/campos';
import type { IdFuente } from '../fuentes/tipos';

/** Versión de la definición que escribe esta versión del Explorador. */
export const VERSION_CONFIG = 1;

export const LIMITE_FILAS = 3;
export const LIMITE_COLUMNAS = 2;
export const LIMITE_MEDIDAS = 3;
/** Máximo de filtros de la tabla (acota el tamaño de la definición y de la URL). */
export const LIMITE_FILTROS = 8;
/** Cantidad de filas de la fuente desde la que se pide confirmación antes de cargar. */
export const FILAS_ADVERTENCIA = 150_000;
/** Filas de la tabla que se dibujan como máximo (la exportación incluye todas). */
export const LIMITE_FILAS_EN_PANTALLA = 1500;
/** Celdas de tabla que se pueden exportar. */
export const CELDAS_MAXIMAS_EXPORTACION = 100_000;

export type TipoMedida = 'conteo' | 'distintos' | 'suma' | 'promedio' | 'mediana' | 'minimo' | 'maximo' | 'porcentaje';
export type BasePorcentaje = 'fila' | 'columna' | 'general';

export const TIPOS_DE_MEDIDA: readonly TipoMedida[] = [
  'conteo',
  'distintos',
  'suma',
  'promedio',
  'mediana',
  'minimo',
  'maximo',
  'porcentaje',
];

export const ETIQUETA_TIPO_MEDIDA: Record<TipoMedida, string> = {
  conteo: 'Conteo de filas',
  distintos: 'Conteo de alumnos distintos',
  suma: 'Suma',
  promedio: 'Promedio',
  mediana: 'Mediana',
  minimo: 'Mínimo',
  maximo: 'Máximo',
  porcentaje: 'Porcentaje',
};

export const ETIQUETA_BASE: Record<BasePorcentaje, string> = {
  fila: '% del total de fila',
  columna: '% del total de columna',
  general: '% del total general',
};

export interface MedidaConfig {
  tipo: TipoMedida;
  /** Campo numérico (obligatorio para suma, promedio, mediana, mínimo y máximo). */
  campo?: string;
  /** Base del porcentaje (por omisión, la fila). */
  base?: BasePorcentaje;
}

export interface FiltroValores {
  campo: string;
  tipo: 'valores';
  valores: string[];
}

export interface FiltroRango {
  campo: string;
  tipo: 'rango';
  desde: string | number | null;
  hasta: string | number | null;
}

export type FiltroConfig = FiltroValores | FiltroRango;

export interface OrdenConfig {
  por: 'etiqueta' | 'valor';
  direccion: 'asc' | 'desc';
  /** Medida cuyo valor ordena (índice en `medidas`). */
  medida: number;
  /** Columna cuyo valor ordena: su ruta separada por `›`; `null` es la columna de totales (o la única). */
  columna: string | null;
}

export type TipoGrafico = 'auto' | 'barras' | 'apiladas' | 'lineas' | 'calor';

export interface GraficoConfig {
  tipo: TipoGrafico;
  /** Medida que se grafica (índice en `medidas`). */
  medida: number;
  /** Series elegidas cuando hay más de 12 (vacío = las 12 primeras). */
  series: string[];
}

export interface OpcionesDePresentacion {
  decimales: number;
  /** `0-100` muestra «45,2 %»; `0-1` muestra «0,45». */
  porcentaje: '0-100' | '0-1';
}

/** Filtros globales del encabezado que la vista guarda (los valores pueden ser relativos: `@periodo_actual`). */
export interface FiltrosGlobalesGuardados {
  carrera: string[];
  campus: string[];
  periodo: string[];
  materia: string[];
  tipo: string[];
  desde: string | null;
  hasta: string | null;
}

export interface GlobalesGuardados {
  filtros: FiltrosGlobalesGuardados;
  /** Selección cruzada vigente, por dimensión. */
  seleccion: Record<string, string[]>;
}

export interface ConfigPivot {
  version: number;
  fuente: IdFuente;
  filas: string[];
  columnas: string[];
  medidas: MedidaConfig[];
  filtros: FiltroConfig[];
  orden: OrdenConfig;
  totales: { totales: boolean; subtotales: boolean };
  color: { activo: boolean; medida: number };
  grafico: GraficoConfig;
  opciones: OpcionesDePresentacion;
  /** Grupos de filas contraídos (ruta de etiquetas de cada uno). */
  colapsados: string[][];
  /** Filtros globales y selección que la vista fija al abrirse; `null` = toma los del encabezado. */
  globales: GlobalesGuardados | null;
}

export const SEPARADOR_RUTA = '›';

/** Valor relativo de un periodo: el vigente al momento de abrir la vista. */
export const PERIODO_ACTUAL = '@periodo_actual';

export function configVacia(fuente: IdFuente = 'resultados'): ConfigPivot {
  return {
    version: VERSION_CONFIG,
    fuente,
    filas: [],
    columnas: [],
    medidas: [{ tipo: 'conteo' }],
    filtros: [],
    orden: { por: 'etiqueta', direccion: 'asc', medida: 0, columna: null },
    totales: { totales: true, subtotales: false },
    color: { activo: false, medida: 0 },
    grafico: { tipo: 'auto', medida: 0, series: [] },
    opciones: { decimales: 1, porcentaje: '0-100' },
    colapsados: [],
    globales: null,
  };
}

/** ¿Se puede aplicar este tipo de medida a ese campo? (la opción no existe si no corresponde). */
export function medidaAplicable(tipo: TipoMedida, fuente: IdFuente, campoId: string | undefined): { ok: boolean; motivo?: string } {
  if (tipo === 'conteo' || tipo === 'porcentaje') return { ok: true };
  if (tipo === 'distintos') {
    return fuente === 'indicadores'
      ? { ok: false, motivo: 'La fuente de indicadores no tiene alumnos: solo se cuentan comisiones y fechas.' }
      : { ok: true };
  }
  if (campoId === undefined) return { ok: false, motivo: 'Elegí un campo numérico.' };
  const campo = campoDe(fuente, campoId);
  if (campo?.tipo !== 'numero') {
    return { ok: false, motivo: 'Esta medida necesita un campo numérico; las dimensiones de texto solo se pueden contar.' };
  }
  return { ok: true };
}

/** Nombre legible de una medida. */
export function etiquetaDeMedida(m: MedidaConfig, fuente: IdFuente): string {
  const campo = m.campo === undefined ? undefined : campoDe(fuente, m.campo);
  switch (m.tipo) {
    case 'conteo':
      return 'Conteo';
    case 'distintos':
      return 'Alumnos distintos';
    case 'porcentaje':
      return ETIQUETA_BASE[m.base ?? 'fila'];
    case 'promedio':
      if (campo?.fraccion === true && campo.etiquetaTasa !== undefined) return campo.etiquetaTasa;
      return `Promedio de ${campo?.etiqueta.toLowerCase() ?? '?'}`;
    default:
      return `${ETIQUETA_TIPO_MEDIDA[m.tipo]} de ${campo?.etiqueta.toLowerCase() ?? '?'}`;
  }
}

/** Plantilla de medida por omisión para un campo: promedio de los numéricos. */
export function medidaPorOmision(fuente: IdFuente, campoId: string): MedidaConfig {
  const campo = camposDe(fuente).find((c) => c.id === campoId);
  return campo?.tipo === 'numero' ? { tipo: 'promedio', campo: campoId } : { tipo: 'conteo' };
}

/** «30 sin nota excluidos»: cuántos valores nulos no entraron al cálculo de una medida. */
export function textoExcluidos(cantidad: number, campoEtiqueta: string): string {
  const nombre = campoEtiqueta.replace(/\s*\(.*\)\s*$/, '').toLocaleLowerCase('es');
  return `${String(cantidad)} sin ${nombre} excluidos`;
}
