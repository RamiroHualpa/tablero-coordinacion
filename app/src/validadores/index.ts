/**
 * Validadores JSON Schema precompilados (ver `codigo.ts`): se usan en lugar de `ajv.compile`, que la CSP
 * del sitio bloquea. Tienen la misma interfaz que una función de ajv: devuelven `true`/`false` y dejan los
 * errores en `.errors`.
 */

import validarReglasGenerado from './generados/reglas.js';
import validarPivotGenerado from './generados/pivot.js';

export type { ValidadorGenerado } from './generados/tipos';

/** `contrato/reglas/reglas.schema.json` (2020-12, `allErrors`). */
export const validarEsquemaDeReglas = validarReglasGenerado;

/** Definición de una vista del Explorador (`ConfigPivot`, versión 1). */
export const validarEsquemaDePivot = validarPivotGenerado;
