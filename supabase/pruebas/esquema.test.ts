/**
 * Spec esquema-de-datos: convenciones, unicidades, dominios, valores por defecto, claves foráneas,
 * índices y reproducibilidad de las migraciones. Se escribe con privilegios de dueño dentro de
 * `comoDueno`, que siempre revierte: acá se prueba el modelo, no las políticas.
 */

import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CARPETA_MIGRACIONES, comoDueno, ids, listarMigraciones, SQLSTATE, type Cliente, type Db, type ErrorSql } from './arnes';
import { crearBaseDePrueba } from './fixture';
import { MATERIA_HECHOS, CAMPUS_HECHOS } from './hechos-minimos';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
});

afterAll(async () => {
  await db.close();
});

const dictado = ids.dictado(MATERIA_HECHOS, CAMPUS_HECHOS);
const comisionA = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 1);
const comisionB = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 2);
const campusA = ids.campus('sede-a');
const campusB = ids.campus('sede-b');
const periodo = ids.periodo('2026-2C');

/** Verifica que la sentencia falle con el SQLSTATE indicado. */
async function debeFallar(c: Cliente, sql: string, codigo: string, params: unknown[] = []): Promise<void> {
  const error = await c.intentar(sql, params);
  expect(error, `se esperaba el error ${codigo} en: ${sql}`).not.toBeNull();
  expect(error?.codigo).toBe(codigo);
}

describe('convenciones de tablas', () => {
  it('actualizado_en se sella en cada UPDATE y creado_en no cambia', async () => {
    await comoDueno(db, async (c) => {
      const id = ids.actividad('PROG3', 'sede-a', 123456);
      await c.query(
        `INSERT INTO public.actividad (id, dictado_id, cmid, modulo, titulo, creado_en, actualizado_en)
         VALUES ($1, $2, 123456, 'assign', 'Vieja', '2020-01-01T00:00:00Z', '2020-01-01T00:00:00Z')`,
        [id, dictado],
      );
      await c.query(`UPDATE public.actividad SET tipo = 'tp', creado_en = '2030-01-01T00:00:00Z' WHERE id = $1`, [id]);
      const [fila] = await c.query<{ creado_en: Date; actualizado_en: Date; ahora: Date }>(
        `SELECT creado_en, actualizado_en, now() AS ahora FROM public.actividad WHERE id = $1`,
        [id],
      );
      expect(fila?.creado_en.toISOString()).toBe('2020-01-01T00:00:00.000Z');
      expect(fila?.actualizado_en.getTime()).toBe(fila?.ahora.getTime());
    });
  });

  it('asigna un UUID cuando no se indica id', async () => {
    await comoDueno(db, async (c) => {
      const [fila] = await c.query<{ id: string }>(
        `INSERT INTO public.carrera (codigo, nombre) VALUES ('NUEVA', 'Carrera nueva') RETURNING id::text AS id`,
      );
      expect(fila?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    });
  });

  it('creado_en y actualizado_en tienen valor por defecto', async () => {
    await comoDueno(db, async (c) => {
      const [fila] = await c.query<{ creado_en: Date | null; actualizado_en: Date | null }>(
        `INSERT INTO public.campus (alias, url, sede) VALUES ('sede-c', 'https://campus-c.example.edu', 'Sede C')
         RETURNING creado_en, actualizado_en`,
      );
      expect(fila?.creado_en).toBeInstanceOf(Date);
      expect(fila?.actualizado_en).toBeInstanceOf(Date);
    });
  });
});

describe('catálogo académico: unicidades', () => {
  it('carrera.codigo, campus.alias y periodo.codigo son únicos', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(c, `INSERT INTO public.carrera (codigo, nombre) VALUES ('TUP', 'Otra')`, SQLSTATE.unicidad);
      await debeFallar(c, `INSERT INTO public.campus (alias, url, sede) VALUES ('sede-a', 'https://x.example.edu', 'X')`, SQLSTATE.unicidad);
      await debeFallar(
        c,
        `INSERT INTO public.periodo (codigo, nombre, inicio, fin) VALUES ('2026-2C', 'Otro', '2026-08-01', '2026-12-01')`,
        SQLSTATE.unicidad,
      );
    });
  });

  it('el código de materia es único por carrera pero se puede repetir en otra', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(
        c,
        `INSERT INTO public.materia (carrera_id, codigo, nombre) VALUES ($1, 'PROG1', 'Repetida')`,
        SQLSTATE.unicidad,
        [ids.carrera('TUP')],
      );
      expect(
        await c.intentar(`INSERT INTO public.materia (carrera_id, codigo, nombre) VALUES ($1, 'PROG1', 'En otra carrera')`, [
          ids.carrera('OTR'),
        ]),
      ).toBeNull();
    });
  });

  it('curso de Moodle repetido en un campus se rechaza', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(
        c,
        `INSERT INTO public.dictado (materia_id, periodo_id, campus_id, moodle_course_id, nombre_curso)
         VALUES ($1, $2, $3, 9002, 'Duplicado')`,
        SQLSTATE.unicidad,
        [ids.materia('PROG3'), periodo, campusA],
      );
    });
  });

  it('mismo curso de Moodle en otro campus se acepta', async () => {
    await comoDueno(db, async (c) => {
      // 9002 es el curso de PROG3 en la sede A; la sede B no tiene un dictado con ese número.
      expect(
        await c.intentar(
          `INSERT INTO public.dictado (materia_id, periodo_id, campus_id, moodle_course_id, nombre_curso)
           VALUES ($1, $2, $3, 9002, 'Mismo número en otra sede')`,
          [ids.materia('PROG3'), periodo, campusB],
        ),
      ).toBeNull();
    });
  });

  it('comision, docente_comision y actividad son únicos por su clave de Moodle', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(
        c,
        `INSERT INTO public.comision (dictado_id, moodle_group_id, nombre) VALUES ($1, 90201, 'Repetida')`,
        SQLSTATE.unicidad,
        [dictado],
      );
      await debeFallar(
        c,
        `INSERT INTO public.docente_comision (comision_id, moodle_user_id, nombre, rol) VALUES ($1, 902001, 'Repetido', 'tutor')`,
        SQLSTATE.unicidad,
        [comisionA],
      );
      const [{ cmid }] = await c.query<{ cmid: number }>(`SELECT cmid FROM public.actividad WHERE dictado_id = $1 LIMIT 1`, [
        dictado,
      ]) as [{ cmid: number }];
      await debeFallar(
        c,
        `INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo) VALUES ($1, $2, 'assign', 'Repetida')`,
        SQLSTATE.unicidad,
        [dictado, cmid],
      );
    });
  });
});

