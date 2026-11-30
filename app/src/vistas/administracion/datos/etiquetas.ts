/** Etiquetas legibles del catálogo para selectores y mensajes. */

import type { Catalogo } from '../../../datos/consultas';

export function etiquetaDeDictado(catalogo: Catalogo, dictadoId: string): string {
  const dictado = catalogo.dictadoPorId.get(dictadoId);
  if (dictado === undefined) return 'Dictado desconocido';
  const materia = catalogo.materiaPorId.get(dictado.materia_id)?.codigo ?? '?';
  const periodo = catalogo.periodoPorId.get(dictado.periodo_id)?.codigo ?? '?';
  const campus = catalogo.campusPorId.get(dictado.campus_id)?.alias ?? '?';
  return `${materia} · ${periodo} · ${campus}`;
}

/** Opciones de dictado ordenadas por materia, periodo y campus. */
export function opcionesDeDictado(catalogo: Catalogo, excluir?: string): { value: string; label: string }[] {
  return catalogo.dictados
    .filter((d) => d.id !== excluir)
    .map((d) => ({ value: d.id, label: etiquetaDeDictado(catalogo, d.id) + (d.estado === 'cerrado' ? ' (cerrado)' : '') }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true }));
}

/** Texto de una celda: nunca muestra «[object Object]». */
export function textoDe(valor: unknown): string {
  return typeof valor === 'string' ? valor : typeof valor === 'number' ? String(valor) : '';
}
