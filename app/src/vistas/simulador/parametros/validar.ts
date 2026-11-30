/**
 * Validación de las reglas simuladas: JSON Schema del change 6 (`contrato/reglas/reglas.schema.json`, con
 * ajv) y `validarReglas` con el catálogo simulado. Los pesos que no suman 1 no invalidan el resto: bloquean
 * solo la nota final. Las claves desconocidas y los criterios que faltan son tolerables (el evaluador los
 * trata como «no cumple») y se informan como avisos.
 */

import Ajv2020 from 'ajv/dist/2020';
import type { ValidateFunction } from 'ajv/dist/2020';

import { soloErrores, validarReglas } from '../../../reglas';
import type { ActividadCatalogo, Hallazgo } from '../../../reglas';
import esquemaDeReglas from '../../../../../contrato/reglas/reglas.schema.json';

const TOLERABLES = new Set(['clave_desconocida', 'sin_criterio_de_aprobacion', 'nota_min_sobre_escala']);

let validadorEsquema: ValidateFunction | null = null;

function esquema(): ValidateFunction {
  validadorEsquema ??= new Ajv2020({ allErrors: true, strict: false }).compile(esquemaDeReglas);
  return validadorEsquema;
}

export interface ValidacionDeReglas {
  /** `ok`: se puede evaluar (con o sin avisos). `invalida`: errores de esquema o semánticos. */
  estado: 'ok' | 'invalida';
  /** Errores del JSON Schema, como `ruta: mensaje`. */
  erroresEsquema: string[];
  /** Errores semánticos que impiden evaluar. */
  errores: Hallazgo[];
  /** Avisos y errores tolerables. */
  avisos: Hallazgo[];
  /** Los pesos de `nota_final` no suman 1: se bloquea la nota final. */
  pesosNoSuman: boolean;
  /** Reglas para el evaluador: sin `nota_final` si los pesos no suman. `null` si son inválidas. */
  paraEvaluar: Record<string, unknown> | null;
}

export function validarSimulacion(reglas: unknown, catalogo: readonly ActividadCatalogo[]): ValidacionDeReglas {
  const validador = esquema();
  const cumple = validador(reglas);
  const erroresEsquema = cumple
    ? []
    : (validador.errors ?? []).map((e) => `${e.instancePath === '' ? '(raíz)' : e.instancePath}: ${e.message ?? 'no cumple el esquema'}`);
  const hallazgos = validarReglas(reglas, catalogo);
  const pesosNoSuman = hallazgos.some((h) => h.codigo === 'pesos_no_suman_uno');
  const errores = soloErrores(hallazgos).filter((h) => !TOLERABLES.has(h.codigo) && h.codigo !== 'pesos_no_suman_uno');
  const avisos = hallazgos.filter((h) => h.nivel === 'aviso' || TOLERABLES.has(h.codigo));
  if (errores.length > 0 || erroresEsquema.length > 0) {
    return { estado: 'invalida', erroresEsquema, errores, avisos, pesosNoSuman, paraEvaluar: null };
  }
  const documento = reglas as Record<string, unknown>;
  const paraEvaluar = pesosNoSuman ? Object.fromEntries(Object.entries(documento).filter(([k]) => k !== 'nota_final')) : documento;
  return { estado: 'ok', erroresEsquema, errores, avisos, pesosNoSuman, paraEvaluar };
}
