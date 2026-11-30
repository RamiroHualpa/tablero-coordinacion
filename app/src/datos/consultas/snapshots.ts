import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';

import type { FiltrosDeDatos } from '../../filtros/tipos';
import { useCliente } from '../cliente';
import { desenvolver } from '../cliente';
import { leerTodo } from '../paginar';
import type { Snapshot } from '../tipos';
import { clavesConsulta } from './claves';
import type { ParametrosSnapshots } from './claves';

export const SNAPSHOTS_POR_PAGINA = 50;

/** Con más comisiones que esto el filtro `in` haría una URL demasiado larga: se pide sin filtrar comisión. */
export const MAXIMO_COMISIONES_EN_URL = 150;

export interface PaginaSnapshots {
  filas: Snapshot[];
  /** Total de snapshots que cumplen los filtros (conteo exacto). */
  total: number;
}

export interface OpcionesSnapshots {
  /** Página desde 0. */
  pagina?: number;
  porPagina?: number;
  estado?: 'aplicado' | 'rechazado' | null;
  /** Fecha de corte mínima y máxima (`AAAA-MM-DD`). */
  desde?: string | null;
  hasta?: string | null;
  /** Comisión puntual (clic en la matriz de cobertura). */
  comisionId?: string | null;
}

/**
 * Historial de snapshots del alcance (los de comisiones alcanzadas y las cargas propias), ordenado por
 * fecha de carga descendente y paginado de a 50 con conteo exacto. El filtro por comisión se manda al
 * servidor solo cuando los filtros globales dejan un subconjunto de hasta 150 comisiones.
 */
export function useSnapshots(
  filtros: Pick<FiltrosDeDatos, 'comisionIds' | 'hayFiltros'>,
  opciones: OpcionesSnapshots = {},
): UseQueryResult<PaginaSnapshots> {
  const cliente = useCliente();
  const { pagina = 0, porPagina = SNAPSHOTS_POR_PAGINA, estado = null, desde = null, hasta = null } = opciones;
  const comisionIds: readonly string[] | null =
    opciones.comisionId !== undefined && opciones.comisionId !== null
      ? [opciones.comisionId]
      : filtros.hayFiltros && filtros.comisionIds.size <= MAXIMO_COMISIONES_EN_URL
        ? [...filtros.comisionIds].sort()
        : null;
  const parametros: ParametrosSnapshots = { pagina, porPagina, estado, comisionIds, desde, hasta };
  return useQuery({
    queryKey: clavesConsulta.snapshots(parametros),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // Sin comisiones que cumplan los filtros no hay nada que pedir.
      if (comisionIds !== null && comisionIds.length === 0) return { filas: [], total: 0 };
      let consulta = cliente.from('snapshot').select('*', { count: 'exact' });
      if (estado !== null) consulta = consulta.eq('estado', estado);
      if (comisionIds !== null) consulta = consulta.in('comision_id', comisionIds);
      if (desde !== null) consulta = consulta.gte('fecha_corte', `${desde}T00:00:00-03:00`);
      if (hasta !== null) consulta = consulta.lte('fecha_corte', `${hasta}T23:59:59-03:00`);
      const respuesta = await consulta
        .order('subido_en', { ascending: false })
        .order('id', { ascending: false })
        .range(pagina * porPagina, (pagina + 1) * porPagina - 1);
      return { filas: desenvolver(respuesta), total: respuesta.count ?? 0 };
    },
  });
}

export interface CorteAplicado {
  id: string;
  comision_id: string;
  fecha_corte: string;
}

/** Cortes aplicados del alcance (columnas mínimas): base de la matriz de cobertura comisión × semana. */
export function useCortesAplicados(): UseQueryResult<CorteAplicado[]> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesConsulta.cortes(),
    queryFn: async () => {
      const filas = await leerTodo(() =>
        cliente.from('snapshot').select('id,comision_id,fecha_corte').eq('estado', 'aplicado'),
      );
      return filas.map(({ id, comision_id, fecha_corte }) => ({ id, comision_id, fecha_corte }));
    },
  });
}
