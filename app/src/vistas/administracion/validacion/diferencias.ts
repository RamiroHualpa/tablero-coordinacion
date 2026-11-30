/** Diferencias línea a línea entre dos textos (para el conflicto de edición y la copia desde otro dictado). */

export interface LineaDeDiferencia {
  tipo: 'igual' | 'quita' | 'agrega';
  texto: string;
}

/** Mayor subsecuencia común por programación dinámica; basta para documentos de unos cientos de líneas. */
export function diferenciasLineaALinea(antes: string, despues: string): LineaDeDiferencia[] {
  const a = antes === '' ? [] : antes.split('\n');
  const b = despues === '' ? [] : despues.split('\n');
  const n = a.length;
  const m = b.length;
  const tabla: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      const fila = tabla[i];
      const siguiente = tabla[i + 1];
      if (fila === undefined || siguiente === undefined) continue;
      fila[j] = a[i] === b[j] ? (siguiente[j + 1] ?? 0) + 1 : Math.max(siguiente[j] ?? 0, fila[j + 1] ?? 0);
    }
  }
  const salida: LineaDeDiferencia[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      salida.push({ tipo: 'igual', texto: a[i] ?? '' });
      i += 1;
      j += 1;
    } else if ((tabla[i + 1]?.[j] ?? 0) >= (tabla[i]?.[j + 1] ?? 0)) {
      salida.push({ tipo: 'quita', texto: a[i] ?? '' });
      i += 1;
    } else {
      salida.push({ tipo: 'agrega', texto: b[j] ?? '' });
      j += 1;
    }
  }
  while (i < n) salida.push({ tipo: 'quita', texto: a[i++] ?? '' });
  while (j < m) salida.push({ tipo: 'agrega', texto: b[j++] ?? '' });
  return salida;
}

/** `true` si hay alguna línea distinta. */
export function hayDiferencias(lineas: readonly LineaDeDiferencia[]): boolean {
  return lineas.some((l) => l.tipo !== 'igual');
}
