/**
 * Apertura de la configuración inicial del Explorador a partir de la URL: `?v=<id>` abre una vista guardada,
 * `?c=<configuración>` abre una configuración sin guardar y sin ninguno de los dos se parte de una tabla vacía.
 * La definición se valida: un campo desconocido se omite con aviso y una versión mayor se rechaza.
 */

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { VistaGuardada } from '../../../datos/tipos';
import { configVacia } from '../pivot/config';
import type { ConfigPivot } from '../pivot/config';
import { validarDefinicion } from '../pivot/esquema';
import { decodificarConfig } from '../pivot/url';
import { useVistaGuardada } from './consultas';

export type Apertura =
  | { estado: 'cargando' }
  /** El enlace apunta a una vista que no existe o que está fuera del alcance (no se distingue). */
  | { estado: 'no_encontrada' }
  | { estado: 'error'; mensaje: string }
  | { estado: 'lista'; config: ConfigPivot; avisos: string[]; vista: VistaGuardada | null };

export function useApertura(vistaId: string | null, enlace: string | null): Apertura {
  const vista = useVistaGuardada(vistaId);
  const sinGuardar = useQuery({
    queryKey: ['tablero', 'explorador', 'enlace', enlace],
    enabled: enlace !== null && vistaId === null,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => validarDefinicion(await decodificarConfig(enlace ?? '')),
  });
  const datosVista = vista.data;
  const validada = useMemo(() => (datosVista === undefined || datosVista === null ? null : validarDefinicion(datosVista.definicion)), [datosVista]);

  if (vistaId !== null) {
    if (vista.isPending) return { estado: 'cargando' };
    if (vista.isError) return { estado: 'error', mensaje: vista.error.message };
    if (datosVista === null || datosVista === undefined || validada === null) return { estado: 'no_encontrada' };
    if (!validada.ok) return { estado: 'error', mensaje: validada.error };
    return { estado: 'lista', config: validada.config, avisos: validada.avisos, vista: datosVista };
  }
  if (enlace !== null) {
    if (sinGuardar.isPending) return { estado: 'cargando' };
    if (sinGuardar.isError) return { estado: 'error', mensaje: 'El enlace no tiene una configuración válida.' };
    if (!sinGuardar.data.ok) return { estado: 'error', mensaje: sinGuardar.data.error };
    return { estado: 'lista', config: sinGuardar.data.config, avisos: sinGuardar.data.avisos, vista: null };
  }
  return { estado: 'lista', config: configVacia(), avisos: [], vista: null };
}
