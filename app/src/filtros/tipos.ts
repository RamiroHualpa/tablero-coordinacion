/**
 * Tipos de los filtros globales. Viven aparte para que `datos/consultas` los use sin depender de React.
 */

/** Claves de los filtros globales en la URL (`#/ruta?carrera=TUP&periodo=2026-2C`). */
export const CLAVES_FILTRO = [
  'carrera',
  'campus',
  'periodo',
  'materia',
  'comision',
  'docente',
  'tipo',
  'desde',
  'hasta',
] as const;
export type ClaveFiltro = (typeof CLAVES_FILTRO)[number];

/** Filtros de varios valores (los demás, `desde` y `hasta`, son una fecha `AAAA-MM-DD`). */
export const CLAVES_MULTIPLES = ['carrera', 'campus', 'periodo', 'materia', 'comision', 'docente', 'tipo'] as const;
export type ClaveMultiple = (typeof CLAVES_MULTIPLES)[number];

/**
 * Valores de los filtros ya validados contra el catálogo y el alcance:
 * `carrera` = código (`TUP`), `campus` = alias, `periodo` = código (`2026-2C`), `materia` = código,
 * `comision` = id de la comisión, `docente` = `moodle_user_id` del docente, `tipo` = tipo de actividad.
 */
export interface ValoresFiltros {
  carrera: string[];
  campus: string[];
  periodo: string[];
  materia: string[];
  comision: string[];
  docente: string[];
  tipo: string[];
  desde: string | null;
  hasta: string | null;
}

export const FILTROS_VACIOS: ValoresFiltros = {
  carrera: [],
  campus: [],
  periodo: [],
  materia: [],
  comision: [],
  docente: [],
  tipo: [],
  desde: null,
  hasta: null,
};

/**
 * Lo que necesitan las consultas de datos de los filtros activos. `useFiltros()` lo cumple
 * estructuralmente, así que se le pasa directo: `useIndicadores(useFiltros())`.
 */
export interface FiltrosDeDatos {
  /** Comisiones que cumplen todos los filtros de catálogo. */
  comisionIds: ReadonlySet<string>;
  /** Dictados de esas comisiones. */
  dictadoIds: ReadonlySet<string>;
  /** Carreras de esos dictados. */
  carreraIds: ReadonlySet<string>;
  /** `true` cuando hay algún filtro de catálogo activo (las comisiones son un subconjunto). */
  hayFiltros: boolean;
  desde: string | null;
  hasta: string | null;
  tipos: readonly string[];
}

export interface OpcionFiltro {
  valor: string;
  etiqueta: string;
}

export type OpcionesFiltros = Record<ClaveMultiple, OpcionFiltro[]>;

/** Valor del filtro que no existe en el catálogo o en el alcance y se ignoró. */
export interface FiltroDescartado {
  clave: ClaveFiltro;
  valor: string;
}
