/**
 * Guardado de `reglas` y `umbrales` del dictado con control de concurrencia optimista:
 * `update … where id = ? and actualizado_en = ?`. Si no afecta ninguna fila se vuelve a leer el dictado
 * para distinguir un conflicto (otra persona guardó antes) de un rechazo de permiso.
 * El cliente demo no guarda `actualizado_en`: allí la versión es `null` y el conflicto se detecta
 * comparando el campo contra lo leído antes de escribir.
 */

import type { ClienteDatos } from '../../../datos/cliente';
import type { Dictado } from '../../../datos/tipos';
import type { DictadoConVersion } from './consultas';
import { fallo, MENSAJE_SIN_PERMISO } from './errores';

export type CampoDeDictado = 'reglas' | 'umbrales';

export interface DictadoLeido {
  id: string;
  estado: Dictado['estado'];
  reglas: unknown;
  umbrales: Record<string, unknown>;
  /** `actualizado_en` leído; `null` si la fuente no lo trae (modo demo). */
  version: string | null;
}

export function aDictadoLeido(fila: DictadoConVersion): DictadoLeido {
  return {
    id: fila.id,
    estado: fila.estado,
    reglas: fila.reglas,
    umbrales: fila.umbrales,
    version: typeof fila.actualizado_en === 'string' ? fila.actualizado_en : null,
  };
}

export type ResultadoDeGuardado =
  | { ok: true; actual: DictadoLeido }
  | { ok: false; tipo: 'conflicto'; actual: DictadoLeido }
  | { ok: false; tipo: 'error'; mensaje: string; permiso: boolean };

async function releer(cliente: ClienteDatos, id: string): Promise<DictadoLeido | null | { error: string }> {
  const respuesta = await cliente.from('dictado').select('*').eq('id', id).maybeSingle();
  if (respuesta.error !== null) return { error: respuesta.error.message };
  return respuesta.data === null ? null : aDictadoLeido(respuesta.data);
}

const sinPermisoGuardado: ResultadoDeGuardado = { ok: false, tipo: 'error', mensaje: MENSAJE_SIN_PERMISO, permiso: true };

/** Guarda un campo del dictado si nadie lo cambió desde que se leyó (`base`). */
export async function guardarCampoDeDictado(
  cliente: ClienteDatos,
  base: DictadoLeido,
  campo: CampoDeDictado,
  valor: unknown,
): Promise<ResultadoDeGuardado> {
  if (base.version === null) {
    const actual = await releer(cliente, base.id);
    if (actual !== null && 'error' in actual) return { ok: false, tipo: 'error', mensaje: actual.error, permiso: false };
    if (actual === null) return sinPermisoGuardado;
    if (JSON.stringify(actual[campo]) !== JSON.stringify(base[campo])) return { ok: false, tipo: 'conflicto', actual };
  }
  let consulta = cliente.from('dictado').update({ [campo]: valor }).eq('id', base.id);
  if (base.version !== null) consulta = consulta.eq('actualizado_en', base.version);
  const respuesta = await consulta.select('*');
  if (respuesta.error !== null) {
    const f = fallo(respuesta.error, 'dictado');
    return { ok: false, tipo: 'error', mensaje: f.ok ? '' : f.mensaje, permiso: !f.ok && f.permiso };
  }
  const fila = respuesta.data?.[0];
  if (fila !== undefined) return { ok: true, actual: aDictadoLeido(fila) };

  const actual = await releer(cliente, base.id);
  if (actual === null) return sinPermisoGuardado;
  if ('error' in actual) return { ok: false, tipo: 'error', mensaje: actual.error, permiso: false };
  if (actual.version !== base.version) return { ok: false, tipo: 'conflicto', actual };
  return sinPermisoGuardado;
}
