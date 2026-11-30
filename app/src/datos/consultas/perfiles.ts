import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useCliente } from '../cliente';
import { desenvolver } from '../cliente';
import type { PerfilVisible } from '../tipos';
import { clavesConsulta } from './claves';

export const NOMBRE_DESCONOCIDO = 'otra persona';

export interface PerfilesDelAlcance {
  /** Nombre del perfil, o «otra persona» si `perfiles_del_alcance()` no lo devuelve. */
  nombre: (userId: string | null | undefined) => string;
  perfiles: readonly PerfilVisible[];
  cargando: boolean;
  error: unknown;
}

/**
 * Nombres de los perfiles visibles (autores de bitácora, responsables, quien subió una carga). Llama a la
 * función `perfiles_del_alcance()` del change 3: la política de `perfil` solo deja leer el propio perfil.
 */
export function usePerfilesDelAlcance(): PerfilesDelAlcance {
  const cliente = useCliente();
  const consulta = useQuery({
    queryKey: clavesConsulta.perfiles(),
    staleTime: 10 * 60_000,
    queryFn: async () => desenvolver(await cliente.rpc<PerfilVisible[]>('perfiles_del_alcance')),
  });
  const perfiles = consulta.data;
  return useMemo(() => {
    const porId = new Map((perfiles ?? []).map((p) => [p.user_id, p.nombre]));
    return {
      nombre: (userId) => (userId === null || userId === undefined ? NOMBRE_DESCONOCIDO : (porId.get(userId) ?? NOMBRE_DESCONOCIDO)),
      perfiles: perfiles ?? [],
      cargando: consulta.isPending,
      error: consulta.error,
    };
  }, [perfiles, consulta.isPending, consulta.error]);
}
