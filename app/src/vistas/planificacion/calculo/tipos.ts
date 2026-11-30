/**
 * Tipos del cálculo de planificación (módulo puro, sin React). Todo lo que sale de este módulo son
 * agregados por comisión y total: ninguna salida lleva probabilidades ni puntajes de personas.
 */

import type { ActividadCatalogo, Entrada } from '../../../reglas';
import type { FilasDetalle } from '../../../datos/tipos';

/** Cómo se cuenta un TP: solo corregido y aprobado, o también entregado pendiente de corrección. */
export type Criterio = 'aprobado' | 'aprobado_o_entregado';
/** Denominador del porcentaje. */
export type Base = 'matriculados' | 'activos';
/** Ventana de ritmo: últimas 4 semanas, últimas 2, todo el periodo o valores manuales. */
export type Ventana = '4s' | '2s' | 'todo' | 'manual';

export type Exigencia =
  | { tipo: 'cantidad'; n: number }
  | { tipo: 'claves'; claves: string[] };

/** Ritmo manual en fracciones de 0 a 1. */
export interface RitmoManual {
  aTiempo: number;
  tardia: number;
  aprobacion: number;
}

export interface Escenario {
  /** Código de la materia (por ejemplo `PROG1`); `null` = la primera disponible. */
  materia: string | null;
  /** De 1 a 3 fechas candidatas `AAAA-MM-DD`. */
  fechas: string[];
  /** `null` = la exigencia que traen las reglas del dictado o, si no se puede determinar, todos los TP. */
  exigencia: Exigencia | null;
  criterio: Criterio;
  base: Base;
  ventana: Ventana;
  manual: RitmoManual;
}

export const MAXIMO_DE_FECHAS = 3;
export const MINIMO_DE_OBSERVACIONES = 10;

// --- Entrada ------------------------------------------------------------------------------------

export interface EntradaDictado {
  dictado: { id: string; reglas: unknown };
  comisiones: readonly { id: string; nombre: string }[];
  filas: FilasDetalle;
  /** «Hoy» de la aplicación (para la frescura). */
  ahora: Date;
  umbralFrescuraDias: number;
}

// --- Preparación (interna) ------------------------------------------------------------------------

export type SegmentoAlumno = 'activo' | 'en_riesgo' | 'inactivo' | 'otro';

/** Cómo está una actividad para un alumno, según el evaluador de reglas. */
export type EstadoActividad = 'aprobada' | 'desaprobada' | 'pendiente' | 'borrador' | 'sin_entrega' | 'sin_criterio';

export interface ActividadPlan {
  clave: string;
  titulo: string;
  tipo: ActividadCatalogo['tipo'];
  /** Vencimiento ISO (o `null`). */
  vence: string | null;
  /** Día de calendario local del vencimiento. */
  dia: string | null;
  catalogo: ActividadCatalogo;
}

/** Datos de un alumno para el cálculo. Interno: no se exporta fuera del módulo. */
export interface AlumnoPlan {
  comision: number;
  segmento: SegmentoAlumno;
  enActivos: boolean;
  entrada: Entrada;
  estados: EstadoActividad[];
  /** Entrega a tiempo (`true`), tardía (`false`) o sin entrega (`null`), por actividad. */
  aTiempo: (boolean | null)[];
}

export interface ComisionPlan {
  id: string;
  nombre: string;
  ultimoCorte: string | null;
  excluida: MotivoExclusion | null;
}

export type MotivoExclusion = 'sin_datos' | 'desactualizada';

/**
 * Dictado listo para calcular. Es opaco para las vistas: tiene datos por alumno que no deben mostrarse.
 * Las funciones del módulo solo devuelven agregados.
 */
export interface DictadoPreparado {
  readonly dictadoId: string;
  readonly reglas: unknown;
  readonly comisiones: readonly ComisionPlan[];
  readonly actividades: readonly ActividadPlan[];
  readonly catalogo: readonly ActividadCatalogo[];
  readonly alumnos: readonly AlumnoPlan[];
  /** Mayor corte entre las comisiones (`null` si ninguna tiene datos). */
  readonly corte: string | null;
  readonly corteDia: string | null;
  /** Hay al menos un TP con clave (si no, el dictado está sin clasificar). */
  readonly hayTp: boolean;
  readonly entradasPendientesComoAprobadas: () => readonly Entrada[];
  readonly alumnosFuera: { sinClasificar: number };
}

// --- Tasas y supuestos ------------------------------------------------------------------------

