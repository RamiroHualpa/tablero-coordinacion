import { en } from './acceso';
import type { Medida, MedidaIncluida, MedidaPersonalizada } from './tipos';

export function esIncluida<F extends object>(m: Medida<F>): m is MedidaIncluida<F> {
  return 'tipo' in m;
}

export function nombreDeMedida<F extends object>(m: Medida<F>): string {
  if (!esIncluida(m)) return m.nombre;
  return m.nombre ?? (m.campo ? `${m.tipo}_${m.campo}` : m.tipo);
}

export type { MedidaPersonalizada };

export interface ResultadoGrupo {
  /** Valor de la medida; para `porcentaje`, la base (filas o suma) del grupo, sin dividir. */
  readonly valor: number | null;
  readonly descartadas: number;
}

function numerico(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function mediana(ordenados: readonly number[]): number | null {
  const n = ordenados.length;
  if (n === 0) return null;
  const medio = n >> 1;
  return n % 2 === 1
    ? en(ordenados, medio)
    : (en(ordenados, medio - 1) + en(ordenados, medio)) / 2;
}

/**
 * Calcula una medida incluida sobre las filas de un grupo.
 * Los nulos y valores no numéricos del `campo` se descartan y se informan; `conteo` con campo
 * cuenta los valores no nulos. Sin valores válidos: `null` (salvo `conteo`, que da 0).
 */
export function calcularGrupo<F extends object>(m: MedidaIncluida<F>, filas: readonly F[]): ResultadoGrupo {
  const candidatas = m.donde ? filas.filter((f) => (m.donde as (fila: F) => boolean)(f)) : filas;

  if (m.campo === undefined) {
    if (m.tipo === 'conteo' || m.tipo === 'porcentaje') return { valor: candidatas.length, descartadas: 0 };
    throw new Error(`La medida «${m.tipo}» necesita un campo`);
  }

  const campo = m.campo;
  if (m.tipo === 'conteo') {
    let n = 0;
    for (const f of candidatas) {
      const v = (f as Record<string, unknown>)[campo];
      if (v !== null && v !== undefined) n++;
    }
    return { valor: n, descartadas: candidatas.length - n };
  }

  const valores: number[] = [];
  for (const f of candidatas) {
    const v = numerico((f as Record<string, unknown>)[campo]);
    if (v !== null) valores.push(v);
  }
  const descartadas = candidatas.length - valores.length;
  if (valores.length === 0) return { valor: null, descartadas };

  switch (m.tipo) {
    case 'suma':
    case 'porcentaje':
      return { valor: valores.reduce((a, b) => a + b, 0), descartadas };
    case 'promedio':
      return { valor: valores.reduce((a, b) => a + b, 0) / valores.length, descartadas };
    case 'mediana':
      return { valor: mediana(valores.sort((a, b) => a - b)), descartadas };
    case 'minimo':
      return { valor: valores.reduce((a, b) => (b < a ? b : a)), descartadas };
    case 'maximo':
      return { valor: valores.reduce((a, b) => (b > a ? b : a)), descartadas };
    default:
      throw new Error(`Medida desconocida: ${String(m.tipo)}`);
  }
}
