/** Valor posible de una dimensión (categoría). Las fechas u objetos se convierten a texto. */
export type Categoria = string | number | boolean | null;

/** Fila genérica de entrada: un objeto plano. */
export type Fila = Readonly<Record<string, unknown>>;

export type TipoMedida =
  | 'conteo'
  | 'suma'
  | 'promedio'
  | 'mediana'
  | 'minimo'
  | 'maximo'
  | 'porcentaje';

/**
 * Medida incluida. `campo` es la columna numérica; sin `campo`, `conteo` cuenta filas
 * y `porcentaje` es la participación de filas sobre el grupo padre.
 * `donde` descarta filas antes de medir (tanto en el grupo como en su padre).
 */
export interface MedidaIncluida<F extends object = Fila> {
  readonly tipo: TipoMedida;
  /** Nombre de la clave en `valores`; por defecto `tipo` o `tipo_campo`. */
  readonly nombre?: string;
  readonly campo?: string;
  readonly donde?: (fila: F) => boolean;
}

/** Medida personalizada: recibe las filas del grupo y devuelve un número o `null` (sin dato). */
export interface MedidaPersonalizada<F extends object = Fila> {
  readonly nombre: string;
  reducir(filas: readonly F[]): number | null;
}

export type Medida<F extends object = Fila> = MedidaIncluida<F> | MedidaPersonalizada<F>;

export interface ConsultaAgrupar<F extends object = Fila> {
  /** Una o más dimensiones; `[]` calcula un único grupo con todas las filas. */
  readonly por: string | readonly string[];
  readonly medidas: readonly Medida<F>[];
}

export interface FilaAgrupada {
  /** Valor de cada dimensión de `por` para este grupo. */
  readonly clave: Readonly<Record<string, Categoria>>;
  /** Valor de cada medida; `null` = sin dato. */
  readonly valores: Readonly<Record<string, number | null>>;
  /** Cantidad de filas del grupo (antes de aplicar `donde` o descartar nulos). */
  readonly filas: number;
}

export interface ResultadoAgrupar {
  readonly filas: readonly FilaAgrupada[];
  /** Por medida: filas cuyo valor era nulo o no numérico y no entraron al cálculo. */
  readonly descartadas: Readonly<Record<string, number>>;
  /** Filas que tenía el conjunto filtrado al agrupar. */
  readonly filasEntrada: number;
}

/** Predicado por dimensión: la fila pasa si su categoría está en `en`. */
export interface PredicadoDimension {
  readonly dimension: string;
  readonly en: readonly Categoria[];
}

export type Predicado<F extends object = Fila> = ((fila: F) => boolean) | PredicadoDimension;

export interface OpcionesConjunto<F extends object = Fila> {
  /** Dimensiones derivadas (calculadas desde la fila); tienen prioridad sobre la columna del mismo nombre. */
  readonly dimensiones?: Readonly<Record<string, (fila: F) => unknown>>;
}
