/** Pruebas del propio arnés: base, esquema auth de reemplazo, `como`, catálogo determinista y hechos. */

import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  CARPETA_MIGRACIONES,
  clienteDeCarga,
  como,
  comoDueno,
  crearBase,
  ids,
  lineaDePosicion,
  listarMigraciones,
  uuidDeterminista,
  type Db,
} from './arnes';
import { USUARIOS_EXTRA, cargarCatalogo, leerCatalogo } from './catalogo';
import { crearBaseConCatalogo, crearBaseDePrueba } from './fixture';
import { CANTIDADES_GESTION, CANTIDADES_HECHOS } from './hechos-minimos';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
});

afterAll(async () => {
  await db.close();
});

describe('esquema auth de reemplazo (tarea 1.1)', () => {
  const UUID = '11111111-2222-4333-8444-555555555555';

  it('auth.uid() devuelve el claim request.jwt.claim.sub', async () => {
    const uid = await como(db, UUID, (c) => c.valor<string>('SELECT auth.uid()::text'));
    expect(uid).toBe(UUID);
  });

  it('auth.uid() lee también el claim sub dentro de request.jwt.claims', async () => {
    await comoDueno(db, async (c) => {
      await c.exec(`SELECT set_config('request.jwt.claims', '{"sub": "${UUID}", "role": "authenticated"}', true)`);
      expect(await c.valor<string>('SELECT auth.uid()::text')).toBe(UUID);
      expect(await c.valor<string>('SELECT auth.role()')).toBe('authenticated');
      expect(await c.valor<string>(`SELECT auth.jwt() ->> 'sub'`)).toBe(UUID);
    });
  });

  it('auth.uid() devuelve nulo sin claim', async () => {
    expect(await comoDueno(db, (c) => c.valor('SELECT auth.uid()'))).toBeNull();
    expect(await como(db, null, (c) => c.valor('SELECT auth.uid()'))).toBeNull();
  });

  it('crea los tres roles y auth.users', async () => {
    const roles = await comoDueno(db, (c) =>
      c.query<{ rolname: string }>(
        `SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') ORDER BY rolname`,
      ),
    );
    expect(roles.map((r) => r.rolname)).toEqual(['anon', 'authenticated', 'service_role']);
  });
});

describe('crearBase (tarea 1.2 y spec)', () => {
  it('aplica el esquema y las migraciones en menos de 5 segundos', async () => {
    // Hasta tres intentos: un pico de CPU de otro proceso no debe hacer fallar la prueba; lo que se
    // verifica es que la base queda lista dentro del límite cuando la máquina no está saturada.
    const duraciones: number[] = [];
    let tablas = 0;
    for (let intento = 0; intento < 3 && !duraciones.some((d) => d < 5000); intento += 1) {
      const inicio = performance.now();
      const otra = await crearBase();
      duraciones.push(performance.now() - inicio);
      tablas = await comoDueno(otra, (c) => c.cuenta('pg_tables', `schemaname = 'public'`));
      await otra.close();
    }
    expect(tablas).toBe(23);
    expect(Math.min(...duraciones)).toBeLessThan(5000);
  });

  it('una migración rota hace fallar crearBase indicando archivo y línea', async () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'migraciones-rotas-'));
    try {
      mkdirSync(carpeta, { recursive: true });
      copyFileSync(new URL('20261201000100_utilidades.sql', CARPETA_MIGRACIONES), join(carpeta, '20261201000100_utilidades.sql'));
      writeFileSync(join(carpeta, '20261201000200_rota.sql'), '-- primera línea\n-- segunda línea\nSELECT 1;\nCREATE TABL mala (x int);\n');
      await expect(crearBase({ carpetaMigraciones: pathToFileURL(`${carpeta}/`) })).rejects.toThrow(
        /Migración 20261201000200_rota\.sql, línea 4: /,
      );
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  });

  it('lineaDePosicion cuenta desde 1', () => {
    expect(lineaDePosicion('a\nb\nc', 1)).toBe(1);
    expect(lineaDePosicion('a\nb\nc', 3)).toBe(2);
    expect(lineaDePosicion('a\nb\nc', 5)).toBe(3);
  });
});

describe('como: aislamiento entre pruebas (tarea 1.2)', () => {
  it('una escritura dentro de como no es visible en la prueba siguiente', async () => {
    const admin = ids.usuario('admin@example.edu');
    const antes = await como(db, admin, (c) => c.cuenta('public.carrera'));
    await como(db, admin, async (c) => {
      await c.exec(`INSERT INTO public.carrera (codigo, nombre) VALUES ('TEMP', 'Temporal')`);
      expect(await c.cuenta('public.carrera')).toBe(antes + 1);
    });
    expect(await como(db, admin, (c) => c.cuenta('public.carrera'))).toBe(antes);
  });

  it('revierte aunque la función falle y la base sigue utilizable', async () => {
    await expect(
      como(db, ids.usuario('admin@example.edu'), async (c) => {
        await c.exec(`INSERT INTO public.carrera (codigo, nombre) VALUES ('TEMP', 'Temporal')`);
        throw new Error('falla a propósito');
      }),
    ).rejects.toThrow('falla a propósito');
    expect(await comoDueno(db, (c) => c.cuenta('public.carrera', `codigo = 'TEMP'`))).toBe(0);
  });

  it('intentar devuelve el error y la transacción sigue utilizable', async () => {
    await como(db, ids.usuario('admin@example.edu'), async (c) => {
      const error = await c.intentar(`INSERT INTO public.carrera (codigo, nombre) VALUES ('TUP', 'Repetida')`);
      expect(error?.codigo).toBe('23505');
      expect(await c.cuenta('public.carrera')).toBe(2);
    });
  });

  it('cambiarA cambia de identidad dentro de la misma transacción', async () => {
    await como(db, null, async (c) => {
      expect(await c.valor<string>('SELECT current_user::text')).toBe('anon');
      await c.cambiarA(ids.usuario('coord.tup@example.edu'));
      expect(await c.valor<string>('SELECT current_user::text')).toBe('authenticated');
      expect(await c.cuenta('public.carrera')).toBe(1);
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.carrera')).toBe(2);
    });
  });
});

