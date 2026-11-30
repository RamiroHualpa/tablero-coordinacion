/**
 * Spec mantenimiento-programado (change 13): `ping()` es la llamada del keepalive. Devuelve la hora del
 * servidor, no lee tablas y es la ÚNICA función de `public` que ejecuta `anon`.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, comoDueno, crearBase, ids, type Db } from './arnes';

let db: Db;

beforeAll(async () => {
  db = await crearBase();
});

afterAll(async () => {
  await db.close();
});

describe('ping()', () => {
  it('anon la ejecuta y recibe la hora del servidor', async () => {
    const hora = await como(db, null, (c) => c.valor<Date>('SELECT public.ping()'));
    expect(Math.abs(new Date(hora).getTime() - Date.now())).toBeLessThan(60_000);
  });

  it('un usuario autenticado también la ejecuta', async () => {
    const hora = await como(db, ids.usuario('cualquiera@example.edu'), (c) => c.valor<Date>('SELECT public.ping()'));
    expect(Math.abs(new Date(hora).getTime() - Date.now())).toBeLessThan(60_000);
  });

  it('PUBLIC no la ejecuta por herencia: los privilegios son explícitos para anon y authenticated', async () => {
    const acl = await comoDueno(db, (c) =>
      c.query<{ grantee: string }>(
        `SELECT coalesce(r.rolname, 'PUBLIC') AS grantee
           FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
           LEFT JOIN pg_roles r ON r.oid = a.grantee
          WHERE p.oid = 'public.ping()'::regprocedure AND a.privilege_type = 'EXECUTE'
          ORDER BY 1`,
      ),
    );
    expect(acl.map((f) => f.grantee)).not.toContain('PUBLIC');
    expect(acl.map((f) => f.grantee)).toEqual(expect.arrayContaining(['anon', 'authenticated']));
  });

  it('no recibe parámetros ni lee tablas: el cuerpo es solo now()', async () => {
    const [f] = await comoDueno(db, (c) =>
      c.query<{ args: number; cuerpo: string; definer: boolean; config: string[] | null; volatil: string }>(
        `SELECT p.pronargs::int AS args, p.prosrc AS cuerpo, p.prosecdef AS definer,
                p.proconfig AS config, p.provolatile::text AS volatil
           FROM pg_proc p WHERE p.oid = 'public.ping()'::regprocedure`,
      ),
    );
    expect(f?.args).toBe(0);
    expect(f?.cuerpo.trim()).toBe('SELECT now()');
    expect(f?.volatil).toBe('s');
    // Convención del modelo para las funciones que se abren a la API.
    expect(f?.definer).toBe(true);
    expect(f?.config?.some((c) => /^search_path=public, pg_temp$/.test(c))).toBe(true);
  });

  it('es la única función de public que ejecuta anon, y anon sigue sin tablas', async () => {
    await comoDueno(db, async (c) => {
      const funciones = await c.query<{ proname: string }>(
        `SELECT p.proname FROM pg_proc p
          WHERE p.pronamespace IN ('public'::regnamespace, 'calculo'::regnamespace)
            AND has_function_privilege('anon', p.oid, 'EXECUTE')`,
      );
      expect(funciones.map((f) => f.proname)).toEqual(['ping']);
      const tablas = await c.cuenta(
        'information_schema.table_privileges',
        `grantee = 'anon' AND table_schema = 'public'`,
      );
      expect(tablas).toBe(0);
    });
  });
});
