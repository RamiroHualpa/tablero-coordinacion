/**
 * Esquemas JSON del contrato, uno por versión mayor, y su compilación con ajv (draft 2020-12).
 *
 * El archivo de esquema es el mismo que lee el validador Python (`contrato/schema/`): acá se
 * importa directamente, sin copia.
 */

import Ajv2020 from 'ajv/dist/2020';
import type { ErrorObject, ValidateFunction } from 'ajv/dist/2020';

import esquemaV1 from '../schema/seguimiento.snapshot.v1.schema.json';

/**
 * Versión mayor -> menor máxima que este receptor conoce (acepta 1.0.x, rechaza 1.1.0).
 * Cuando exista una mayor nueva, el receptor acepta las dos durante un periodo académico.
 */
export const VERSIONES_SOPORTADAS: Readonly<Record<number, number>> = { 1: 0 };

/** Esquemas publicados por versión mayor. */
export const ESQUEMAS: Readonly<Record<number, object>> = { 1: esquemaV1 };

export function versionesSoportadasTexto(): string {
  return Object.entries(VERSIONES_SOPORTADAS)
    .map(([mayor, menor]) => `${mayor}.${String(menor)}.x o anterior`)
    .join(', ');
}

const compilados = new Map<number, ValidateFunction>();

/** Función de validación (compilada una sola vez) del esquema de una versión mayor. */
export function validadorDeEsquema(mayor: number): ValidateFunction {
  const existente = compilados.get(mayor);
  if (existente !== undefined) return existente;
  const esquema = ESQUEMAS[mayor];
  if (esquema === undefined) throw new RangeError(`No hay esquema para la versión mayor ${String(mayor)}`);
  const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
  ajv.addKeyword('x-version-esquema');
  const validar = ajv.compile(esquema);
  compilados.set(mayor, validar);
  return validar;
}

export type ErrorDeEsquema = ErrorObject;
