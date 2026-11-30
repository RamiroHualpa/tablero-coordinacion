/** Utilidades numéricas y de texto del motor de reglas. */

/** Tolerancia de las comparaciones numéricas (inclusivas). */
export const TOLERANCIA = 1e-9;

/**
 * Memoria de textos ya normalizados: en una comisión las etiquetas se repiten miles de veces.
 * Es solo un acelerador (el resultado no depende de ella) y se vacía al llegar al tope.
 */
const MEMORIA_DE_TEXTOS = new Map<string, string>();
const TOPE_DE_MEMORIA = 2000;

/** Texto de una etiqueta de escala: minúsculas, sin acentos y con los espacios colapsados. */
export function normalizarTexto(texto: string): string {
  const memorizado = MEMORIA_DE_TEXTOS.get(texto);
  if (memorizado !== undefined) return memorizado;
  const normalizado = texto
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
  if (MEMORIA_DE_TEXTOS.size >= TOPE_DE_MEMORIA) MEMORIA_DE_TEXTOS.clear();
  MEMORIA_DE_TEXTOS.set(texto, normalizado);
  return normalizado;
}

/** `a >= b` con tolerancia: 59,9999999999 no llega a 60 pero 60 - 1e-12 sí. */
export function mayorOIgual(a: number, b: number): boolean {
  return a >= b - TOLERANCIA;
}

/** Porcentaje de `nota` sobre `notaMax` (0-100). */
export function porcentaje(nota: number, notaMax: number): number {
  return (nota / notaMax) * 100;
}

/** Quita el ruido de coma flotante de un resultado intermedio. */
export function limpiar(valor: number): number {
  return Math.round(valor * 1e9) / 1e9;
}

/** Redondeo del resultado final al entero de la escala (o 6 decimales con `ninguno`). */
export function redondear(valor: number, modo: 'ninguno' | 'medio_arriba' | 'arriba' | 'abajo'): number {
  const limpio = limpiar(valor);
  switch (modo) {
    case 'medio_arriba':
      return Math.floor(limpio + 0.5 + TOLERANCIA);
    case 'arriba':
      return Math.ceil(limpio - TOLERANCIA);
    case 'abajo':
      return Math.floor(limpio + TOLERANCIA);
    case 'ninguno':
      return Math.round(limpio * 1e6) / 1e6;
  }
}
