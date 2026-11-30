/**
 * Arranque de la aplicación: decide el cliente de datos según el build. `VITE_MODO=demo` se fija al
 * compilar (no se puede activar en tiempo de ejecución: ni con `?demo=1` ni de ninguna otra forma) y
 * el import dinámico de cada rama deja fuera del build contrario a supabase-js (demo) o al seed (real).
 */

import type { CacheDetalle } from '../datos/cache-idb';
import type { ClienteDatos } from '../datos/cliente';
import { ENTORNO_REAL } from '../datos/entorno';
import type { Entorno } from '../datos/entorno';

export type ResultadoArranque =
  | { tipo: 'listo'; cliente: ClienteDatos; entorno: Entorno; cache?: CacheDetalle }
  | { tipo: 'incompleto'; faltantes: string[] };

export async function arrancar(): Promise<ResultadoArranque> {
  if (import.meta.env.VITE_MODO === 'demo') {
    const { arrancarDemo } = await import('../datos/demo/arranque');
    const { cliente, entorno } = await arrancarDemo();
    return { tipo: 'listo', cliente, entorno };
  }
  const url = import.meta.env.VITE_SUPABASE_URL;
  const clave = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const faltantes: string[] = [];
  if (url === undefined || url === '') faltantes.push('VITE_SUPABASE_URL');
  if (clave === undefined || clave === '') faltantes.push('VITE_SUPABASE_ANON_KEY');
  if (url === undefined || clave === undefined || faltantes.length > 0) return { tipo: 'incompleto', faltantes };
  const { crearClienteSupabase } = await import('../datos/cliente-supabase');
  return { tipo: 'listo', cliente: crearClienteSupabase(url, clave), entorno: ENTORNO_REAL };
}
