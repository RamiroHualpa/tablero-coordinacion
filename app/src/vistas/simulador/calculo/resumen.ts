/** Texto de una propuesta de cambio para la bitácora (función pura). */

import { puntos } from '../../planificacion/componentes/formato';
import type { Cambios } from '../parametros/aplicar';
import type { Parametro, ValorParametro } from '../parametros/extraer';
import type { DeltaCompleto } from './delta';

function texto(v: ValorParametro): string {
  if (Array.isArray(v)) return v.length === 0 ? '(ninguna)' : v.join(', ');
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(v);
}

/** Líneas «parámetro: vigente → simulado» de los parámetros cambiados. */
export function resumenDeParametros(cambiados: readonly Parametro[], cambios: Cambios): string[] {
  return cambiados.map((p) => `${p.grupo} · ${p.etiqueta}: ${texto(p.valor)} → ${texto(cambios[p.id] ?? p.valor)}`);
}

/** Efecto agregado (totales por condición y cambios de estado final). */
export function resumenDeEfecto(delta: DeltaCompleto): string[] {
  const lineas = delta.condiciones.map((c) => {
    const d = c.total.delta;
    const signo = d > 0 ? '+' : d < 0 ? '−' : '';
    return `${c.nombre}: ${String(c.total.vigente)} → ${String(c.total.simulada)} alumnos (${signo}${String(Math.abs(d))}, ${puntos(c.total.puntos)})`;
  });
  if (delta.estadoFinal !== null && delta.estadoFinal.total.cambian > 0) {
    lineas.push(`Estado final: ${String(delta.estadoFinal.total.cambian)} alumnos cambian de estado`);
  }
  return lineas;
}

export function textoDePropuesta(motivo: string, cambiados: readonly Parametro[], cambios: Cambios, delta: DeltaCompleto | null): string {
  const partes = [`Propuesta de cambio de condiciones (simulada, sin aplicar): ${motivo.trim()}`, 'Cambios propuestos:'];
  partes.push(...resumenDeParametros(cambiados, cambios).map((l) => `- ${l}`));
  if (delta !== null) {
    partes.push('Efecto sobre los matriculados (simulación):');
    partes.push(...resumenDeEfecto(delta).map((l) => `- ${l}`));
  }
  partes.push('Las reglas del dictado no se modificaron: el cambio se aplica desde Administración.');
  return partes.join('\n');
}
