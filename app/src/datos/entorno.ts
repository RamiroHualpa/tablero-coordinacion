/**
 * Entorno de la aplicación: modo (real o demo), reloj y prefijo de los almacenamientos del navegador.
 * Lo fija el arranque a partir de `VITE_MODO` en el build; nunca se cambia en tiempo de ejecución.
 */

import { createContext, useContext } from 'react';

export interface Entorno {
  readonly modo: 'real' | 'demo';
  /** Instante «de hoy». En el demo es fijo (la referencia del seed) para que las frescuras no caduquen. */
  readonly ahora: () => Date;
  /** `demo-` en el demo, vacío en el real: prefijo de IndexedDB y de almacenamiento local. */
  readonly prefijo: string;
}

export const ENTORNO_REAL: Entorno = { modo: 'real', ahora: () => new Date(), prefijo: '' };

export const ContextoEntorno = createContext<Entorno>(ENTORNO_REAL);

export function useEntorno(): Entorno {
  return useContext(ContextoEntorno);
}

/** Reloj del tablero: `new Date()` en el real y la referencia del seed en el demo. */
export function useAhora(): Date {
  return useContext(ContextoEntorno).ahora();
}
