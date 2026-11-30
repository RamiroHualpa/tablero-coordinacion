/**
 * Canario de RLS: primera prueba de la suite (el nombre del archivo ordena antes que los demás).
 * Si PGlite cambiara su semántica de roles o `como` se ejecutara con privilegios de superusuario,
 * RLS se evadiría y todas las pruebas de aislamiento aprobarían en falso: este archivo lo detecta.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, comoDueno, ids, verificarAislamiento, type Db } from './arnes';
import { crearBaseDePrueba } from './fixture';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
});

afterAll(async () => {
  await db.close();
});

describe('canario de RLS', () => {
  it('con datos cargados, un usuario sin perfil cuenta cero carreras', async () => {
    const total = await comoDueno(db, (c) => c.cuenta('public.carrera'));
    expect(total).toBeGreaterThan(0);
    const visibles = await como(db, ids.usuario('sin.perfil@example.edu'), (c) => c.cuenta('public.carrera'));
    expect(visibles).toBe(0);
  });

  it('dentro de como el rol es authenticated, no superusuario y no evade RLS', async () => {
    await como(db, ids.usuario('sin.perfil@example.edu'), async (c) => {
      expect(await c.valor<string>('SELECT current_user::text')).toBe('authenticated');
      expect(await c.valor<boolean>('SELECT rolsuper FROM pg_roles WHERE rolname = current_user')).toBe(false);
      expect(await c.valor<boolean>('SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user')).toBe(false);
      await verificarAislamiento(c);
    });
  });

  it('sin usuario el rol es anon', async () => {
    await como(db, null, async (c) => {
      expect(await c.valor<string>('SELECT current_user::text')).toBe('anon');
      expect(await c.valor('SELECT auth.uid()')).toBeNull();
    });
  });

  it('la comprobación falla si se ejecuta como superusuario', async () => {
    await comoDueno(db, async (c) => {
      await expect(verificarAislamiento(c)).rejects.toThrow(/no ejecuta como un usuario sujeto a RLS/);
    });
  });
});
