/**
 * Contexto de datos: el cliente, el entorno, la caché de IndexedDB y el registro de cargas de detalle.
 * `ProveedorDatos` (en `ProveedorDatos.tsx`) lo arma; los hooks de `consultas/` lo leen.
 */

import { createContext, useContext } from 'react';

import type { CacheDetalle } from './cache-idb';
import { crearCacheIdb } from './cache-idb';
import type { ClienteDatos } from './cliente';
import { CargaDetalle } from './detalle';
import type { OpcionesCarga } from './detalle';
import type { Entorno } from './entorno';

export interface ValorDatos {
  readonly cliente: ClienteDatos;
  readonly entorno: Entorno;
  readonly cache: CacheDetalle;
  /** Cargas de detalle en curso o terminadas, por `(usuario, dictado, comisiones)`. */
  readonly detalles: Map<string, CargaDetalle>;
  /** Devuelve (o crea) la carga de un dictado para el usuario. */
  obtenerCarga: (usuarioId: string, dictadoId: string, opciones?: OpcionesCarga) => CargaDetalle;
  /** Vacía lo que el usuario dejó en memoria y en IndexedDB. */
  purgarUsuario: (usuarioId: string) => Promise<void>;
  /** Fuerza la recarga del detalle de un dictado (lo llaman las vistas que escriben). */
  invalidarDetalle: (dictadoId: string) => void;
}

export function crearValorDatos(cliente: ClienteDatos, entorno: Entorno, cache?: CacheDetalle): ValorDatos {
  const cacheFinal = cache ?? crearCacheIdb(entorno.prefijo);
  const detalles = new Map<string, CargaDetalle>();
  return {
    cliente,
    entorno,
    cache: cacheFinal,
    detalles,
    obtenerCarga: (usuarioId, dictadoId, opciones = {}) => {
      const clave = [usuarioId, dictadoId, [...(opciones.comisiones ?? ['todas'])].sort().join(',')].join('|');
      let carga = detalles.get(clave);
      if (carga === undefined) {
        carga = new CargaDetalle(cliente, cacheFinal, usuarioId, dictadoId, opciones);
        detalles.set(clave, carga);
      }
      return carga;
    },
    purgarUsuario: async (usuarioId) => {
      for (const [clave, carga] of detalles) {
        if (carga.usuarioId === usuarioId) detalles.delete(clave);
      }
      await cacheFinal.purgarUsuario(usuarioId);
    },
    invalidarDetalle: (dictadoId) => {
      for (const carga of detalles.values()) {
        if (carga.dictadoId === dictadoId) carga.invalidar();
      }
    },
  };
}

export const ContextoDatos = createContext<ValorDatos | null>(null);

export function useDatos(): ValorDatos {
  const valor = useContext(ContextoDatos);
  if (valor === null) throw new Error('useDatos requiere el proveedor de datos');
  return valor;
}

/** Identificador del usuario con sesión (lo fija el proveedor de sesión). */
export const ContextoUsuarioId = createContext<string | null>(null);

export function useUsuarioId(): string | null {
  return useContext(ContextoUsuarioId);
}
