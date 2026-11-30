/**
 * Arranque del modo demo: carga el seed sintético (como chunk aparte, solo en el build demo) y crea
 * el cliente en memoria. El reloj queda fijo en la referencia del seed para que las frescuras no
 * caduquen con el paso del tiempo.
 */

import type { ClienteDemo, SeedDemo } from '../cliente-demo';
import { crearClienteDemo } from '../cliente-demo';
import type { Entorno } from '../entorno';

export const PREFIJO_DEMO = 'demo-';

export async function cargarSeed(): Promise<SeedDemo> {
  // `?raw` evita que TypeScript infiera el tipo de 1,5 MB de JSON y mantiene el seed como un chunk.
  const { default: texto } = await import('./seed.json?raw');
  return JSON.parse(texto) as SeedDemo;
}

export async function arrancarDemo(): Promise<{ cliente: ClienteDemo; entorno: Entorno }> {
  const seed = await cargarSeed();
  const cliente = crearClienteDemo(seed);
  const referencia = cliente.referencia;
  return {
    cliente,
    entorno: { modo: 'demo', ahora: () => new Date(referencia), prefijo: PREFIJO_DEMO },
  };
}
