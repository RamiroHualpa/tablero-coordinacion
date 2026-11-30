/**
 * Consultas propias de la vista: todas las alertas del alcance (con cualquier estado), la bitácora del alcance
 * y el historial de una alerta. Cuelgan de `clavesConsulta.alertas()`: invalidar esa clave (como pide el
 * contrato) refresca también la insignia y el Panorama.
 */

import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';

import { useCliente } from '../../../datos/cliente';
import { clavesConsulta } from '../../../datos/consultas';
import { leerTodo } from '../../../datos/paginar';
import type { AlertaGestion, EntradaBitacora } from './tipos';

export const clavesAlertas = {
  gestion: () => [...clavesConsulta.alertas(), 'gestion'] as const,
  bitacora: () => [...clavesConsulta.alertas(), 'bitacora'] as const,
  historial: (alertaId: string) => [...clavesConsulta.alertas(), 'historial', alertaId] as const,
};

/** Alertas del alcance en cualquier estado (las cerradas se ven en sus pestañas). */
export function useAlertasGestion(): UseQueryResult<AlertaGestion[]> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesAlertas.gestion(),
    queryFn: () => leerTodo<AlertaGestion>(() => cliente.from('alerta').select('*')),
  });
}

/** Entradas de bitácora del alcance (sin orden: la vista las ordena por fecha y hora de alta). */
export function useEntradasBitacora(): UseQueryResult<EntradaBitacora[]> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesAlertas.bitacora(),
    queryFn: () => leerTodo<EntradaBitacora>(() => cliente.from('bitacora').select('*')),
  });
}

/** Entradas de bitácora vinculadas a una alerta. */
export function useEntradasDeAlerta(alertaId: string | null): UseQueryResult<EntradaBitacora[]> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesAlertas.historial(alertaId ?? ''),
    enabled: alertaId !== null,
    queryFn: () => leerTodo<EntradaBitacora>(() => cliente.from('bitacora').select('*').eq('alerta_id', alertaId ?? '')),
  });
}