export type FuenteTasa = 'segmento' | 'comision' | 'dictado' | 'manual' | 'sin_datos';

export interface Tasa {
  valor: number | null;
  fuente: FuenteTasa;
  observaciones: number;
}

export interface Tasas {
  aTiempo: Tasa;
  tardia: Tasa;
  aprobacion: Tasa;
}

export interface FilaSupuesto {
  comisionId: string;
  comision: string;
  segmento: SegmentoAlumno | 'todos';
  alumnos: number;
  tasas: Tasas;
}

export interface Supuestos {
  ventanaPedida: Ventana;
  ventanaUsada: Ventana | 'ninguna';
  /** Aviso cuando la ventana usada no es la pedida. */
  aviso: string | null;
  /** TP vencidos dentro de la ventana usada. */
  actividadesVentana: number;
  semanas: number;
  /** `true` si hay peor y mejor semana distintas para el rango. */
  hayRango: boolean;
  dictado: Tasas;
  filas: FilaSupuesto[];
}

// --- Resultados ---------------------------------------------------------------------------------

export interface Proyectado {
  /** Valor esperado sin redondear. */
  central: number;
  min: number;
  max: number;
}

export interface FilaComision {
  comisionId: string;
  nombre: string;
  /** Alumnos dentro de la base elegida (denominador). */
  base: number;
  /** Alumnos que quedan fuera por la base («activos»). */
  fuera: number;
  hoy: number;
  /** `hoy / base` en 0..1 (`null` sin alumnos). */
  hoyFraccion: number | null;
  proyectado: Proyectado | null;
  proyectadoFraccion: { central: number; min: number; max: number } | null;
  /** Habilitados hoy que dependen de entregas sin corregir (solo con el criterio «entregado»). */
  dependeDePendientes: boolean;
  sinCorregir: number;
  excluida: MotivoExclusion | null;
  ultimoCorte: string | null;
}

export interface TotalEscenario {
  comisiones: number;
  comisionesExcluidas: number;
  base: number;
  hoy: number;
  hoyFraccion: number | null;
  proyectado: Proyectado | null;
  proyectadoFraccion: { central: number; min: number; max: number } | null;
}

export type EstadoProyeccion =
  | 'ok'
  | 'fecha_anterior_al_corte'
  | 'sin_vencimientos'
  | 'sin_tasas'
  | 'sin_datos';

export interface CeldaTabla {
  hoy: number | null;
  proyectado: number | null;
  min: number | null;
  max: number | null;
}

export interface FilaTablaN {
  n: number;
  porComision: Record<string, CeldaTabla>;
  total: CeldaTabla;
}

export interface TablaCuantosTp {
  /** TP disponibles a la fecha (máximo de N). */
  disponibles: number;
  filas: FilaTablaN[];
}

export interface TpDeFecha {
  clave: string;
  titulo: string;
  vence: string | null;
  dia: string | null;
}

export interface ResultadoFecha {
  fecha: string;
  estado: EstadoProyeccion;
  tpDisponibles: TpDeFecha[];
  /** Claves pedidas que no existen o vencen después de la fecha (modo por claves). */
  clavesFueraDeFecha: string[];
  clavesDesconocidas: string[];
  /** Exigencia efectiva: cantidad N (o cantidad de claves). */
  exigenciaN: number;
  exigenciaSuperaDisponibles: boolean;
  filas: FilaComision[];
  total: TotalEscenario;
  tabla: TablaCuantosTp;
}

export interface ResultadoDictado {
  dictadoId: string;
  /** El dictado no tiene TP con tipo y clave: no se calcula nada. */
  sinClasificar: boolean;
  corte: string | null;
  base: Base;
  alumnosFueraDeBase: number;
  /** Alumnos sin clasificar del dictado (quedan fuera con la base «activos»). */
  alumnosSinClasificar: number;
  fechas: ResultadoFecha[];
  supuestos: Supuestos | null;
  /** Reglas vigentes: exigencia detectada. */
  vigente: ExigenciaVigente | null;
}

/** Exigencia que hoy piden las reglas del dictado, si se puede determinar. */
export interface ExigenciaVigente {
  condicionId: string;
  condicionNombre: string;
  n: number;
  claves: string[] | null;
}

/** Qué cambia entre una fecha y la anterior de la lista. */
export interface CambioEntreFechas {
  fecha: string;
  suma: TpDeFecha[];
  quita: TpDeFecha[];
}
