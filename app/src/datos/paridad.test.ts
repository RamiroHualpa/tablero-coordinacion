// @vitest-environment node
/**
 * Paridad entre el cliente demo y la base real (PGlite con las migraciones del change 3): las mismas
 * consultas devuelven lo mismo y el filtrado por alcance del demo equivale a RLS, para cada rol.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { comoDueno } from '../../../supabase/pruebas/arnes';
import type { Db } from '../../../supabase/pruebas/arnes';
import { crearBaseDePrueba } from '../../../supabase/pruebas/fixture';
import { ROLES_DE_PRUEBA, usuarioDe } from '../../../supabase/pruebas/matriz';
import { crearClientePglite } from '../pruebas/clientePglite';
import { crearClienteDemo } from './cliente-demo';
import type { ClienteDemo, SeedDemo } from './cliente-demo';
import type { ClienteDatos } from './cliente';
import { NOMBRES_DE_TABLA } from './tipos';

let db: Db;
let demo: ClienteDemo;

beforeAll(async () => {
  db = await crearBaseDePrueba();
  const tablas: Record<string, unknown[]> = {};
  await comoDueno(db, async (c) => {
    for (const tabla of NOMBRES_DE_TABLA) {
      const filas = await c.query<{ fila: unknown }>(`SELECT to_jsonb(t) AS fila FROM public.${tabla} t`);
      tablas[tabla] = filas.map((f) => f.fila);
    }
  });
  const seed = {
    meta: { version: 1, generado_por: 'prueba', semilla: 0, referencia: '2026-11-20T13:00:00Z', descripcion: 'paridad' },
    usuarios: [],
    perfiles_demo: ROLES_DE_PRUEBA.map((rol) => ({ clave: rol, user_id: usuarioDe(rol), etiqueta: rol })),
    tablas,
  } as unknown as SeedDemo;
  demo = crearClienteDemo(seed, 'admin');
}, 180_000);

afterAll(async () => {
  await db.close();
});

/** Filas canónicas y ordenadas para comparar sin depender del orden de la base. */
function canon(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canon).join(',')}]`;
  if (valor !== null && typeof valor === 'object') {
    const campos = Object.entries(valor).sort(([a], [b]) => a.localeCompare(b));
    return `{${campos.map(([k, v]) => `${JSON.stringify(k)}:${canon(v)}`).join(',')}}`;
  }
  return JSON.stringify(valor);
}

function canonicas(filas: readonly unknown[] | null): string[] {
  return (filas ?? []).map(canon).sort();
}

function comoRol(rol: (typeof ROLES_DE_PRUEBA)[number]): { demo: ClienteDatos; real: ClienteDatos } {
  demo.verComo(rol);
  return { demo, real: crearClientePglite(db, usuarioDe(rol)) };
}

describe('paridad demo contra PGlite: filtrado por alcance (RLS)', () => {
  for (const rol of ROLES_DE_PRUEBA) {
    it(`el rol ${rol} ve las mismas filas en las 22 tablas`, async () => {
      const { demo: d, real: r } = comoRol(rol);
      for (const tabla of NOMBRES_DE_TABLA) {
        const [a, b] = await Promise.all([d.from(tabla).select('*'), r.from(tabla).select('*')]);
        expect(a.error, tabla).toBeNull();
        expect(b.error, tabla).toBeNull();
        expect(canonicas(a.data), `${rol} · ${tabla}`).toEqual(canonicas(b.data));
      }
    }, 60_000);
  }

  it('perfiles_del_alcance() devuelve los mismos perfiles', async () => {
    for (const rol of ROLES_DE_PRUEBA) {
      const { demo: d, real: r } = comoRol(rol);
      const [a, b] = await Promise.all([d.rpc<unknown[]>('perfiles_del_alcance'), r.rpc<unknown[]>('perfiles_del_alcance')]);
      expect(canonicas(a.data), rol).toEqual(canonicas(b.data));
    }
  }, 60_000);
});

describe('paridad demo contra PGlite: operadores', () => {
  const casos: { nombre: string; consulta: (c: ClienteDatos) => PromiseLike<{ data: unknown; count: number | null }> }[] = [
    { nombre: 'eq + select de columnas', consulta: (c) => c.from('comision').select('id,nombre').eq('estado', 'activa').order('id') },
    {
      nombre: 'in',
      consulta: (c) => c.from('carrera').select('*').in('codigo', ['TUP', 'OTR', 'NADA']).order('id'),
    },
    { nombre: 'gt sobre id con límite (paginación por clave)', consulta: (c) => c.from('inscripcion').select('*').gt('id', '80000000-0000-0000-0000-000000000000').order('id').limit(3) },
    { nombre: 'gte y lte numéricos', consulta: (c) => c.from('resultado').select('id,nota').gte('nota', 40).lte('nota', 90).order('id') },
    { nombre: 'lt sobre fecha', consulta: (c) => c.from('snapshot').select('id,fecha_corte').lt('fecha_corte', '2030-01-01T00:00:00Z').order('id') },
    { nombre: 'ilike', consulta: (c) => c.from('alumno').select('id,apellido').ilike('apellido', '%a%').order('id') },
    { nombre: 'is null', consulta: (c) => c.from('resultado').select('id').is('nota', null).order('id') },
    { nombre: 'neq', consulta: (c) => c.from('actividad').select('id').neq('tipo', 'tp').order('id') },
    { nombre: 'orden descendente + range', consulta: (c) => c.from('actividad').select('id,titulo').order('id', { ascending: false }).range(2, 6) },
    { nombre: 'conteo exacto', consulta: (c) => c.from('resultado').select('*', { count: 'exact' }).order('id').range(0, 4) },
    { nombre: 'conteo exacto solo cabecera', consulta: (c) => c.from('inscripcion').select('id', { count: 'exact', head: true }) },
  ];
  for (const rol of ['admin', 'coordinacionMateria', 'tutor', 'lecturaSinAlcances'] as const) {
    for (const caso of casos) {
      it(`${rol}: ${caso.nombre}`, async () => {
        const { demo: d, real: r } = comoRol(rol);
        const [a, b] = await Promise.all([caso.consulta(d), caso.consulta(r)]);
        expect(JSON.stringify(a.data)).toEqual(JSON.stringify(b.data));
        expect(a.count).toEqual(b.count);
      }, 30_000);
    }
  }
});
