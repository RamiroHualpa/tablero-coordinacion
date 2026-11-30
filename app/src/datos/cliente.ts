/**
 * `ClienteDatos`: la costura única entre el tablero y la base. Es el subconjunto de PostgREST que usa
 * la aplicación; lo implementan el adaptador de supabase-js (`cliente-supabase.ts`) y el cliente demo
 * en memoria (`cliente-demo.ts`). Ningún componente importa `@supabase/supabase-js` (lo prohíbe una
 * regla de lint y una prueba de arquitectura).
 */

import { createContext, useContext } from 'react';

import type { NombreTabla, TablasDatos } from './tipos';

export interface ErrorDatos {
  message: string;
  /** SQLSTATE o código de PostgREST/Auth, si lo hay. */
  code: string | null;
  /** `true` si no hubo respuesta del servidor (red caída, proyecto pausado). */
  esRed: boolean;
}

export interface RespuestaDatos<T> {
  data: T | null;
  error: ErrorDatos | null;
  /** Total de filas con `select('*', { count: 'exact' })`; si no se pidió, `null`. */
  count: number | null;
}

export type ValorFiltro = string | number | boolean | null;

export interface OpcionesSelect {
  count?: 'exact';
  /** Con `head: true` no se devuelven filas, solo el conteo. */
  head?: boolean;
}

export interface OpcionesOrden {
  ascending?: boolean;
  nullsFirst?: boolean;
}

/**
 * Consulta encadenable. Es «thenable»: `await cliente.from('carrera').select('*')` devuelve
 * `{ data, error, count }` y nunca lanza por errores de la base (los informa en `error`).
 */
export interface Consulta<T> extends PromiseLike<RespuestaDatos<T[]>> {
  select: (columnas?: string, opciones?: OpcionesSelect) => Consulta<T>;
  eq: (columna: string, valor: ValorFiltro) => Consulta<T>;
  neq: (columna: string, valor: ValorFiltro) => Consulta<T>;
  gt: (columna: string, valor: string | number) => Consulta<T>;
  gte: (columna: string, valor: string | number) => Consulta<T>;
  lt: (columna: string, valor: string | number) => Consulta<T>;
  lte: (columna: string, valor: string | number) => Consulta<T>;
  in: (columna: string, valores: readonly ValorFiltro[]) => Consulta<T>;
  /** Patrón con `%` y `_` (sin distinguir mayúsculas). */
  ilike: (columna: string, patron: string) => Consulta<T>;
  is: (columna: string, valor: null | boolean) => Consulta<T>;
  order: (columna: string, opciones?: OpcionesOrden) => Consulta<T>;
  range: (desde: number, hasta: number) => Consulta<T>;
  limit: (cantidad: number) => Consulta<T>;
  insert: (valores: Partial<T> | readonly Partial<T>[]) => Consulta<T>;
  update: (valores: Partial<T>) => Consulta<T>;
  upsert: (valores: Partial<T> | readonly Partial<T>[], opciones?: { onConflict?: string }) => Consulta<T>;
  delete: () => Consulta<T>;
  /** Una sola fila o ninguna (`data: null`). */
  maybeSingle: () => PromiseLike<RespuestaDatos<T>>;
}

export type EventoAuth = 'ingreso' | 'salida' | 'recuperacion';

export interface UsuarioAuth {
  id: string;
  email: string | null;
}

export interface SesionAuth {
  usuario: UsuarioAuth;
}

/** Autenticación. No existe `signUp` a propósito: las cuentas las da la coordinación. */
export interface ClienteAuth {
  obtenerSesion: () => Promise<SesionAuth | null>;
  ingresar: (email: string, clave: string) => Promise<{ error: ErrorDatos | null }>;
  cerrarSesion: () => Promise<void>;
  pedirRecuperacion: (email: string, redirectTo: string) => Promise<{ error: ErrorDatos | null }>;
  /** Intercambia el `?code=` del flujo PKCE por una sesión. */
  intercambiarCodigo: (codigo: string) => Promise<{ error: ErrorDatos | null }>;
  cambiarClave: (nueva: string) => Promise<{ error: ErrorDatos | null }>;
  /** Devuelve la función que cancela la suscripción. */
  alCambiar: (cb: (evento: EventoAuth, sesion: SesionAuth | null) => void) => () => void;
}

export interface ClienteDatos {
  readonly modo: 'real' | 'demo';
  from: <N extends NombreTabla>(tabla: N) => Consulta<TablasDatos[N]>;
  rpc: <T = unknown>(nombre: string, argumentos?: Record<string, unknown>) => PromiseLike<RespuestaDatos<T>>;
  readonly auth: ClienteAuth;
}

/** Filas por página que devuelve PostgREST por defecto; la paginación por clave la respeta. */
export const TAMANO_PAGINA = 1000;

export const ContextoCliente = createContext<ClienteDatos | null>(null);

/** Cliente de datos de la aplicación (real o demo). Solo se usa dentro de `ProveedorDatos`. */
export function useCliente(): ClienteDatos {
  const cliente = useContext(ContextoCliente);
  if (cliente === null) throw new Error('useCliente requiere el proveedor de datos');
  return cliente;
}

/** Desenvuelve una respuesta: lanza `ErrorConsulta` si trae `error`. */
export class ErrorConsulta extends Error {
  readonly detalle: ErrorDatos;

  constructor(detalle: ErrorDatos) {
    super(detalle.message);
    this.name = 'ErrorConsulta';
    this.detalle = detalle;
  }
}

export function desenvolver<T>(respuesta: RespuestaDatos<T>): T {
  if (respuesta.error !== null) throw new ErrorConsulta(respuesta.error);
  if (respuesta.data === null) throw new ErrorConsulta({ message: 'Respuesta sin datos', code: null, esRed: false });
  return respuesta.data;
}