describe('catálogo académico: dominios', () => {
  it('rechaza estados, módulos, tipos y roles fuera de dominio', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(c, `UPDATE public.dictado SET estado = 'pausado' WHERE id = $1`, SQLSTATE.restriccionCheck, [dictado]);
      await debeFallar(c, `UPDATE public.comision SET estado = 'pausada' WHERE id = $1`, SQLSTATE.restriccionCheck, [comisionA]);
      await debeFallar(
        c,
        `INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo) VALUES ($1, 1, 'scorm', 'x')`,
        SQLSTATE.restriccionCheck,
        [dictado],
      );
      await debeFallar(
        c,
        `INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo, tipo) VALUES ($1, 1, 'assign', 'x', 'taller')`,
        SQLSTATE.restriccionCheck,
        [dictado],
      );
      await debeFallar(
        c,
        `INSERT INTO public.docente_comision (comision_id, moodle_user_id, nombre, rol) VALUES ($1, 1, 'x', 'director')`,
        SQLSTATE.restriccionCheck,
        [comisionA],
      );
      await debeFallar(
        c,
        `INSERT INTO public.periodo (codigo, nombre, inicio, fin) VALUES ('X', 'X', '2026-12-01', '2026-08-01')`,
        SQLSTATE.restriccionCheck,
      );
    });
  });

  it('acepta todos los tipos de actividad de la spec', async () => {
    await comoDueno(db, async (c) => {
      let cmid = 880000;
      for (const tipo of ['tp', 'parcial', 'recuperatorio', 'tpi', 'cierre_unidad', 'cuestionario', 'otro']) {
        cmid += 1;
        expect(
          await c.intentar(`INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo, tipo) VALUES ($1, $2, 'assign', 'x', $3)`, [
            dictado,
            cmid,
            tipo,
          ]),
        ).toBeNull();
      }
    });
  });
});

