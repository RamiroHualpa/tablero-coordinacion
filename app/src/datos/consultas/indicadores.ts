import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { FiltrosDeDatos } from '../../filtros/tipos';
import { useCliente } from '../cliente';
import { leerTodo } from '../paginar';
import type { IndicadorComision } from '../tipos';
import { clavesConsulta } from './claves';

export interface DatosIndicadores {
  /** Último `indicador_comision` de cada comisión filtrada (hasta la fecha `hasta`, si hay). */
  ultimos: IndicadorComision[];
  /** Todas las filas de las comisiones filtradas dentro del rango de fechas, de la más vieja a la más nueva. */
  serie: IndicadorComision[];
}

/** Deriva `ultimos` y `serie` de las filas leídas (función pura). */
export function derivarIndicadores(
  filas: readonly IndicadorComision[],
  filtros: Pick<FiltrosDeDatos, 'comisionIds' | 'desde' | 'hasta'>,
): DatosIndicadores {
  const { comisionIds, desde, hasta } = filtros;
  const serie = filas
    .filter(
      (f) =>
        comisionIds.has(f.comision_id) && (desde === null || f.fecha >= desde) && (hasta === null || f.fecha <= hasta),
    )
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const ultimoPorComision = new Map<string, IndicadorComision>();
  for (const fila of serie) ultimoPorComision.set(fila.comision_id, fila);
  return { ultimos: [...ultimoPorComision.values()], serie };
}

/**
 * Indicadores por comisión (calculados por SQL, change 7): el último de cada comisión y la serie por
 * fecha. Se leen una sola vez para todo el alcance y se filtran localmente: cambiar un filtro no
 * dispara peticiones.
 */
export function useIndicadores(
  filtros: Pick<FiltrosDeDatos, 'comisionIds' | 'desde' | 'hasta'>,
): UseQueryResult<DatosIndicadores> {
  const cliente = useCliente();
  const { comisionIds, desde, hasta } = filtros;
  const seleccionar = useCallback(
    (filas: IndicadorComision[]) => derivarIndicadores(filas, { comisionIds, desde, hasta }),
    [comisionIds, desde, hasta],
  );
  return useQuery({
    queryKey: clavesConsulta.indicadores(),
    queryFn: () => leerTodo(() => cliente.from('indicador_comision').select('*')),
    select: seleccionar,
  });
}
