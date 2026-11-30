import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';

import { useCliente } from '../../../datos/cliente';
import { leerTodo } from '../../../datos/paginar';
import type { Actividad } from '../../../datos/tipos';

/** Clave de las actividades de un dictado (cuelga de `tablero`, así que `clavesConsulta.todo()` la invalida). */
export const claveActividades = (dictadoId: string) => ['tablero', 'materia', 'actividades', dictadoId] as const;

/** Actividades de un dictado (consulta liviana: no espera al detalle con los resultados). */
export function useActividadesDelDictado(dictadoId: string): UseQueryResult<Actividad[]> {
  const cliente = useCliente();
  return useQuery({
    queryKey: claveActividades(dictadoId),
    queryFn: () => leerTodo(() => cliente.from('actividad').select('*').eq('dictado_id', dictadoId)),
  });
}