describe('clasificación de actividades', () => {
  it('una actividad recién descubierta queda sin clasificar', async () => {
    await comoDueno(db, async (c) => {
      const [fila] = await c.query(
        `INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo) VALUES ($1, 880100, 'assign', 'Nueva') RETURNING *`,
        [dictado],
      );
      expect(fila).toMatchObject({
        tipo: 'otro',
        obligatoria: false,
        incluida: false,
        clasificada: false,
        visible: true,
        clave: null,
        aprobacion_min: null,
        aprobacion_etiquetas: null,
      });
    });
  });

  it('la clave es única por dictado cuando no es nula', async () => {
    await comoDueno(db, async (c) => {
      await c.query(`INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo, clave) VALUES ($1, 880201, 'assign', 'a', 'tp_u1')`, [dictado]);
      await debeFallar(
        c,
        `INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo, clave) VALUES ($1, 880202, 'assign', 'b', 'tp_u1')`,
        SQLSTATE.unicidad,
        [dictado],
      );
      // Otro dictado puede reutilizar la clave; varias actividades sin clave conviven.
      expect(
        await c.intentar(`INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo, clave) VALUES ($1, 880203, 'assign', 'c', 'tp_u1')`, [
          ids.dictado('PROG2', 'sede-a'),
        ]),
      ).toBeNull();
      expect(await c.intentar(`INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo) VALUES ($1, 880204, 'assign', 'd')`, [dictado])).toBeNull();
      expect(await c.intentar(`INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo) VALUES ($1, 880205, 'assign', 'e')`, [dictado])).toBeNull();
    });
  });

  it('aprobacion_etiquetas conserva la lista de etiquetas', async () => {
    await comoDueno(db, async (c) => {
      await c.query(
        `INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo, tipo, aprobacion_etiquetas)
         VALUES ($1, 880300, 'assign', 'Cierre', 'cierre_unidad', '{Aprobado}')`,
        [dictado],
      );
      const [fila] = await c.query<{ aprobacion_etiquetas: string[] }>(
        `SELECT aprobacion_etiquetas FROM public.actividad WHERE dictado_id = $1 AND cmid = 880300`,
        [dictado],
      );
      expect(fila?.aprobacion_etiquetas).toEqual(['Aprobado']);
      await c.query(`UPDATE public.actividad SET aprobacion_etiquetas = '{Aprobado,Aprobado con mérito}' WHERE dictado_id = $1 AND cmid = 880300`, [dictado]);
      const [otra] = await c.query<{ aprobacion_etiquetas: string[] }>(
        `SELECT aprobacion_etiquetas FROM public.actividad WHERE dictado_id = $1 AND cmid = 880300`,
        [dictado],
      );
      expect(otra?.aprobacion_etiquetas).toEqual(['Aprobado', 'Aprobado con mérito']);
    });
  });
});

