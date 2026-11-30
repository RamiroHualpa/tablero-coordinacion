/**
 * Motor de reglas académicas v1.
 *
 * Paquete puro: no importa React, Supabase ni ningún paquete de `node_modules`.
 */

export { evaluar, evaluarPreparadas, evaluarVarios } from './evaluar';
export { prepararReglas } from './preparar';
export type { ReglasPreparadas } from './preparar';
export {
  CODIGOS_DE_AVISO,
  CODIGOS_DE_ERROR,
  OPERADORES,
  soloErrores,
  validarReglas,
} from './validar';
export { ReglasInvalidas, TIPOS_DE_ACTIVIDAD } from './tipos';
export type {
  ActividadCatalogo,
  CodigoHallazgo,
  Componente,
  Condicion,
  Entrada,
  Evaluacion,
  EvaluacionCondicion,
  EvaluacionEstadoFinal,
  EvaluacionNotaFinal,
  Expr,
  Faltante,
  Hallazgo,
  Motivo,
  NotaFinalReglas,
  OpcionesEvaluacion,
  Reglas,
  Resultado,
  TipoActividad,
} from './tipos';
