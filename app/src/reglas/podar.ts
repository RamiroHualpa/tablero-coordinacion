/** Poda de actividades no incluidas: la forma en que el simulador responde «¿y si no pedimos TP5?». */

import type { ActividadCatalogo, Expr } from './tipos';

/** Claves de las actividades del catálogo con `incluida = false`. */
export function clavesExcluidas(catalogo: readonly ActividadCatalogo[]): Set<string> {
  const excluidas = new Set<string>();
  for (const actividad of catalogo) {
    if (!actividad.incluida) excluidas.add(actividad.clave);
  }
  return excluidas;
}

/**
 * Quita del árbol los nodos que se refieren a actividades excluidas.
 *
 * - `todas`, `alguna` y `al_menos` descartan los operandos podados (`n` no cambia).
 * - Un `no` cuyo operando se descartó también se descarta.
 * - Devuelve `null` cuando se descarta el nodo entero.
 * - Una lista que queda vacía se conserva: vacía, `todas` es verdadera y `alguna` y `al_menos`
 *   son falsas.
 */
export function podar(expr: Expr, excluidas: ReadonlySet<string>): Expr | null {
  if ('todas' in expr) return { todas: podarLista(expr.todas, excluidas) };
  if ('alguna' in expr) return { alguna: podarLista(expr.alguna, excluidas) };
  if ('al_menos' in expr) return { al_menos: [expr.al_menos[0], podarLista(expr.al_menos[1], excluidas)] };
  if ('no' in expr) {
    const operando = podar(expr.no, excluidas);
    return operando === null ? null : { no: operando };
  }
  if ('aprobada' in expr) return excluidas.has(expr.aprobada) ? null : expr;
  if ('desaprobada' in expr) return excluidas.has(expr.desaprobada) ? null : expr;
  if ('entregada' in expr) return excluidas.has(expr.entregada) ? null : expr;
  if ('nota_min' in expr) return excluidas.has(expr.nota_min[0]) ? null : expr;
  return expr;
}

function podarLista(lista: readonly Expr[], excluidas: ReadonlySet<string>): Expr[] {
  const resultado: Expr[] = [];
  for (const hijo of lista) {
    const podado = podar(hijo, excluidas);
    if (podado !== null) resultado.push(podado);
  }
  return resultado;
}

/** `true` si, tras la poda, la condición no exige nada (raíz descartada o lista raíz vacía). */
export function raizVacia(podada: Expr | null): boolean {
  if (podada === null) return true;
  if ('todas' in podada) return podada.todas.length === 0;
  if ('alguna' in podada) return podada.alguna.length === 0;
  if ('al_menos' in podada) return podada.al_menos[1].length === 0;
  return false;
}