describe('hechos de alumnos y resultados', () => {
  it('alumno es único por campus y usuario de Moodle', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(
        c,
        `INSERT INTO public.alumno (campus_id, moodle_user_id, apellido, nombres) VALUES ($1, 800001, 'Otro', 'Otro')`,
        SQLSTATE.unicidad,
        [campusA],
      );
      expect(
        await c.intentar(`INSERT INTO public.alumno (campus_id, moodle_user_id, apellido, nombres) VALUES ($1, 800001, 'Otro', 'Otro')`, [campusB]),
      ).toBeNull();
    });
  });

  it('inscripción única por alumno y comisión; estado y motivo de baja acotados', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(
        c,
        `INSERT INTO public.inscripcion (alumno_id, comision_id) VALUES ($1, $2)`,
        SQLSTATE.unicidad,
        [ids.alumno('sede-a', 800001), comisionA],
      );
      await debeFallar(
        c,
        `UPDATE public.inscripcion SET estado = 'pausada' WHERE comision_id = $1`,
        SQLSTATE.restriccionCheck,
        [comisionA],
      );
      await debeFallar(
        c,
        `UPDATE public.inscripcion SET estado = 'baja', motivo_baja = 'aburrimiento' WHERE comision_id = $1`,
        SQLSTATE.restriccionCheck,
        [comisionA],
      );
      expect(
        await c.intentar(`UPDATE public.inscripcion SET estado = 'baja', motivo_baja = 'ausente_del_snapshot', baja_en = now() WHERE comision_id = $1`, [comisionA]),
      ).toBeNull();
    });
  });

  it('dos resultados para la misma inscripción y actividad se rechazan', async () => {
    await comoDueno(db, async (c) => {
      const [{ inscripcion_id, actividad_id, snapshot_id }] = await c.query<{
        inscripcion_id: string;
        actividad_id: string;
        snapshot_id: string;
      }>(`SELECT inscripcion_id::text, actividad_id::text, snapshot_id::text FROM public.resultado LIMIT 1`) as [
        { inscripcion_id: string; actividad_id: string; snapshot_id: string },
      ];
      await debeFallar(
        c,
        `INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, correccion, snapshot_id)
         VALUES ($1, $2, $3, 'entregada', 'pendiente', $4)`,
        SQLSTATE.unicidad,
        [inscripcion_id, actividad_id, comisionA, snapshot_id],
      );
    });
  });

  it('entrega y corrección fuera de dominio se rechazan; los cuatro valores válidos se aceptan', async () => {
    await comoDueno(db, async (c) => {
      const [inscripcion] = await c.query<{ id: string }>(
        `SELECT id::text FROM public.inscripcion WHERE comision_id = $1 LIMIT 1`,
        [comisionA],
      );
      const [snapshot] = await c.query<{ id: string }>(`SELECT id::text FROM public.snapshot WHERE comision_id = $1`, [comisionA]);
      const [actividad] = await c.query<{ id: string }>(
        `SELECT id::text FROM public.actividad WHERE dictado_id = $1 AND id NOT IN (SELECT actividad_id FROM public.resultado) LIMIT 1`,
        [dictado],
      );
      const base = [inscripcion?.id, actividad?.id, comisionA, snapshot?.id];
      await debeFallar(
        c,
        `INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, correccion, snapshot_id)
         VALUES ($1, $2, $3, 'perdida', 'pendiente', $4)`,
        SQLSTATE.restriccionCheck,
        base,
      );
      await debeFallar(
        c,
        `INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, correccion, snapshot_id)
         VALUES ($1, $2, $3, 'entregada', 'revisada', $4)`,
        SQLSTATE.restriccionCheck,
        base,
      );
      // Los cuatro valores de entrega, sobre cuatro actividades distintas.
      const libres = await c.query<{ id: string }>(
        `SELECT id::text FROM public.actividad WHERE dictado_id = $1 AND id NOT IN (SELECT actividad_id FROM public.resultado) LIMIT 4`,
        [dictado],
      );
      const valores = ['entregada', 'borrador', 'sin_entrega', 'no_aplica'];
      for (const [i, entrega] of valores.entries()) {
        expect(
          await c.intentar(
            `INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, correccion, snapshot_id)
             VALUES ($1, $2, $3, $4, 'no_aplica', $5)`,
            [inscripcion?.id, libres[i]?.id, comisionA, entrega, snapshot?.id],
          ),
        ).toBeNull();
      }
    });
  });

  it('comision_id de un resultado debe coincidir con la de su inscripción', async () => {
    await comoDueno(db, async (c) => {
      const [inscripcion] = await c.query<{ id: string }>(
        `SELECT id::text FROM public.inscripcion WHERE comision_id = $1 LIMIT 1`,
        [comisionA],
      );
      const [snapshot] = await c.query<{ id: string }>(`SELECT id::text FROM public.snapshot WHERE comision_id = $1`, [comisionA]);
      const [actividad] = await c.query<{ id: string }>(
        `SELECT id::text FROM public.actividad WHERE dictado_id = $1 AND id NOT IN (SELECT actividad_id FROM public.resultado) LIMIT 1`,
        [dictado],
      );
      await debeFallar(
        c,
        `INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, correccion, snapshot_id)
         VALUES ($1, $2, $3, 'entregada', 'pendiente', $4)`,
        SQLSTATE.claveForanea,
        [inscripcion?.id, actividad?.id, comisionB, snapshot?.id],
      );
    });
  });
});

