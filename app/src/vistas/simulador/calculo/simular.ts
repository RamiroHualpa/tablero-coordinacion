/**
 * Simulación de condiciones: clona las reglas, aplica los cambios, valida, evalúa con el mismo
 * evaluador y calcula el delta. Es una función pura sobre datos ya cargados: no hay red ni escritura.
 */

import type { DictadoPreparado } from '../../planificacion/calculo';
import { aplicarActividades, aplicarCambios, cambio } from '../parametros/aplicar';
import type { Cambios } from '../parametros/aplicar';
import { extraerParametros } from '../parametros/extraer';
import type { NoEditable, Parametro } from '../parametros/extraer';
import { validarSimulacion } from '../parametros/validar';
import type { ValidacionDeReglas } from '../parametros/validar';
import { calcularDelta } from './delta';
import type { DeltaCompleto } from './delta';

export interface Simulacion {
  estado: 'ok' | 'vigentes_invalidas' | 'simuladas_invalidas';
  parametros: Parametro[];
  noEditables: NoEditable[];
  vigente: ValidacionDeReglas;
  simulada: ValidacionDeReglas;
  /** Reglas simuladas completas (con los pesos tal como quedaron), listas para copiar. */
  reglasSimuladas: unknown;
  delta: DeltaCompleto | null;
  /** Parámetros cuyo valor simulado difiere del vigente. */
  cambiados: Parametro[];
}

/** Extrae los parámetros de unas reglas (por ejemplo, para armar el panel antes de simular). */
export function parametrosDe(prep: DictadoPreparado, reglas: unknown): { parametros: Parametro[]; noEditables: NoEditable[] } {
  return extraerParametros(reglas, prep.catalogo);
}

/** Simula `cambios` sobre `reglasVigentes` para el dictado preparado. */
export function simular(prep: DictadoPreparado, reglasVigentes: unknown, cambios: Cambios): Simulacion {
  const { parametros, noEditables } = extraerParametros(reglasVigentes, prep.catalogo);
  const reglasSimuladas = aplicarCambios(reglasVigentes, parametros, cambios);
  const catalogoSimulado = aplicarActividades(prep.catalogo, parametros, cambios);
  const vigente = validarSimulacion(reglasVigentes, prep.catalogo);
  const simulada = validarSimulacion(reglasSimuladas, catalogoSimulado);
  const cambiados = parametros.filter((p) => cambio(p, cambios));
  const base = { parametros, noEditables, vigente, simulada, reglasSimuladas, cambiados };
  if (vigente.paraEvaluar === null) return { ...base, estado: 'vigentes_invalidas', delta: null };
  if (simulada.paraEvaluar === null) return { ...base, estado: 'simuladas_invalidas', delta: null };
  const delta = calcularDelta(
    prep,
    { reglas: vigente.paraEvaluar, catalogo: prep.catalogo },
    { reglas: simulada.paraEvaluar, catalogo: catalogoSimulado },
  );
  return { ...base, estado: 'ok', delta };
}
