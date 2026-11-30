/** Validación de un snapshot: versión, esquema y coherencia, en ese orden. */

import { canonicoAcotado } from './canonico';
import { verificar } from './coherencia';
import { resultado } from './errores';
import type { ErrorValidacion, ResultadoValidacion } from './errores';
import { VERSIONES_SOPORTADAS, validadorDeEsquema, versionesSoportadasTexto } from './esquema';
import type { SeguimientoSnapshot } from './tipos.generado';

const VERSION = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function faseVersion(documento: Record<string, unknown>): { mayor: number } | { errores: ErrorValidacion[] } {
  const version = documento.version;
  const coincidencia = typeof version === 'string' ? VERSION.exec(version) : null;
  if (coincidencia === null) {
    return {
      errores: [
        {
          codigo: 'VERSION_NO_SOPORTADA',
          ruta: '/version',
          mensaje: `La versión ${JSON.stringify(version)} no tiene la forma MAYOR.MENOR.PARCHE. Versiones soportadas: ${versionesSoportadasTexto()}.`,
        },
      ],
    };
  }
  const mayor = Number(coincidencia[1]);
  const menor = Number(coincidencia[2]);
  const menorMaxima = VERSIONES_SOPORTADAS[mayor];
  if (menorMaxima === undefined || menor > menorMaxima) {
    return {
      errores: [
        {
          codigo: 'VERSION_NO_SOPORTADA',
          ruta: '/version',
          mensaje: `La versión ${String(version)} no está soportada. Versiones soportadas: ${versionesSoportadasTexto()}.`,
        },
      ],
    };
  }
  return { mayor };
}

function faseEsquema(mayor: number, documento: unknown): ErrorValidacion[] {
  const validarEsquema = validadorDeEsquema(mayor);
  if (validarEsquema(documento)) return [];
  const errores = (validarEsquema.errors ?? []).map(
    (e): ErrorValidacion => ({
      codigo: 'ESQUEMA',
      ruta: e.instancePath,
      mensaje: e.message ?? e.keyword,
      keyword: e.keyword,
    }),
  );
  return errores.sort(
    (a, b) =>
      Number(a.ruta > b.ruta) - Number(a.ruta < b.ruta) ||
      Number((a.keyword ?? '') > (b.keyword ?? '')) - Number((a.keyword ?? '') < (b.keyword ?? '')),
  );
}

/**
 * Valida un documento ya parseado. Es asíncrona porque el hash se verifica con Web Crypto.
 *
 * Fases: versión, tamaño (guarda de costo: un JSON canónico de más de 5 MiB se rechaza solo con
 * `SNAPSHOT_DEMASIADO_GRANDE`), esquema y coherencia; la coherencia solo corre sin errores de esquema.
 */
export async function validar(documento: unknown): Promise<ResultadoValidacion> {
  let mayor: number;
  let canonico: string | null = null;
  if (esObjeto(documento)) {
    const version = faseVersion(documento);
    if ('errores' in version) return resultado(version.errores);
    mayor = version.mayor;
    const medida = canonicoAcotado(documento);
    if (medida.excede) {
      return resultado([
        {
          codigo: 'SNAPSHOT_DEMASIADO_GRANDE',
          ruta: '',
          mensaje: 'El JSON canónico supera 5 MiB; no se analiza el resto del documento.',
        },
      ]);
    }
    canonico = medida.canonico;
  } else {
    mayor = Math.max(...Object.keys(VERSIONES_SOPORTADAS).map(Number));
  }
  const errores = faseEsquema(mayor, documento);
  if (errores.length > 0) return resultado(errores);
  return resultado(await verificar(documento as SeguimientoSnapshot, canonico));
}

/** Parsea y valida un texto JSON; si no es JSON devuelve un único error `JSON_INVALIDO`. */
export async function validarTexto(texto: string): Promise<ResultadoValidacion> {
  let documento: unknown;
  try {
    documento = JSON.parse(texto);
  } catch (causa) {
    const detalle = causa instanceof Error ? causa.message : String(causa);
    return resultado([
      { codigo: 'JSON_INVALIDO', ruta: '', mensaje: `El texto no es JSON válido: ${detalle}` },
    ]);
  }
  return validar(documento);
}