describe('serie temporal y registro de cargas', () => {
  const insertarSnapshot = (c: Cliente, estado: string, hash: string): Promise<ErrorSql | null> =>
    c.intentar(
      `INSERT INTO public.snapshot (dictado_id, comision_id, fecha_corte, modo, version_contrato, herramienta, hash, estado)
       VALUES ($1, $2, '2026-11-21T10:00:00-03:00', 'tutor', '1.0.0', 'herramienta', $3, $4)`,
      [dictado, comisionA, hash, estado],
    );
  const HASH = 'a'.repeat(64);

  it('un segundo snapshot aplicado con la misma comisión y hash se rechaza', async () => {
    await comoDueno(db, async (c) => {
      expect(await insertarSnapshot(c, 'aplicado', HASH)).toBeNull();
      const error = await insertarSnapshot(c, 'aplicado', HASH);
      expect(error?.codigo).toBe(SQLSTATE.unicidad);
    });
  });

  it('dos snapshots rechazados con el mismo hash se aceptan', async () => {
    await comoDueno(db, async (c) => {
      expect(await insertarSnapshot(c, 'rechazado', HASH)).toBeNull();
      expect(await insertarSnapshot(c, 'rechazado', HASH)).toBeNull();
      // Un rechazado no impide luego aplicar el mismo contenido.
      expect(await insertarSnapshot(c, 'aplicado', HASH)).toBeNull();
    });
  });

  it('el mismo hash en otra comisión se acepta; hash y estado con formato inválido se rechazan', async () => {
    await comoDueno(db, async (c) => {
      expect(await insertarSnapshot(c, 'aplicado', HASH)).toBeNull();
      expect(
        await c.intentar(
          `INSERT INTO public.snapshot (dictado_id, comision_id, fecha_corte, modo, version_contrato, herramienta, hash, estado)
           VALUES ($1, $2, now(), 'tutor', '1.0.0', 'h', $3, 'aplicado')`,
          [dictado, comisionB, HASH],
        ),
      ).toBeNull();
      expect((await insertarSnapshot(c, 'aplicado', 'xyz'))?.codigo).toBe(SQLSTATE.restriccionCheck);
      expect((await insertarSnapshot(c, 'pendiente', 'b'.repeat(64)))?.codigo).toBe(SQLSTATE.restriccionCheck);
    });
  });

  async function nuevoEstado(c: Cliente, extra: string, valores: unknown[] = []): Promise<Record<string, unknown>> {
    const [inscripcion] = await c.query<{ id: string }>(
      `SELECT id::text FROM public.inscripcion WHERE comision_id = $1 ORDER BY id LIMIT 1`,
      [comisionB],
    );
    const [snapshot] = await c.query<{ id: string }>(`SELECT id::text FROM public.snapshot WHERE comision_id = $1`, [comisionB]);
    // Una fila nueva de la serie: otra fecha de corte con su propio snapshot.
    const [otro] = await c.query<{ id: string }>(
      `INSERT INTO public.snapshot (dictado_id, comision_id, fecha_corte, modo, version_contrato, herramienta, hash, estado)
       VALUES ($1, $2, '2026-11-25T10:00:00-03:00', 'tutor', '1.0.0', 'h', $3, 'aplicado') RETURNING id::text`,
      [dictado, comisionB, 'c'.repeat(64)],
    );
    expect(snapshot?.id).toBeDefined();
    const [fila] = await c.query(
      `INSERT INTO public.estado_alumno (snapshot_id, inscripcion_id, comision_id, fecha_corte, activo_en_moodle${extra})
       VALUES ($1, $2, $3, '2026-11-25T10:00:00-03:00', true${valores.map((_, i) => `, $${String(i + 4)}`).join('')}) RETURNING *`,
      [otro?.id, inscripcion?.id, comisionB, ...valores],
    );
    return fila ?? {};
  }

  it('estado_alumno nace con acceso sin_dato y sin clasificación', async () => {
    await comoDueno(db, async (c) => {
      const fila = await nuevoEstado(c, '');
      expect(fila).toMatchObject({
        acceso_materia: 'sin_dato',
        acceso_campus: 'sin_dato',
        ultimo_acceso_materia: null,
        ultimo_acceso_campus: null,
        clasificacion: null,
        motivos: null,
        entregadas: 0,
        vencidas_sin_entregar: 0,
      });
    });
  });

  it('clasificacion y motivos se aceptan dentro de dominio y se rechazan fuera', async () => {
    await comoDueno(db, async (c) => {
      await nuevoEstado(c, '');
      expect(await c.intentar(`UPDATE public.estado_alumno SET clasificacion = 'en_riesgo', motivos = '{vencidas_seguidas}' WHERE comision_id = $1`, [comisionB])).toBeNull();
      await debeFallar(c, `UPDATE public.estado_alumno SET clasificacion = 'perdido' WHERE comision_id = $1`, SQLSTATE.restriccionCheck, [comisionB]);
    });
  });

  it('el acceso registrado exige fecha y los demás estados no la admiten', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(
        c,
        `UPDATE public.estado_alumno SET acceso_materia = 'nunca', ultimo_acceso_materia = now() WHERE comision_id = $1`,
        SQLSTATE.restriccionCheck,
        [comisionB],
      );
      await debeFallar(
        c,
        `UPDATE public.estado_alumno SET acceso_campus = 'registrado', ultimo_acceso_campus = NULL WHERE comision_id = $1`,
        SQLSTATE.restriccionCheck,
        [comisionB],
      );
      expect(
        await c.intentar(`UPDATE public.estado_alumno SET acceso_materia = 'nunca', ultimo_acceso_materia = NULL WHERE comision_id = $1`, [comisionB]),
      ).toBeNull();
    });
  });

  it('estado_alumno es único por snapshot e inscripción', async () => {
    await comoDueno(db, async (c) => {
      const [fila] = await c.query<{ snapshot_id: string; inscripcion_id: string; comision_id: string }>(
        `SELECT snapshot_id::text, inscripcion_id::text, comision_id::text FROM public.estado_alumno LIMIT 1`,
      );
      await debeFallar(
        c,
        `INSERT INTO public.estado_alumno (snapshot_id, inscripcion_id, comision_id, fecha_corte, activo_en_moodle)
         VALUES ($1, $2, $3, now(), true)`,
        SQLSTATE.unicidad,
        [fila?.snapshot_id, fila?.inscripcion_id, fila?.comision_id],
      );
    });
  });

  it('resultado_historial guarda el estado anterior con su vigencia', async () => {
    await comoDueno(db, async (c) => {
      const [fila] = await c.query<{ entrega: string; vigente_desde: Date; vigente_hasta: Date }>(
        `SELECT entrega, vigente_desde, vigente_hasta FROM public.resultado_historial`,
      );
      expect(fila?.entrega).toBe('borrador');
      expect(fila?.vigente_hasta.getTime()).toBeGreaterThan(fila?.vigente_desde.getTime() ?? 0);
    });
  });
});

