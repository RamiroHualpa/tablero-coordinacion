/**
 * Filtros globales del encabezado: cómo se guardan con una vista, cómo se resuelven los periodos relativos
 * (`@periodo_actual`) y qué predicados aplican sobre cada fuente.
 */

import type { Catalogo } from '../../../datos/consultas';
import type { Predicado } from '../../../motor';
import type { ValoresFiltros } from '../../../filtros';
import { SIN_DATO } from '../fuentes/tipos';
import type { FilaPlana, IdFuente } from '../fuentes/tipos';
import { PERIODO_ACTUAL } from './config';
import type { FiltrosGlobalesGuardados, GlobalesGuardados } from './config';

/**
 * Código del periodo vigente: el que contiene a `ahora`; si ninguno, el más reciente que ya empezó; si
 * tampoco, el último del catálogo. `null` si no hay periodos.
 */
export function periodoVigente(catalogo: Pick<Catalogo, 'periodos'>, ahora: Date): string | null {
  const hoy = ahora.toISOString().slice(0, 10);
  const ordenados = [...catalogo.periodos].sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0));
  const vigente = ordenados.find((p) => p.inicio <= hoy && hoy <= p.fin);
  if (vigente !== undefined) return vigente.codigo;
  const empezados = ordenados.filter((p) => p.inicio <= hoy);
  return (empezados[empezados.length - 1] ?? ordenados[ordenados.length - 1])?.codigo ?? null;
}

/** Reemplaza `@periodo_actual` por el código del periodo vigente (si no hay periodos, lo quita). */
export function resolverPeriodos(periodos: readonly string[], vigente: string | null): string[] {
  const resueltos = periodos.flatMap((p) => (p === PERIODO_ACTUAL ? (vigente === null ? [] : [vigente]) : [p]));
  return [...new Set(resueltos)];
}

/**
 * Captura los filtros globales y la selección cruzada actuales para guardarlos con la vista. Con
 * `periodoRelativo`, un periodo igual al vigente se guarda como `@periodo_actual`.
 */
export function capturarGlobales(
  valores: Pick<ValoresFiltros, 'carrera' | 'campus' | 'periodo' | 'materia' | 'tipo' | 'desde' | 'hasta'>,
  seleccion: Readonly<Record<string, readonly string[]>>,
  opciones: { periodoRelativo: boolean; vigente: string | null },
): GlobalesGuardados {
  const esElVigente = opciones.vigente !== null && valores.periodo.length === 1 && valores.periodo[0] === opciones.vigente;
  return {
    filtros: {
      carrera: [...valores.carrera],
      campus: [...valores.campus],
      periodo: opciones.periodoRelativo && esElVigente ? [PERIODO_ACTUAL] : [...valores.periodo],
      materia: [...valores.materia],
      tipo: [...valores.tipo],
      desde: valores.desde,
      hasta: valores.hasta,
    },
    seleccion: Object.fromEntries(Object.entries(seleccion).map(([k, v]) => [k, [...v]])),
  };
}

/** Filtros globales de una vista con los periodos relativos ya resueltos. */
export function filtrosGlobalesResueltos(globales: GlobalesGuardados, vigente: string | null): FiltrosGlobalesGuardados {
  return { ...globales.filtros, periodo: resolverPeriodos(globales.filtros.periodo, vigente) };
}

export interface ParametrosGlobales {
  tipos: readonly string[];
  desde: string | null;
  hasta: string | null;
}

/**
 * Predicados de los filtros globales sobre las filas de una fuente. Las comisiones y los dictados ya se
 * aplican al cargar; acá van el tipo de actividad y el rango de fechas, que dependen de la fuente.
 */
export function predicadosGlobales(fuente: IdFuente, p: ParametrosGlobales): Predicado<FilaPlana>[] {
  const predicados: Predicado<FilaPlana>[] = [];
  if (fuente !== 'resultados') return predicados;
  if (p.tipos.length > 0) predicados.push({ dimension: 'tipo_actividad', en: [...p.tipos] });
  if (p.desde !== null || p.hasta !== null) {
    const { desde, hasta } = p;
    predicados.push((fila) => {
      const v = fila.vence;
      if (typeof v !== 'string' || v === SIN_DATO) return false;
      return (desde === null || v >= desde) && (hasta === null || v <= hasta);
    });
  }
  return predicados;
}
