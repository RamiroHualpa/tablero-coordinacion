/**
 * Tipos del motor de reglas académicas (lenguaje v1).
 *
 * Este paquete no importa nada fuera de `app/src/reglas/`: ni React, ni Supabase, ni paquetes de
 * `node_modules`. Así se puede mover a un paquete aparte moviendo la carpeta.
 */

export const TIPOS_DE_ACTIVIDAD = [
  'tp',
  'parcial',
  'recuperatorio',
  'tpi',
  'cierre_unidad',
  'cuestionario',
  'otro',
] as const;
export type TipoActividad = (typeof TIPOS_DE_ACTIVIDAD)[number];

/** Actividad del catálogo del dictado, con la `clave` semántica que usan las reglas. */
export interface ActividadCatalogo {
  clave: string;
  tipo: TipoActividad;
  incluida: boolean;
  obligatoria: boolean;
  /** Puntos máximos; en una escala de texto, la cantidad de valores. */
  nota_max: number | null;
  /** Mínimo para aprobar, en los mismos puntos que `nota`. */
  aprobacion_min: number | null;
  /** Etiquetas de escala que cuentan como aprobado (se comparan sin acentos ni mayúsculas). */
  aprobacion_etiquetas: readonly string[] | null;
  titulo?: string;
}

export type EntregaResultado = 'entregada' | 'borrador' | 'sin_entrega' | 'no_aplica';
export type CorreccionResultado = 'corregida' | 'pendiente' | 'no_aplica';

/** Resultado de un alumno en una actividad, tal como lo define el contrato. */
export interface Resultado {
  entrega: EntregaResultado;
  correccion: CorreccionResultado;
  nota: number | null;
  nota_texto: string | null;
}

/** Resultados de un alumno indexados por `clave`. Una clave ausente es «sin entrega». */
export type Entrada = Readonly<Record<string, Resultado | undefined>>;

// --- Lenguaje -----------------------------------------------------------------------------

export type Expr =
  | { todas: Expr[] }
  | { alguna: Expr[] }
  | { al_menos: [number, Expr[]] }
  | { no: Expr }
  | { aprobada: string }
  | { desaprobada: string }
  | { entregada: string }
  | { nota_min: [string, number] }
  | { cantidad_aprobadas: { tipo: TipoActividad; min: number } }
  | { condicion: string };

export interface Condicion {
  id: string;
  nombre: string;
  si: Expr;
}

export type Componente = string | { promedio: string[] };
export type Redondeo = 'ninguno' | 'medio_arriba' | 'arriba' | 'abajo';
export type Faltantes = 'invalida' | 'cero';

export interface NotaFinalReglas {
  ponderada: [Componente, number][];
  sobre?: number;
  redondeo?: Redondeo;
  faltantes?: Faltantes;
}

export interface Reglas {
  version: 1;
  condiciones: Condicion[];
  nota_final?: NotaFinalReglas;
  estado_final?: [string, string][];
}

// --- Validación ---------------------------------------------------------------------------

export type CodigoHallazgo =
  | 'version_no_soportada'
  | 'nodo_invalido'
  | 'operador_desconocido'
  | 'rango_invalido'
  | 'id_duplicado'
  | 'condicion_inexistente'
  | 'ciclo_de_condiciones'
  | 'clave_desconocida'
  | 'sin_criterio_de_aprobacion'
  | 'nota_min_sobre_escala'
  | 'pesos_no_suman_uno'
  | 'estado_final_invalido'
  | 'condicion_vacia'
  | 'al_menos_inalcanzable'
  | 'aprobacion_min_mayor_que_nota_max';

export interface Hallazgo {
  nivel: 'error' | 'aviso';
  codigo: CodigoHallazgo;
  /** Ruta al nodo, por ejemplo `condiciones[0].si.todas[1]`. */
  ruta: string;
  mensaje: string;
}

// --- Evaluación ---------------------------------------------------------------------------

export type Motivo =
  | 'sin_entrega'
  | 'borrador'
  | 'pendiente_de_correccion'
  | 'sin_nota'
  | 'nota_insuficiente'
  | 'sin_criterio'
  | 'condicion_no_cumplida';

export interface Faltante {
  clave: string;
  motivo: Motivo;
}

export interface EvaluacionCondicion {
  cumple: boolean;
  faltan: Faltante[];
  texto: string;
}

export interface EvaluacionNotaFinal {
  /** `null` cuando falta algún componente y `faltantes` es `invalida`. */
  valor: number | null;
  faltan: Faltante[];
}

export interface EvaluacionEstadoFinal {
  /** `null` cuando ningún par se cumple y no hay comodín. */
  etiqueta: string | null;
  /** Id de la condición que ganó (`*` para el comodín). */
  condicion: string | null;
}

export interface Evaluacion {
  condiciones: Record<string, EvaluacionCondicion>;
  /** `null` cuando las reglas no definen `nota_final`. */
  nota_final: EvaluacionNotaFinal | null;
  /** `null` cuando las reglas no definen `estado_final`. */
  estado_final: EvaluacionEstadoFinal | null;
}

export interface OpcionesEvaluacion {
  /**
   * Con `true`, las claves desconocidas, las actividades sin criterio de aprobación y `nota_min`
   * sobre escalas evalúan falso con motivo `sin_criterio` en lugar de lanzar `ReglasInvalidas`.
   */
  tolerante?: boolean;
}

export class ReglasInvalidas extends Error {
  readonly hallazgos: readonly Hallazgo[];

  constructor(hallazgos: readonly Hallazgo[]) {
    super(
      `Reglas inválidas: ${hallazgos.map((h) => `${h.codigo} en ${h.ruta === '' ? '(raíz)' : h.ruta}`).join('; ')}`,
    );
    this.name = 'ReglasInvalidas';
    this.hallazgos = hallazgos;
  }
}