describe('indicadores y gestión', () => {
  const alerta = (clave: string, estado: string): [string, unknown[]] => [
    `INSERT INTO public.alerta (clave, tipo, nivel, ambito, ambito_id, estado)
     VALUES ($1, 'desercion', 'aviso', 'comision', $2, $3)`,
    [clave, comisionA, estado],
  ];

  it('rechaza estados de alerta inválidos y acepta los cuatro válidos', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(c, ...[alerta('x', 'pendiente')[0], SQLSTATE.restriccionCheck, alerta('x', 'pendiente')[1]] as [string, string, unknown[]]);
      for (const [i, estado] of ['abierta', 'en_revision', 'resuelta', 'descartada'].entries()) {
        const [sql, params] = alerta(`clave-${String(i)}`, estado);
        expect(await c.intentar(sql, params)).toBeNull();
      }
    });
  });

  it('rechaza nivel y ámbito inválidos', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(
        c,
        `INSERT INTO public.alerta (clave, tipo, nivel, ambito, ambito_id) VALUES ('n', 't', 'grave', 'comision', $1)`,
        SQLSTATE.restriccionCheck,
        [comisionA],
      );
      await debeFallar(
        c,
        `INSERT INTO public.alerta (clave, tipo, nivel, ambito, ambito_id) VALUES ('n', 't', 'aviso', 'materia', $1)`,
        SQLSTATE.restriccionCheck,
        [comisionA],
      );
    });
  });

  it('una sola alerta abierta o en revisión por clave', async () => {
    await comoDueno(db, async (c) => {
      const [sql, params] = alerta('desercion:x', 'abierta');
      expect(await c.intentar(sql, params)).toBeNull();
      await debeFallar(c, sql, SQLSTATE.unicidad, params);
      const [sqlRevision, paramsRevision] = alerta('desercion:x', 'en_revision');
      await debeFallar(c, sqlRevision, SQLSTATE.unicidad, paramsRevision);
    });
  });

  it('las alertas resueltas o descartadas no bloquean una nueva con la misma clave', async () => {
    await comoDueno(db, async (c) => {
      for (const estado of ['resuelta', 'descartada', 'descartada']) {
        const [sql, params] = alerta('desercion:y', estado);
        expect(await c.intentar(sql, params)).toBeNull();
      }
      const [sql, params] = alerta('desercion:y', 'abierta');
      expect(await c.intentar(sql, params)).toBeNull();
    });
  });

  it('indicador_comision es único por comisión y fecha', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(
        c,
        `INSERT INTO public.indicador_comision (comision_id, fecha) VALUES ($1, '2026-11-20')`,
        SQLSTATE.unicidad,
        [comisionA],
      );
      expect(await c.intentar(`INSERT INTO public.indicador_comision (comision_id, fecha) VALUES ($1, '2026-11-27')`, [comisionA])).toBeNull();
    });
  });

  it('bitacora.automatica es falsa por defecto, acepta verdadera y permite filtrar', async () => {
    await comoDueno(db, async (c) => {
      const autor = ids.usuario('coord.tup@example.edu');
      const [humana] = await c.query<{ automatica: boolean }>(
        `INSERT INTO public.bitacora (ambito, ambito_id, texto, autor_id) VALUES ('comision', $1, 'Nota humana', $2) RETURNING automatica`,
        [comisionA, autor],
      );
      expect(humana?.automatica).toBe(false);
      await c.query(
        `INSERT INTO public.bitacora (ambito, ambito_id, texto, autor_id, automatica) VALUES ('comision', $1, 'Cambio de estado', $2, true)`,
        [comisionA, autor],
      );
      expect(await c.cuenta('public.bitacora', `automatica AND ambito_id = '${comisionA}'`)).toBe(1);
      expect(await c.cuenta('public.bitacora', `NOT automatica AND ambito_id = '${comisionA}'`)).toBe(2);
    });
  });

  it('bitacora rechaza ámbito inválido y texto vacío', async () => {
    await comoDueno(db, async (c) => {
      const autor = ids.usuario('coord.tup@example.edu');
      await debeFallar(
        c,
        `INSERT INTO public.bitacora (ambito, ambito_id, texto, autor_id) VALUES ('sede', $1, 'x', $2)`,
        SQLSTATE.restriccionCheck,
        [comisionA, autor],
      );
      await debeFallar(
        c,
        `INSERT INTO public.bitacora (ambito, ambito_id, texto, autor_id) VALUES ('comision', $1, '  ', $2)`,
        SQLSTATE.restriccionCheck,
        [comisionA, autor],
      );
    });
  });

  it('vista_guardada es privada por defecto y su definición es un objeto vacío por defecto', async () => {
    await comoDueno(db, async (c) => {
      const [fila] = await c.query<{ compartida: boolean; definicion: unknown }>(
        `INSERT INTO public.vista_guardada (usuario_id, nombre) VALUES ($1, 'Mi vista') RETURNING compartida, definicion`,
        [ids.usuario('coord.tup@example.edu')],
      );
      expect(fila).toEqual({ compartida: false, definicion: {} });
    });
  });
});

