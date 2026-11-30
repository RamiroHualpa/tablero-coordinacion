/**
 * Módulo de cálculo de planificación (puro, sin React). Lo usan la vista Planificación y el Simulador.
 * Solo exporta agregados por comisión y total: no hay salidas por alumno.
 */

export { alcanceDeFecha, calcularDictado, cambiosEntreFechas, diferenciasContraLaPrimera, evaluarExigencia, exigenciaEfectiva } from './calcular';
export { CLAVES_ESCENARIO, RITMO_MANUAL_POR_DEFECTO, escenarioPorOmision, escribirEscenario, esFechaValida, fechaPorOmision, leerEscenario } from './escenario';
export { prepararDictado } from './preparar';
export { colasDeAlumno, distribucionPoissonBinomial } from './proyeccion';
export { estimarTasas } from './tasas';
export { exigenciaVigente } from './vigente';
export { MAXIMO_DE_FECHAS, MINIMO_DE_OBSERVACIONES } from './tipos';
export type * from './tipos';
