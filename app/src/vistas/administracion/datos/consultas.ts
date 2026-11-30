/** Consultas propias de la vista Administración (el catálogo sale de `useCatalogo`). */

import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';

import { desenvolver, ErrorConsulta, useCliente } from '../../../datos/cliente';
import { clavesConsulta } from '../../../datos/consultas';
import { leerTodo } from '../../../datos/paginar';
import type { Actividad, Alcance, Dictado, Perfil } from '../../../datos/tipos';

export const clavesAdmin = {
  raiz: () => [...clavesConsulta.todo(), 'administracion'] as const,
  actividades: (dictadoId: string) => [...clavesConsulta.todo(), 'administracion', 'actividades', dictadoId] as const,
  dictado: (dictadoId: string) => [...clavesConsulta.todo(), 'administracion', 'dictado', dictadoId] as const,
  usuarios: () => [...clavesConsulta.todo(), 'administracion', 'usuarios'] as const,
  invitados: () => [...clavesConsulta.todo(), 'administracion', 'invitados'] as const,
  relevamientos: (dictadoId: string) => [...clavesConsulta.todo(), 'administracion', 'relevamientos', dictadoId] as const,
};

const porVencimiento = (a: Actividad, b: Actividad): number => {
  if (a.vence === null && b.vence === null) return a.cmid - b.cmid;
  if (a.vence === null) return 1;
  if (b.vence === null) return -1;
  return a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : a.cmid - b.cmid;
};

/** Actividades de un dictado, por vencimiento (las sin fecha, al final). */
export function useActividadesDelDictado(dictadoId: string | null): UseQueryResult<Actividad[]> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesAdmin.actividades(dictadoId ?? ''),
    enabled: dictadoId !== null,
    staleTime: 0,
    queryFn: async () => {
      const filas = await leerTodo(() => cliente.from('actividad').select('*').eq('dictado_id', dictadoId ?? ''));
      return filas.sort(porVencimiento);
    },
  });
}

/** Dictado con `actualizado_en` (versión para el control de concurrencia). `null` en el modo demo. */
export type DictadoConVersion = Dictado & { actualizado_en?: string };

/** Lectura fresca de un dictado: nunca se reutiliza una caché al editar reglas o umbrales. */
export function useDictadoLeido(dictadoId: string | null): UseQueryResult<DictadoConVersion | null> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesAdmin.dictado(dictadoId ?? ''),
    enabled: dictadoId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const respuesta = await cliente.from('dictado').select('*').eq('id', dictadoId ?? '').maybeSingle();
      if (respuesta.error !== null) throw new ErrorConsulta(respuesta.error);
      return respuesta.data;
    },
  });
}

/** Cantidad de cortes aplicados del dictado: sin ninguno «Probar» no tiene datos que evaluar. */
export function useCantidadDeRelevamientos(dictadoId: string | null): UseQueryResult<number> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesAdmin.relevamientos(dictadoId ?? ''),
    enabled: dictadoId !== null,
    staleTime: 60_000,
    queryFn: async () => {
      const respuesta = await cliente
        .from('snapshot')
        .select('id', { count: 'exact', head: true })
        .eq('dictado_id', dictadoId ?? '')
        .eq('estado', 'aplicado');
      if (respuesta.error !== null) throw new ErrorConsulta(respuesta.error);
      return respuesta.count ?? 0;
    },
  });
}

export interface DatosDeUsuarios {
  perfiles: Perfil[];
  alcances: Alcance[];
}

/** Todos los perfiles y alcances (solo los lee quien tiene `usuarios_administrar`). */
export function useUsuarios(): UseQueryResult<DatosDeUsuarios> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesAdmin.usuarios(),
    staleTime: 0,
    queryFn: async () => {
      const perfiles = desenvolver(await cliente.from('perfil').select('*').order('nombre').limit(1000));
      const alcances = await leerTodo(() => cliente.from('alcance').select('*'));
      return { perfiles, alcances };
    },
  });
}

export interface Invitado {
  user_id: string;
  email: string;
  ultimo_ingreso: string | null;
}

/** Invitados sin perfil (`usuarios_sin_perfil()`, solo administradores). */
export function useInvitados(): UseQueryResult<Invitado[]> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesAdmin.invitados(),
    staleTime: 0,
    queryFn: async () => desenvolver(await cliente.rpc<Invitado[]>('usuarios_sin_perfil')),
  });
}