describe('integridad referencial sin borrado en cascada de hechos', () => {
  it('borrar una comisión con inscripciones falla por clave foránea', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(c, `DELETE FROM public.comision WHERE id = $1`, SQLSTATE.restriccionBorrado, [comisionA]);
    });
  });

  it('borrar una comisión sin hechos tampoco arrastra nada: el catálogo se desactiva, no se borra', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(c, `DELETE FROM public.dictado WHERE id = $1`, SQLSTATE.restriccionBorrado, [dictado]);
      await debeFallar(c, `DELETE FROM public.carrera WHERE id = $1`, SQLSTATE.restriccionBorrado, [ids.carrera('TUP')]);
      await debeFallar(c, `DELETE FROM public.alumno WHERE id = $1`, SQLSTATE.restriccionBorrado, [ids.alumno('sede-a', 800001)]);
    });
  });

  it('borrar un snapshot referenciado por resultados falla', async () => {
    await comoDueno(db, async (c) => {
      await debeFallar(c, `DELETE FROM public.snapshot WHERE comision_id = $1`, SQLSTATE.restriccionBorrado, [comisionA]);
    });
  });
});

describe('índices para el volumen esperado', () => {
  async function indicesConPrefijo(c: Cliente, tabla: string, columnas: string[]): Promise<string[]> {
    const filas = await c.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = $1`,
      [tabla],
    );
    const lista = columnas.join(', ');
    return filas.filter((f) => f.indexdef.includes(`(${lista}`)).map((f) => f.indexname);
  }

  const REQUERIDOS: [string, string[]][] = [
    ['inscripcion', ['comision_id']],
    ['resultado', ['comision_id']],
    ['resultado', ['actividad_id']],
    ['resultado_historial', ['comision_id']],
    ['estado_alumno', ['comision_id']],
    ['indicador_comision', ['comision_id']],
    ['estado_alumno', ['inscripcion_id', 'fecha_corte DESC']],
    ['snapshot', ['comision_id', 'fecha_corte DESC']],
    ['alcance', ['user_id']],
  ];

  it.each(REQUERIDOS)('%s tiene un índice que empieza por (%s)', async (tabla, columnas) => {
    const indices = await comoDueno(db, (c) => indicesConPrefijo(c, tabla, columnas));
    expect(indices.length).toBeGreaterThan(0);
  });
});

describe('migraciones reproducibles', () => {
  const nombres = listarMigraciones();

  it('los archivos se llaman AAAAMMDDHHMMSS_nombre.sql', () => {
    for (const nombre of nombres) expect(nombre).toMatch(/^\d{14}_[a-z_]+\.sql$/);
  });

  it('el orden por nombre es el de dependencias del modelo', () => {
    const delChange3 = nombres.filter((n) => n.startsWith('20261201'));
    expect(delChange3.map((n) => n.replace(/^\d{14}_/, '').replace(/\.sql$/, ''))).toEqual([
      'utilidades',
      'catalogo',
      'acceso',
      'hechos',
      'indicadores_y_gestion',
      'funciones_de_alcance',
      'rls_y_permisos',
    ]);
  });

  it('no usan extensiones ni datos de ejemplo', () => {
    for (const nombre of nombres) {
      const sql = readFileSync(new URL(nombre, CARPETA_MIGRACIONES), 'utf8');
      expect(sql, nombre).not.toMatch(/CREATE\s+EXTENSION/i);
      expect(sql, nombre).not.toMatch(/example\.edu/i);
      // Las migraciones del change 3 solo cargan datos de referencia (la matriz de capacidades); las
      // del change 4 insertan únicamente dentro del cuerpo de las funciones de la ingesta.
      if (!nombre.startsWith('20261201')) continue;
      const inserciones = [...sql.matchAll(/INSERT\s+INTO\s+([\w.]+)/gi)].map((m) => m[1]);
      for (const tabla of inserciones) expect(tabla, nombre).toBe('public.rol_capacidad');
    }
  });

  it('la base solo tiene la extensión plpgsql', async () => {
    const extensiones = await comoDueno(db, (c) => c.query<{ extname: string }>('SELECT extname FROM pg_extension'));
    expect(extensiones.map((e) => e.extname)).toEqual(['plpgsql']);
  });

  it('las tablas del modelo existen', async () => {
    const tablas = await comoDueno(db, (c) =>
      c.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`),
    );
    expect(tablas.map((t) => t.tablename)).toEqual([
      'actividad',
      'alcance',
      'alerta',
      'alumno',
      'bitacora',
      'campus',
      'carrera',
      'comision',
      'dictado',
      'docente_comision',
      'estado_alumno',
      'indicador_carrera',
      'indicador_comision',
      'indicador_dictado',
      'inscripcion',
      'materia',
      'perfil',
      'periodo',
      'resultado',
      'resultado_historial',
      'rol_capacidad',
      'snapshot',
      'vista_guardada',
    ]);
  });
});
