/**
 * Arnés de pruebas de la base: PGlite (PostgreSQL en WASM, paquete npm) con las migraciones reales
 * y un esquema `auth` de reemplazo. No instala servicios ni usa la red.
 *
 * - `crearBase()` aplica `stub_auth.sql` y todas las migraciones de `supabase/migrations/` en orden.
 * - `como(db, usuario, fn)` ejecuta `fn` dentro de una transacción con `SET LOCAL ROLE` y la
 *   identidad indicada, y la revierte al terminar: ninguna prueba ve lo que escribió la anterior.
 * - `comoDueno(db, fn)` hace lo mismo con los privilegios del dueño (para preparar datos o alterar el
 *   esquema dentro de una prueba sin que quede nada).
 * - `uuidDeterminista` y `ids` dan identificadores estables por clave natural.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

import { PGlite } from '@electric-sql/pglite';

const CARPETA_PRUEBAS = new URL('.', import.meta.url);

/** Carpeta de migraciones reales (`supabase/migrations/`). */
export const CARPETA_MIGRACIONES = new URL('../migrations/', import.meta.url);

/** Ruta del reemplazo de `auth` (vive fuera de las migraciones a propósito). */
export const ARCHIVO_STUB_AUTH = new URL('stub_auth.sql', CARPETA_PRUEBAS);

/** Error de SQL reducido a lo que las pruebas comparan. */
export interface ErrorSql {
  /** Código SQLSTATE (por ejemplo `42501`, `23505`, `23514`). */
  codigo: string;
  mensaje: string;
}

/** Códigos SQLSTATE que usan las pruebas. */
export const SQLSTATE = {
  permisoDenegado: '42501',
  unicidad: '23505',
  claveForanea: '23503',
  /** ON DELETE RESTRICT. */
  restriccionBorrado: '23001',
  restriccionCheck: '23514',
  restriccionNoNula: '23502',
} as const;

/** Conexión a la base en memoria. */
export type Db = PGlite;

/** Lo que reciben las pruebas dentro de `como`/`comoDueno`. */
export interface Cliente {
  /** Ejecuta una consulta y devuelve las filas. */
  query: <T extends object = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;
  /** Ejecuta varias sentencias sin parámetros. */
  exec: (sql: string) => Promise<void>;
  /** Ejecuta una sentencia y devuelve la cantidad de filas afectadas (UPDATE, DELETE, INSERT). */
  afectadas: (sql: string, params?: unknown[]) => Promise<number>;
  /** Devuelve el único valor de la primera columna de la primera fila. */
  valor: <T = unknown>(sql: string, params?: unknown[]) => Promise<T>;
  /** Cuenta las filas de una tabla visibles para quien ejecuta. */
  cuenta: (tabla: string, donde?: string) => Promise<number>;
  /**
   * Cambia la identidad dentro de la transacción: `null` es `anon`, un UUID es `authenticated` con
   * ese `sub`, y `'dueno'` vuelve a los privilegios del dueño (por ejemplo para preparar datos).
   */
  cambiarA: (usuario: string | null) => Promise<void>;
  /**
   * Ejecuta la sentencia dentro de un punto de guardado: si falla devuelve el error y la transacción
   * sigue utilizable; si no falla devuelve `null` y la sentencia queda aplicada.
   */
  intentar: (sql: string, params?: unknown[]) => Promise<ErrorSql | null>;
}

interface ErrorPglite {
  code?: string;
  message: string;
  position?: string;
}

function comoErrorPglite(e: unknown): ErrorPglite {
  if (e instanceof Error) {
    const { code, position } = e as Error & { code?: unknown; position?: unknown };
    return {
      message: e.message,
      ...(typeof code === 'string' ? { code } : {}),
      ...(typeof position === 'string' ? { position } : {}),
    };
  }
  return { message: String(e) };
}

