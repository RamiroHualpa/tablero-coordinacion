/**
 * Tipos de las fuentes de datos del Explorador. Una fuente es una tabla plana (una fila por inscripción y
 * actividad, por inscripción o por comisión y fecha) con campos que son dimensiones (se agrupan) o medidas
 * (se resumen). Ninguna fuente tiene campos que identifiquen a una persona.
 */

export type IdFuente = 'resultados' | 'alumnos' | 'indicadores';

export const FUENTES: readonly IdFuente[] = ['resultados', 'alumnos', 'indicadores'];

export const ETIQUETA_FUENTE: Record<IdFuente, string> = {
  resultados: 'Resultados (por alumno y actividad)',
  alumnos: 'Alumnos (estado por inscripción)',
  indicadores: 'Indicadores (serie por comisión)',
};

export const DESCRIPCION_FUENTE: Record<IdFuente, string> = {
  resultados: 'Una fila por inscripción y actividad incluida. Sin nombres ni identificadores de alumnos.',
  alumnos: 'Una fila por inscripción, con su estado actual y sus entregas y accesos. Sin nombres ni identificadores.',
  indicadores: 'Una fila por comisión y fecha de corte, con los indicadores ya calculados.',
};

export type TipoCampo = 'texto' | 'numero' | 'fecha';
export type RolCampo = 'dimension' | 'medida';

export interface CampoDeFuente {
  id: string;
  etiqueta: string;
  tipo: TipoCampo;
  rol: RolCampo;
  /**
   * Medida cuyos valores son 0/1 o una fracción entre 0 y 1: su promedio, mediana, mínimo y máximo se
   * muestran como porcentaje (0–100) y su suma como cantidad.
   */
  fraccion?: boolean;
  /** Nombre de la medida cuando se promedia un campo `fraccion` (por ejemplo «% entregadas»). */
  etiquetaTasa?: string;
  /** Los valores son enteros: mínimo, máximo y suma se muestran sin decimales. */
  entero?: boolean;
  /** Dimensión de tiempo (semana, mes, fecha): el gráfico sugerido es de líneas. */
  temporal?: boolean;
  /** Orden fijo de las categorías (si falta, orden alfabético natural). */
  orden?: readonly string[];
  descripcion?: string;
}

/** Valor de una dimensión cuando el dato falta: nunca hay dimensiones nulas. */
export const SIN_DATO = '(sin dato)';

/**
 * Fila plana de una fuente. Las dimensiones son siempre texto; las medidas, número o `null`. La clave
 * interna `_k` es un número de inscripción (o de comisión) que solo sirve para «alumnos distintos»: nunca
 * sale del módulo ni se exporta.
 */
export type FilaPlana = Record<string, string | number | null>;

/** Clave interna de la fila (índice numérico de inscripción); no identifica a nadie fuera del módulo. */
export const CLAVE_INTERNA = '_k';

export interface FuentePlana {
  id: IdFuente;
  filas: FilaPlana[];
  /** Último corte de cada dictado incluido (ISO), para las notas de exportación. */
  cortes: string[];
  /** Comisiones que aportaron al menos una fila. */
  comisionesConDatos: Set<string>;
  /** Categorías de cada dimensión, en orden de presentación (para los filtros). */
  categorias: Record<string, string[]>;
}
