/** Texto de la entrada de bitácora de una decisión de planificación (función pura). */

import type { Base, Criterio, ResultadoFecha, Supuestos } from '../calculo';
import { fechaCorta, fechaLarga, pct, pctConRango } from './formato';

export interface DatosResumen {
  materia: string;
  elegida: string;
  fechas: readonly ResultadoFecha[];
  exigencia: string;
  base: Base;
  criterio: Criterio;
  supuestos: Supuestos | null;
}

const NOMBRE_VENTANA = { '4s': 'últimas 4 semanas', '2s': 'últimas 2 semanas', todo: 'todo el periodo', manual: 'supuesto manual', ninguna: 'sin ritmo' } as const;

function linea(r: ResultadoFecha, hayRango: boolean): string {
  const proy = r.estado === 'ok' && r.total.proyectadoFraccion !== null ? `proyección ${pctConRango(r.total.proyectadoFraccion, hayRango)}` : 'sin proyección';
  return `${fechaCorta(r.fecha)}: hoy ${pct(r.total.hoyFraccion)}, ${proy}`;
}

/** Resumen automático del escenario: materia, fecha elegida, exigencia y porcentajes de las fechas comparadas. */
export function resumenDeDecision(d: DatosResumen): string {
  const hayRango = d.supuestos?.hayRango === true;
  const elegida = d.fechas.find((f) => f.fecha === d.elegida);
  const otras = d.fechas.filter((f) => f.fecha !== d.elegida);
  const partes = [
    `Planificación de evaluaciones · ${d.materia}.`,
    `Fecha elegida: ${fechaLarga(d.elegida)}. Exigencia: ${d.exigencia}. Base: ${d.base === 'activos' ? 'activos' : 'matriculados'}. Criterio: ${d.criterio === 'aprobado' ? 'TP aprobados' : 'TP aprobados o entregados pendientes de corrección'}.`,
  ];
  if (elegida !== undefined) partes.push(`Habilitados (${linea(elegida, hayRango)}).`);
  if (otras.length > 0) partes.push(`Otras fechas comparadas → ${otras.map((r) => linea(r, hayRango)).join('; ')}.`);
  partes.push(
    d.supuestos === null
      ? 'Los porcentajes proyectados son una proyección con supuestos.'
      : `Los porcentajes proyectados son una proyección con el ritmo de ${NOMBRE_VENTANA[d.supuestos.ventanaUsada]}, no una predicción.`,
  );
  return partes.join('\n');
}
