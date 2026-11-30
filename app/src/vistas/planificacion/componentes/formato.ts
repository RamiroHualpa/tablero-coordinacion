/** Formatos de texto de Planificación y Simulador. */

import { diaMes } from '../../_lectura/fechas';
import type { Exigencia } from '../calculo';

const entero = (fraccion: number): string => String(Math.round(fraccion * 100));

/** `58 %` */
export function pct(fraccion: number | null | undefined): string {
  return fraccion === null || fraccion === undefined ? '—' : `${entero(fraccion)} %`;
}

/** `58 % (49–66 %)`; sin rango, solo el valor central. */
export function pctConRango(
  v: { central: number; min: number; max: number } | null | undefined,
  hayRango: boolean,
): string {
  if (v === null || v === undefined) return '—';
  return hayRango ? `${entero(v.central)} % (${entero(v.min)}–${entero(v.max)} %)` : pct(v.central);
}

/** `12/12` a partir de `2026-12-12`. */
export const fechaCorta = (fecha: string): string => diaMes(fecha);

/** `2026-12-12` → `12/12/2026` */
export function fechaLarga(fecha: string): string {
  return `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}`;
}

/** Texto de la exigencia para mostrar. */
export function textoExigencia(e: Exigencia | null, n?: number): string {
  if (e?.tipo === 'claves') return `aprobar ${e.claves.join(', ')}`;
  const cantidad = e?.tipo === 'cantidad' ? e.n : n;
  return cantidad === undefined ? 'sin exigencia definida' : `al menos ${String(cantidad)} TP aprobados`;
}

/** Diferencia en puntos porcentuales con signo: `+3,8 pp`. */
export function puntos(valor: number | null): string {
  if (valor === null) return '—';
  const redondeado = Math.round(valor * 10) / 10;
  const texto = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(redondeado));
  if (redondeado === 0) return '0 pp';
  return `${redondeado > 0 ? '+' : '−'}${texto} pp`;
}
