/**
 * Índices con el volumen esperado: 90 000 resultados vigentes por periodo. La consulta de los
 * resultados de una comisión debe usar el índice por `comision_id`, también cuando la hace un tutor
 * a través de las políticas de RLS.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { clienteDeCarga, como, comoDueno, ids, type Cliente, type Db } from './arnes';
import { crearBaseConCatalogo } from './fixture';
import { MATERIA_HECHOS, CAMPUS_HECHOS } from './hechos-minimos';

let db: Db;
let comisionObjetivo: string;

const COMISIONES = 120;
const ALUMNOS_POR_COMISION = 25;
const ACTIVIDADES = 30;

async function cargarVolumen(c: Cliente): Promise<void> {
  const dictado = ids.dictado(MATERIA_HECHOS, CAMPUS_HECHOS);
  const campus = ids.campus(CAMPUS_HECHOS);
  await c.query(
    `INSERT INTO public.comision (dictado_id, moodle_group_id, nombre)
     SELECT $1, 500000 + g, 'Volumen ' || g FROM generate_series(1, $2::int) g`,
    [dictado, COMISIONES],
  );
  await c.query(
    `INSERT INTO public.alumno (campus_id, moodle_user_id, apellido, nombres)
     SELECT $1, 600000 + g, 'Volumen-Prueba ' || g, 'N' FROM generate_series(1, $2::int) g`,
    [campus, COMISIONES * ALUMNOS_POR_COMISION],
  );
  await c.query(
    `INSERT INTO public.inscripcion (alumno_id, comision_id)
     SELECT a.id, k.id
       FROM (SELECT id, row_number() OVER (ORDER BY moodle_user_id) AS n
               FROM public.alumno WHERE moodle_user_id > 600000) a
       JOIN (SELECT id, row_number() OVER (ORDER BY moodle_group_id) AS n
               FROM public.comision WHERE moodle_group_id > 500000) k
         ON k.n = (a.n - 1) / $1::int + 1`,
    [ALUMNOS_POR_COMISION],
  );
  await c.query(
    `INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo)
     SELECT $1, 900000 + g, 'assign', 'Volumen ' || g FROM generate_series(1, $2::int) g`,
    [dictado, ACTIVIDADES],
  );
  await c.query(
    `INSERT INTO public.snapshot (dictado_id, comision_id, fecha_corte, modo, version_contrato, herramienta, hash, estado)
     SELECT $1, id, now(), 'coordinacion', '1.0.0', 'volumen', repeat('d', 64), 'aplicado'
       FROM public.comision WHERE moodle_group_id = 500001`,
    [dictado],
  );
  await c.query(
    `INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, correccion, snapshot_id)
     SELECT i.id, a.id, i.comision_id, 'entregada', 'pendiente', (SELECT id FROM public.snapshot WHERE hash = repeat('d', 64))
       FROM public.inscripcion i
      CROSS JOIN public.actividad a
      WHERE a.cmid > 900000 AND i.comision_id IN (SELECT id FROM public.comision WHERE moodle_group_id > 500000)`,
  );
  await c.exec('ANALYZE');
}

beforeAll(async () => {
  db = await crearBaseConCatalogo();
  await cargarVolumen(clienteDeCarga(db));
  comisionObjetivo = await comoDueno(db, (c) =>
    c.valor<string>(`SELECT id::text FROM public.comision WHERE moodle_group_id = 500050`),
  );
}, 120_000);

afterAll(async () => {
  await db.close();
});

async function plan(c: Cliente, consulta: string, params: unknown[]): Promise<string> {
  const filas = await c.query<Record<string, string>>(`EXPLAIN ${consulta}`, params);
  return filas.map((f) => Object.values(f)[0]).join('\n');
}

describe('volumen esperado: 90 000 resultados', () => {
  it('hay 90 000 resultados cargados', async () => {
    expect(await comoDueno(db, (c) => c.cuenta('public.resultado'))).toBe(COMISIONES * ALUMNOS_POR_COMISION * ACTIVIDADES);
  });

  it('los resultados de una comisión usan el índice por comision_id y no un recorrido secuencial', async () => {
    const texto = await comoDueno(db, (c) =>
      plan(c, 'SELECT * FROM public.resultado WHERE comision_id = $1', [comisionObjetivo]),
    );
    expect(texto).toMatch(/Index Scan|Bitmap Index Scan|Index Only Scan/);
    expect(texto).not.toMatch(/Seq Scan on resultado/);
    expect(texto).toMatch(/resultado_comision_idx/);
  });

  it('un tutor con alcance sobre esa comisión también las lee por el índice', async () => {
    const texto = await como(
      db,
      ids.usuario('tutor.vol@example.edu'),
      (c) => plan(c, 'SELECT * FROM public.resultado WHERE comision_id = $1', [comisionObjetivo]),
      async (c) => {
        await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'tutor.vol@example.edu')`, [ids.usuario('tutor.vol@example.edu')]);
        await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Tutor volumen Ficticio', 'tutor')`, [ids.usuario('tutor.vol@example.edu')]);
        await c.query(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'comision', $2)`, [ids.usuario('tutor.vol@example.edu'), comisionObjetivo]);
      },
    );
    expect(texto).not.toMatch(/Seq Scan on resultado/);
  });

  it('el tutor lee solo las filas de su comisión con ese volumen', async () => {
    const usuario = ids.usuario('tutor.vol@example.edu');
    const total = await como(
      db,
      usuario,
      (c) => c.cuenta('public.resultado'),
      async (c) => {
        await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'tutor.vol@example.edu')`, [usuario]);
        await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Tutor volumen Ficticio', 'tutor')`, [usuario]);
        await c.query(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'comision', $2)`, [usuario, comisionObjetivo]);
      },
    );
    expect(total).toBe(ALUMNOS_POR_COMISION * ACTIVIDADES);
  });
});
