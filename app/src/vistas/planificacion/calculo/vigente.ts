/**
 * Exigencia de TP que hoy piden las reglas del dictado, si se puede determinar mirando la condición de
 * habilitación. Es solo informativa (marca la fila vigente de la tabla); no interpreta el lenguaje: solo
 * reconoce dos formas simples.
 */

import type { ActividadCatalogo } from '../../../reglas';
import type { ExigenciaVigente } from './tipos';

type Objeto = Record<string, unknown>;

const esObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);

/** ¿La expresión es solo «cantidad de TP» o «todas estas actividades TP»? */
function leerExpresion(expr: unknown, tps: ReadonlySet<string>): { n: number; claves: string[] | null } | null {
  if (!esObjeto(expr)) return null;
  const cantidad = expr.cantidad_aprobadas;
  if (esObjeto(cantidad) && cantidad.tipo === 'tp' && typeof cantidad.min === 'number') return { n: cantidad.min, claves: null };
  const todas = expr.todas;
  if (Array.isArray(todas) && todas.length > 0) {
    const claves: string[] = [];
    for (const hijo of todas as unknown[]) {
      if (!esObjeto(hijo) || typeof hijo.aprobada !== 'string' || !tps.has(hijo.aprobada)) return null;
      claves.push(hijo.aprobada);
    }
    return { n: claves.length, claves };
  }
  // Una sola condición de cantidad dentro de `todas` con otros requisitos no es una exigencia «pura».
  return null;
}

/**
 * Busca la condición de habilitación: primero las que se llaman «habilitado/habilitación/regular» y,
 * si ninguna tiene una forma reconocible, la primera condición que sí la tenga.
 */
export function exigenciaVigente(reglas: unknown, catalogo: readonly ActividadCatalogo[]): ExigenciaVigente | null {
  if (!esObjeto(reglas) || !Array.isArray(reglas.condiciones)) return null;
  const tps = new Set(catalogo.filter((c) => c.tipo === 'tp').map((c) => c.clave));
  const candidatas: ExigenciaVigente[] = [];
  for (const condicion of reglas.condiciones as unknown[]) {
    if (!esObjeto(condicion) || typeof condicion.id !== 'string') continue;
    const leida = leerExpresion(condicion.si, tps);
    if (leida === null) continue;
    candidatas.push({
      condicionId: condicion.id,
      condicionNombre: typeof condicion.nombre === 'string' ? condicion.nombre : condicion.id,
      n: leida.n,
      claves: leida.claves,
    });
  }
  const porNombre = candidatas.find((c) => /habilit|regular/iu.test(`${c.condicionId} ${c.condicionNombre}`));
  return porNombre ?? candidatas[0] ?? null;
}
