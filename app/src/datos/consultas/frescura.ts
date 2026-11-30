import { useMemo } from 'react';

import type { FiltrosDeDatos } from '../../filtros/tipos';
import { useAhora } from '../entorno';
import type { IndicadorComision } from '../tipos';
import type { Catalogo } from './catalogo';
import { useCatalogo } from './catalogo';
import { useIndicadores } from './indicadores';

export const UMBRAL_FRESCURA_POR_DEFECTO = 7;
const DIA_MS = 86_400_000;

export interface ComisionDesactualizadaDato {
  comisionId: string;
  /** `Materia · Comisión`, para mostrar en la lista del chip. */
  nombre: string;
  ultimoCorte: string | null;
}

export interface Frescura {
  listo: boolean;
  error: unknown;
  /** Corte más reciente entre las comisiones filtradas (`null` si ninguna tiene datos). */
  ultimoCorte: string | null;
  desactualizadas: ComisionDesactualizadaDato[];
  umbralDias: number;
}

/** Umbral de frescura del dictado (`umbrales.frescura_aviso_dias`, 7 por defecto). */
export function umbralFrescuraDias(umbrales: Record<string, unknown>): number {
  const valor = umbrales.frescura_aviso_dias;
  return typeof valor === 'number' && valor > 0 ? valor : UMBRAL_FRESCURA_POR_DEFECTO;
}

/** Calcula la frescura de las comisiones activas filtradas respecto de `ahora` (función pura). */
export function calcularFrescura(
  catalogo: Catalogo,
  ultimos: readonly IndicadorComision[],
  comisionIds: ReadonlySet<string>,
  ahora: Date,
): Omit<Frescura, 'listo' | 'error'> {
  const corteDe = new Map(ultimos.map((i) => [i.comision_id, i.fecha_corte]));
  let ultimoCorte: string | null = null;
  let umbralMinimo = Number.POSITIVE_INFINITY;
  const desactualizadas: ComisionDesactualizadaDato[] = [];
  for (const id of comisionIds) {
    const completa = catalogo.completaPorComisionId.get(id);
    if (completa?.comision.estado !== 'activa') continue;
    const corte = corteDe.get(id) ?? null;
    const umbral = umbralFrescuraDias(completa.dictado.umbrales);
    umbralMinimo = Math.min(umbralMinimo, umbral);
    if (corte !== null && (ultimoCorte === null || new Date(corte) > new Date(ultimoCorte))) ultimoCorte = corte;
    const vencida = corte === null || ahora.getTime() - new Date(corte).getTime() > umbral * DIA_MS;
    if (vencida) {
      desactualizadas.push({
        comisionId: id,
        nombre: `${completa.materia.codigo} · ${completa.comision.nombre}`,
        ultimoCorte: corte,
      });
    }
  }
  desactualizadas.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
  return {
    ultimoCorte,
    desactualizadas,
    umbralDias: Number.isFinite(umbralMinimo) ? umbralMinimo : UMBRAL_FRESCURA_POR_DEFECTO,
  };
}

/**
 * Frescura de los datos dentro de los filtros: último corte, comisiones sin datos recientes y umbral en
 * días. Es lo que muestra el `ChipFrescura` del encabezado.
 */
export function useFrescura(filtros: Pick<FiltrosDeDatos, 'comisionIds'>): Frescura {
  const catalogo = useCatalogo();
  // La frescura mira el último indicador de cada comisión sin recortar por fechas.
  const indicadores = useIndicadores({ comisionIds: filtros.comisionIds, desde: null, hasta: null });
  const ahora = useAhora();
  const catalogoDatos = catalogo.data;
  const ultimos = indicadores.data?.ultimos;
  const instante = ahora.getTime();
  return useMemo(() => {
    if (catalogoDatos === undefined || ultimos === undefined) {
      return {
        listo: false,
        error: catalogo.error ?? indicadores.error,
        ultimoCorte: null,
        desactualizadas: [],
        umbralDias: UMBRAL_FRESCURA_POR_DEFECTO,
      };
    }
    return {
      listo: true,
      error: null,
      ...calcularFrescura(catalogoDatos, ultimos, filtros.comisionIds, new Date(instante)),
    };
  }, [catalogoDatos, ultimos, filtros.comisionIds, instante, catalogo.error, indicadores.error]);
}
