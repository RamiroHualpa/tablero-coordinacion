/**
 * Caché del detalle de un dictado en IndexedDB: un blob por `(user_id, dictado_id, ultimo_corte)` (más
 * rápido de leer que miles de registros). Contiene nombres de alumnos, así que se guarda solo por
 * usuario y se purga al cerrar sesión. Si el navegador bloquea IndexedDB (ventana privada), todas las
 * operaciones degradan en silencio y la aplicación sigue con la caché en memoria.
 */

import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';

import type { FilasDetalle } from './tipos';

interface RegistroCache {
  clave: string;
  userId: string;
  dictadoId: string;
  corte: string;
  /** Comisiones cargadas (`todas` o la lista ordenada), para no mezclar cargas parciales. */
  comisiones: string;
  guardadoEn: string;
  filas: FilasDetalle;
}

interface EsquemaCache extends DBSchema {
  detalle: {
    key: string;
    value: RegistroCache;
    indexes: { usuario: string; usuarioDictado: [string, string] };
  };
}

export interface CacheDetalle {
  leer: (userId: string, dictadoId: string, corte: string, comisiones: string) => Promise<FilasDetalle | null>;
  guardar: (
    userId: string,
    dictadoId: string,
    corte: string,
    comisiones: string,
    filas: FilasDetalle,
  ) => Promise<void>;
  /** Borra todo lo que guardó un usuario. */
  purgarUsuario: (userId: string) => Promise<void>;
  purgarTodo: () => Promise<void>;
  /** `false` si IndexedDB no está disponible (la caché no hace nada). */
  disponible: () => Promise<boolean>;
}

const clave = (userId: string, dictadoId: string, corte: string, comisiones: string): string =>
  [userId, dictadoId, corte, comisiones].join('|');

export function crearCacheIdb(prefijo: string): CacheDetalle {
  const nombre = `${prefijo}tablero-cache`;
  let apertura: Promise<IDBPDatabase<EsquemaCache> | null> | null = null;

  const abrir = (): Promise<IDBPDatabase<EsquemaCache> | null> => {
    apertura ??= (async () => {
      try {
        if (typeof indexedDB === 'undefined') return null;
        return await openDB<EsquemaCache>(nombre, 1, {
          upgrade(db) {
            const almacen = db.createObjectStore('detalle', { keyPath: 'clave' });
            almacen.createIndex('usuario', 'userId');
            almacen.createIndex('usuarioDictado', ['userId', 'dictadoId']);
          },
        });
      } catch {
        return null;
      }
    })();
    return apertura;
  };

  /** Ejecuta una operación; ante cualquier falla de IndexedDB devuelve el valor de respaldo. */
  const seguro = async <T>(respaldo: T, operacion: (db: IDBPDatabase<EsquemaCache>) => Promise<T>): Promise<T> => {
    try {
      const db = await abrir();
      if (db === null) return respaldo;
      return await operacion(db);
    } catch {
      return respaldo;
    }
  };

  return {
    disponible: async () => (await abrir()) !== null,
    leer: (userId, dictadoId, corte, comisiones) =>
      seguro<FilasDetalle | null>(null, async (db) => {
        const registro = await db.get('detalle', clave(userId, dictadoId, corte, comisiones));
        return registro?.filas ?? null;
      }),
    guardar: async (userId, dictadoId, corte, comisiones, filas) => {
      await seguro<null>(null, async (db) => {
        const tx = db.transaction('detalle', 'readwrite');
        // Una sola versión por usuario, dictado y conjunto de comisiones: la anterior ya quedó vieja.
        const previas = await tx.store.index('usuarioDictado').getAll([userId, dictadoId]);
        for (const previa of previas) {
          if (previa.comisiones === comisiones) await tx.store.delete(previa.clave);
        }
        await tx.store.put({
          clave: clave(userId, dictadoId, corte, comisiones),
          userId,
          dictadoId,
          corte,
          comisiones,
          guardadoEn: new Date().toISOString(),
          filas,
        });
        await tx.done;
        return null;
      });
    },
    purgarUsuario: async (userId) => {
      await seguro<null>(null, async (db) => {
        const tx = db.transaction('detalle', 'readwrite');
        let cursor = await tx.store.index('usuario').openCursor(userId);
        while (cursor !== null) {
          await cursor.delete();
          cursor = await cursor.continue();
        }
        await tx.done;
        return null;
      });
    },
    purgarTodo: async () => {
      await seguro<null>(null, async (db) => {
        await db.clear('detalle');
        return null;
      });
    },
  };
}
