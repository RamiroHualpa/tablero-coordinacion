/**
 * Codificación de las dimensiones en enteros por categoría. Cada campo tiene su diccionario: la primera vez
 * que aparece un valor recibe el siguiente entero. Las filas planas guardan el texto (comparten una sola
 * instancia por categoría) y el diccionario sirve para ofrecer los valores de los filtros sin recorrer las
 * filas y para decodificar los enteros que usa el motor local al agrupar.
 */

import { campoDe, ordenDeCategorias } from './campos';
import type { IdFuente } from './tipos';

export class Codificador {
  readonly #porCampo = new Map<string, { codigos: Map<string, number>; valores: string[] }>();

  /** Entero de la categoría (se crea si es nueva) y el texto compartido que debe guardar la fila. */
  codificar(campo: string, valor: string): { codigo: number; texto: string } {
    let d = this.#porCampo.get(campo);
    if (d === undefined) {
      d = { codigos: new Map(), valores: [] };
      this.#porCampo.set(campo, d);
    }
    const existente = d.codigos.get(valor);
    if (existente !== undefined) return { codigo: existente, texto: d.valores[existente] ?? valor };
    const codigo = d.valores.length;
    d.valores.push(valor);
    d.codigos.set(valor, codigo);
    return { codigo, texto: valor };
  }

  /** Texto de un entero de categoría, o `undefined` si no existe. */
  decodificar(campo: string, codigo: number): string | undefined {
    return this.#porCampo.get(campo)?.valores[codigo];
  }

  /** Cantidad de categorías distintas de un campo. */
  cantidad(campo: string): number {
    return this.#porCampo.get(campo)?.valores.length ?? 0;
  }

  /** Categorías de cada campo en el orden de presentación (orden fijo del campo o alfabético natural). */
  categorias(fuente: IdFuente): Record<string, string[]> {
    const salida: Record<string, string[]> = {};
    for (const [campo, d] of this.#porCampo) {
      const definicion = campoDe(fuente, campo);
      salida[campo] = definicion === undefined ? [...d.valores] : ordenDeCategorias(definicion, d.valores);
    }
    return salida;
  }
}
