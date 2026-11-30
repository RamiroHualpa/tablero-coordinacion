/**
 * Paginación por clave (`id` mayor que el último recibido): no se degrada con el tamaño de la tabla
 * (a diferencia de `offset`) y respeta el límite de 1000 filas por defecto de PostgREST.
 */

import { TAMANO_PAGINA, ErrorConsulta } from './cliente';
import type { Consulta, ErrorDatos } from './cliente';

export interface OpcionesPaginado {
  /** Reintentos por página antes de rendirse (por omisión 2). */
  reintentos?: number;
  /** Espera inicial entre reintentos, en milisegundos; se duplica en cada intento (por omisión 300). */
  esperaMs?: number;
  /** Se llama con cada página recibida (las filas de esa página). */
  alPagina?: (filas: unknown[], acumuladas: number) => void;
  /** Cursor desde el cual continuar (para reintentar solo lo que falta). */
  desde?: string | null;
  senal?: { cancelado: boolean };
  /** Total conocido de filas (conteo exacto): evita pedir una página vacía de más al llegar a él. */
  total?: number | null;
}

export interface ResultadoPaginado<T> {
  filas: T[];
  /** Último `id` recibido: cursor para continuar si hubo una falla. */
  cursor: string | null;
  error: ErrorDatos | null;
}

const esperar = (ms: number): Promise<void> =>
  new Promise((resolver) => {
    setTimeout(resolver, ms);
  });

/**
 * Lee todas las páginas de una consulta. `base` arma la consulta con `select` y sus filtros (sin
 * `order` ni `limit`). Si una página falla tras los reintentos, devuelve lo recibido con el error y el
 * cursor, de modo que se pueda continuar sin repetir lo ya leído.
 */
export async function paginarPorId<T extends { id: string }>(
  base: () => Consulta<T>,
  opciones: OpcionesPaginado = {},
): Promise<ResultadoPaginado<T>> {
  const { reintentos = 2, esperaMs = 300, alPagina, senal } = opciones;
  const filas: T[] = [];
  let cursor = opciones.desde ?? null;
  for (;;) {
    if (senal?.cancelado === true) return { filas, cursor, error: null };
    let intento = 0;
    let datos: T[] | null = null;
    let ultimoError: ErrorDatos | null = null;
    while (intento <= reintentos && datos === null) {
      let consulta = base();
      if (cursor !== null) consulta = consulta.gt('id', cursor);
      const respuesta = await consulta.order('id').limit(TAMANO_PAGINA);
      if (respuesta.error === null && respuesta.data !== null) datos = respuesta.data;
      else {
        ultimoError = respuesta.error;
        intento += 1;
        // Un error de la base (permiso, columna) no se arregla reintentando.
        if (respuesta.error !== null && !respuesta.error.esRed) break;
        if (intento <= reintentos) await esperar(esperaMs * 2 ** (intento - 1));
      }
    }
    if (datos === null) {
      return { filas, cursor, error: ultimoError ?? { message: 'Respuesta sin datos', code: null, esRed: false } };
    }
    filas.push(...datos);
    const ultimo = datos[datos.length - 1];
    if (ultimo !== undefined) cursor = ultimo.id;
    alPagina?.(datos, filas.length);
    if (datos.length < TAMANO_PAGINA) return { filas, cursor, error: null };
    if (opciones.total !== undefined && opciones.total !== null && filas.length >= opciones.total) {
      return { filas, cursor, error: null };
    }
  }
}

/** Como `paginarPorId` pero lanza `ErrorConsulta` si algo falla (para las consultas con TanStack Query). */
export async function leerTodo<T extends { id: string }>(
  base: () => Consulta<T>,
  opciones: OpcionesPaginado = {},
): Promise<T[]> {
  const { filas, error } = await paginarPorId(base, opciones);
  if (error !== null) throw new ErrorConsulta(error);
  return filas;
}
