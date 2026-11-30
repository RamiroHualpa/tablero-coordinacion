/**
 * Registro de funciones RPC para el cliente demo. Las vistas de otros changes que llaman a una función
 * de la base (`gestionar_alerta`, etc.) registran acá su equivalente en memoria; así el demo no
 * necesita editarse. No importa nada del seed: es seguro importarlo desde el build real. Cada vista registra
 * sus funciones dentro de `if (import.meta.env.VITE_MODO !== '') { … }`, que el build real descarta al compilar.
 */

import type { NombreTabla, TablasDatos } from './tipos';

export interface ContextoRpcDemo {
  /** Usuario con el que se ejecuta la función (equivale a `auth.uid()`). */
  readonly usuarioId: string;
  /** Filas de cada tabla sin filtrar por alcance (como si corriera `security definer`). */
  readonly tabla: <N extends NombreTabla>(nombre: N) => TablasDatos[N][];
}

export type ManejadorRpcDemo = (argumentos: Record<string, unknown>, contexto: ContextoRpcDemo) => unknown;

const manejadores = new Map<string, ManejadorRpcDemo>();

export function registrarRpcDemo(nombre: string, manejador: ManejadorRpcDemo): void {
  manejadores.set(nombre, manejador);
}

export function obtenerRpcDemo(nombre: string): ManejadorRpcDemo | undefined {
  return manejadores.get(nombre);
}
