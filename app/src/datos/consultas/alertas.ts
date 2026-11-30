import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { FiltrosDeDatos } from '../../filtros/tipos';
import { useCliente } from '../cliente';
import { leerTodo } from '../paginar';
import type { Alerta } from '../tipos';
import { clavesConsulta } from './claves';

type FiltrosAlertas = Pick<FiltrosDeDatos, 'comisionIds' | 'dictadoIds' | 'carreraIds'>;

/** Alertas `abierta` y `en_revision` dentro de los filtros, las críticas primero y luego las más nuevas. */
export function derivarAlertas(filas: readonly Alerta[], filtros: FiltrosAlertas): Alerta[] {
  const dentro = (a: Alerta): boolean =>
    a.ambito === 'comision'
      ? filtros.comisionIds.has(a.ambito_id)
      : a.ambito === 'dictado'
        ? filtros.dictadoIds.has(a.ambito_id)
        : filtros.carreraIds.has(a.ambito_id);
  return filas
    .filter(dentro)
    .sort((a, b) =>
      a.nivel !== b.nivel ? (a.nivel === 'critica' ? -1 : 1) : a.abierta_en < b.abierta_en ? 1 : -1,
    );
}

/** Alertas abiertas y en revisión del alcance (solo lectura; la gestión es del change 10). */
export function useAlertasAbiertas(filtros: FiltrosAlertas): UseQueryResult<Alerta[]> {
  const cliente = useCliente();
  const { comisionIds, dictadoIds, carreraIds } = filtros;
  const seleccionar = useCallback(
    (filas: Alerta[]) => derivarAlertas(filas, { comisionIds, dictadoIds, carreraIds }),
    [comisionIds, dictadoIds, carreraIds],
  );
  return useQuery({
    queryKey: clavesConsulta.alertas(),
    queryFn: () => leerTodo(() => cliente.from('alerta').select('*').in('estado', ['abierta', 'en_revision'])),
    select: seleccionar,
  });
}
