/** Lectura de un elemento que debe existir (el repo usa `noUncheckedIndexedAccess` y prohíbe `!`). */
export function en<T>(arreglo: ArrayLike<T>, indice: number): T {
  const valor = arreglo[indice];
  if (valor === undefined) throw new Error(`Posición ${String(indice)} fuera de rango`);
  return valor;
}

/** Lectura de una clave de `Map` que debe existir. */
export function pedir<K, V>(mapa: ReadonlyMap<K, V>, clave: K): V {
  const valor = mapa.get(clave);
  if (valor === undefined) throw new Error('Clave inexistente');
  return valor;
}