describe('cargarCatalogo y agregarCarreraAjena (tarea 1.3)', () => {
  it('dos bases distintas generan los mismos UUID', async () => {
    const otra = await crearBaseConCatalogo();
    try {
      const consulta = `SELECT id::text AS id FROM public.comision ORDER BY id`;
      const a = await comoDueno(db, (c) => c.query<{ id: string }>(consulta));
      const b = await comoDueno(otra, (c) => c.query<{ id: string }>(consulta));
      // La base completa suma la comisión de la carrera ajena.
      expect(a.length).toBe(b.length + 1);
      for (const fila of b) expect(a.map((x) => x.id)).toContain(fila.id);
      expect(b.map((x) => x.id)).toContain(ids.comision('PROG3', 'sede-a', 1));
    } finally {
      await otra.close();
    }
  });

  it('uuidDeterminista es estable y tiene formato de versión 5', () => {
    const uuid = uuidDeterminista('comision/sede-a-prog3-c1');
    expect(uuid).toBe(uuidDeterminista('comision/sede-a-prog3-c1'));
    expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuidDeterminista('otra')).not.toBe(uuid);
  });

  it('carga el catálogo sintético completo, con sus usuarios y alcances', async () => {
    const conteos = await comoDueno(db, async (c) => ({
      carreras: await c.cuenta('public.carrera'),
      campus: await c.cuenta('public.campus'),
      materias: await c.cuenta('public.materia'),
      dictados: await c.cuenta('public.dictado'),
      comisiones: await c.cuenta('public.comision'),
      docentes: await c.cuenta('public.docente_comision'),
      actividades: await c.cuenta('public.actividad'),
      perfiles: await c.cuenta('public.perfil'),
      alcances: await c.cuenta('public.alcance'),
    }));
    expect(conteos).toEqual({
      carreras: 2,
      campus: 2,
      materias: 5,
      dictados: 9,
      comisiones: 20,
      docentes: 39,
      actividades: 115,
      perfiles: 30,
      alcances: 32,
    });
  });

  it('el catálogo solo usa correos @example.edu', async () => {
    const correos = await comoDueno(db, (c) => c.query<{ email: string }>('SELECT email FROM auth.users'));
    expect(correos.length).toBeGreaterThan(0);
    for (const { email } of correos) expect(email).toMatch(/@example\.edu$/);
  });

  it('cargar el catálogo dos veces en la misma base falla por unicidad', async () => {
    const aparte = await crearBase();
    try {
      const cliente = clienteDeCarga(aparte);
      await cargarCatalogo(cliente, leerCatalogo());
      await expect(cargarCatalogo(cliente, leerCatalogo())).rejects.toThrow();
    } finally {
      await aparte.close();
    }
  });

  it('el usuario sin perfil existe en auth.users y no tiene perfil', async () => {
    const id = ids.usuario(USUARIOS_EXTRA.sinPerfil);
    const [usuarios, perfiles] = await comoDueno(db, async (c) => [
      await c.cuenta('auth.users', `id = '${id}'`),
      await c.cuenta('public.perfil', `user_id = '${id}'`),
    ]);
    expect([usuarios, perfiles]).toEqual([1, 0]);
  });
});

describe('hechos mínimos (tarea 1.4)', () => {
  it('deja los conteos esperados con privilegios de dueño', async () => {
    const conteos = await comoDueno(db, async (c) => {
      const resultado: Record<string, number> = {};
      for (const tabla of [...Object.keys(CANTIDADES_HECHOS), ...Object.keys(CANTIDADES_GESTION)]) {
        resultado[tabla] = await c.cuenta(`public.${tabla}`);
      }
      return resultado;
    });
    expect(conteos).toEqual({ ...CANTIDADES_HECHOS, ...CANTIDADES_GESTION });
  });

  it('un alumno cursa en las dos comisiones y los otros en una', async () => {
    const filas = await comoDueno(db, (c) =>
      c.query<{ moodle_user_id: number; comisiones: number }>(
        `SELECT a.moodle_user_id, count(*)::int AS comisiones
           FROM public.alumno a JOIN public.inscripcion i ON i.alumno_id = a.id
          GROUP BY a.moodle_user_id ORDER BY a.moodle_user_id`,
      ),
    );
    expect(filas.map((f) => f.comisiones)).toEqual([1, 1, 2, 1, 1]);
  });
});

describe('migraciones del repositorio', () => {
  it('hay migraciones y todas llevan el prefijo de su change (3: 20261201, 4: 20261202, 7: 20261203, 13: 20261213)', () => {
    const nombres = listarMigraciones();
    expect(nombres.filter((n) => n.startsWith('20261201')).length).toBeGreaterThanOrEqual(7);
    for (const nombre of nombres) expect(nombre).toMatch(/^(2026120[123]|20261213)\d{6}_[a-z_]+\.sql$/);
  });
});