/** Fija los claims del JWT y el rol de PostgreSQL de la transacción en curso. */
async function asumirIdentidad(db: Db, usuario: string | null): Promise<void> {
  if (usuario === null) {
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'anon', true)`);
    await db.exec('SET LOCAL ROLE anon');
    return;
  }
  await db.query(
    `SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`,
    [usuario],
  );
  await db.exec('SET LOCAL ROLE authenticated');
}

function crearCliente(db: Db): Cliente {
  let contador = 0;
  const cliente: Cliente = {
    query: async <T extends object>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows,
    exec: async (sql) => {
      await db.exec(sql);
    },
    afectadas: async (sql, params = []) => (await db.query(sql, params)).affectedRows ?? 0,
    valor: async <T>(sql: string, params: unknown[] = []) => {
      const { rows } = await db.query<Record<string, T>>(sql, params);
      const fila = rows[0];
      if (fila === undefined) throw new Error(`La consulta no devolvió filas: ${sql}`);
      return Object.values(fila)[0] as T;
    },
    cuenta: async (tabla, donde) => {
      const sql = `SELECT count(*)::int AS n FROM ${tabla}${donde === undefined ? '' : ` WHERE ${donde}`}`;
      return cliente.valor<number>(sql);
    },
    cambiarA: async (usuario) => {
      await db.exec('RESET ROLE');
      if (usuario === 'dueno') return;
      await asumirIdentidad(db, usuario);
    },
    intentar: async (sql, params = []) => {
      contador += 1;
      const punto = `intento_${String(contador)}`;
      await db.exec(`SAVEPOINT ${punto}`);
      try {
        await db.query(sql, params);
        await db.exec(`RELEASE SAVEPOINT ${punto}`);
        return null;
      } catch (e) {
        await db.exec(`ROLLBACK TO SAVEPOINT ${punto}`);
        await db.exec(`RELEASE SAVEPOINT ${punto}`);
        const error = comoErrorPglite(e);
        return { codigo: error.code ?? '', mensaje: error.message };
      }
    },
  };
  return cliente;
}

/** Línea (desde 1) de un archivo SQL a la que apunta la posición (desde 1) que informa PostgreSQL. */
export function lineaDePosicion(sql: string, posicion: number): number {
  return sql.slice(0, Math.max(posicion - 1, 0)).split('\n').length;
}

async function aplicarArchivo(db: Db, nombre: string, sql: string): Promise<void> {
  try {
    await db.exec(sql);
  } catch (e) {
    const error = comoErrorPglite(e);
    const linea = error.position === undefined ? undefined : lineaDePosicion(sql, Number(error.position));
    const donde = linea === undefined ? '' : `, línea ${String(linea)}`;
    throw new Error(`Migración ${nombre}${donde}: ${error.message}`, { cause: e });
  }
}

export interface OpcionesCrearBase {
  /** Carpeta de migraciones; por defecto las reales. Solo para probar migraciones rotas. */
  carpetaMigraciones?: URL;
}

/**
 * Crea una base PGlite en memoria con el esquema `auth` de reemplazo y todas las migraciones
 * aplicadas en orden de nombre. Si una migración falla, el error indica el archivo y la línea.
 */
export async function crearBase(opciones: OpcionesCrearBase = {}): Promise<Db> {
  const carpeta = opciones.carpetaMigraciones ?? CARPETA_MIGRACIONES;
  const db = new PGlite();
  await db.waitReady;
  await aplicarArchivo(db, 'stub_auth.sql', readFileSync(ARCHIVO_STUB_AUTH, 'utf8'));
  for (const nombre of listarMigraciones(carpeta)) {
    await aplicarArchivo(db, nombre, readFileSync(new URL(nombre, carpeta), 'utf8'));
  }
  return db;
}

/** Nombres de los archivos `.sql` de una carpeta de migraciones, en el orden en que se aplican. */
export function listarMigraciones(carpeta: URL = CARPETA_MIGRACIONES): string[] {
  return readdirSync(carpeta)
    .filter((nombre) => nombre.endsWith('.sql'))
    .sort();
}

/**
 * Ejecuta `fn` como el usuario indicado dentro de una transacción que siempre se revierte.
 *
 * - `usuario` es el UUID del usuario de `auth.users`; con `null` se usa el rol `anon` sin identidad.
 * - `preparar`, si se indica, corre antes con los privilegios del dueño (para armar datos que solo
 *   esa prueba necesita) y también se revierte.
 */
export async function como<T>(
  db: Db,
  usuario: string | null,
  fn: (cliente: Cliente) => Promise<T>,
  preparar?: (cliente: Cliente) => Promise<void>,
): Promise<T> {
  const cliente = crearCliente(db);
  await db.exec('BEGIN');
  try {
    if (preparar !== undefined) await preparar(cliente);
    await asumirIdentidad(db, usuario);
    return await fn(cliente);
  } finally {
    await db.exec('ROLLBACK');
  }
}

/** Igual que `como` pero con los privilegios del dueño de las tablas (superusuario de PGlite). */
export async function comoDueno<T>(db: Db, fn: (cliente: Cliente) => Promise<T>): Promise<T> {
  const cliente = crearCliente(db);
  await db.exec('BEGIN');
  try {
    return await fn(cliente);
  } finally {
    await db.exec('ROLLBACK');
  }
}

/** Cliente sobre la conexión sin transacción: lo que se escribe queda. Solo para cargar datos. */
export function clienteDeCarga(db: Db): Cliente {
  return crearCliente(db);
}

/**
 * Comprueba que `como` ejecuta con RLS aplicable: el rol actual no es superusuario ni evade RLS y
 * un usuario sin perfil no cuenta ninguna carrera. Es la comprobación del canario.
 */
export async function verificarAislamiento(cliente: Cliente): Promise<void> {
  const [rol] = await cliente.query<{ actual: string; superusuario: boolean; evadeRls: boolean }>(
    `SELECT current_user::text AS actual, r.rolsuper AS superusuario, r.rolbypassrls AS "evadeRls"
       FROM pg_roles r WHERE r.rolname = current_user`,
  );
  if (rol?.actual !== 'authenticated' || rol.superusuario || rol.evadeRls) {
    throw new Error(`El arnés no ejecuta como un usuario sujeto a RLS (rol actual: ${rol?.actual ?? 'desconocido'})`);
  }
  const carreras = await cliente.cuenta('public.carrera');
  if (carreras !== 0) {
    throw new Error(`RLS no se aplica: un usuario sin perfil ve ${String(carreras)} carreras`);
  }
}

/** UUID con formato de versión 5 derivado de una clave natural: estable entre bases y ejecuciones. */
export function uuidDeterminista(clave: string): string {
  const bytes = Buffer.from(createHash('sha256').update(clave).digest().subarray(0, 16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Clave natural de una comisión del catálogo sintético: `sede-a-prog3-c1`. */
export function claveComision(materia: string, campus: string, numero: number): string {
  return `${campus}-${materia.toLowerCase()}-c${String(numero)}`;
}

/** Identificadores deterministas por clave natural. */
export const ids = {
  carrera: (codigo: string): string => uuidDeterminista(`carrera/${codigo}`),
  campus: (alias: string): string => uuidDeterminista(`campus/${alias}`),
  periodo: (codigo: string): string => uuidDeterminista(`periodo/${codigo}`),
  materia: (codigo: string, carrera = 'TUP'): string => uuidDeterminista(`materia/${carrera}/${codigo}`),
  dictado: (materia: string, campus: string): string => uuidDeterminista(`dictado/${campus}/${materia}`),
  /** `ids.comision('PROG3', 'sede-a', 1)` es la comisión 1 de Programación III en la sede A. */
  comision: (materia: string, campus: string, numero: number): string =>
    uuidDeterminista(`comision/${claveComision(materia, campus, numero)}`),
  comisionPorClave: (clave: string): string => uuidDeterminista(`comision/${clave}`),
  actividad: (materia: string, campus: string, cmid: number): string =>
    uuidDeterminista(`actividad/${campus}/${materia}/${String(cmid)}`),
  usuario: (email: string): string => uuidDeterminista(`usuario/${email}`),
  alumno: (campus: string, moodleUserId: number): string =>
    uuidDeterminista(`alumno/${campus}/${String(moodleUserId)}`),
};
