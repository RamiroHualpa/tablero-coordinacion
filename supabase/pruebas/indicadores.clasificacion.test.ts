/**
 * Change 7: clasificación de alumnos (spec clasificacion-de-alumnos). Un caso por condición de
 * activo, en riesgo e inactivo y por cada borde (14 y 21 días justos, racha cortada por una entrega,
 * borrador, `vence` nulo, nunca abrió a 20 y 25 días, sin dato de acceso), la clasificación única
 * guardada y la garantía de que recalcular no toca los hechos.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { comoDueno, crearBase, type Cliente, type Db } from './arnes';
import {
  clasificados,
  clasificar,
  construirComision,
  construirDictado,
  CORTE,
  haceDias,
  recalcular,
  type ActividadSpec,
  type AlumnoSpec,
  type Clasificado,
  type OpcionesComision,
} from './indicadores';

let db: Db;

beforeAll(async () => {
  db = await crearBase();
}, 60_000);

afterAll(async () => {
  await db.close();
});

/** Clasifica un alumno en una comisión recién armada, dentro de una transacción que se revierte. */
function caso(alumno: AlumnoSpec, opciones: Omit<OpcionesComision, 'alumnos'> = {}): Promise<Clasificado> {
  return comoDueno(db, (c) => clasificar(c, alumno, opciones));
}

/** Actividades de cadencia vencidas a los días dados (de la más antigua a la más reciente). */
const venceEn = (...dias: number[]): ActividadSpec[] => dias.map((d) => ({ vence: d }));

/** Cuatro tareas vencidas hace 40, 30, 20 y 10 días. */
const CUATRO: ActividadSpec[] = venceEn(-40, -30, -20, -10);

describe('días sin abrir la materia', () => {
  it('registrado: parte entera de T menos el último acceso', async () => {
    const r = await caso({ abrio: 10 });
    expect(r.dias_sin_abrir).toBe(10);
    expect(r.nunca_abrio).toBe(false);
  });

  it('registrado: 10,9 días son 10 (parte entera)', async () => {
    expect((await caso({ abrio: 10.9 })).dias_sin_abrir).toBe(10);
  });

  it('nunca: días desde el inicio del periodo y queda marcado nunca_abrio', async () => {
    const r = await caso({ materia: 'nunca' }, { dictado: { diasDesdeInicio: 30 } });
    expect(r.dias_sin_abrir).toBe(30);
    expect(r.nunca_abrio).toBe(true);
    expect(r.motivos).toContain('nunca_abrio');
  });

  it('nunca con T anterior al inicio del periodo: 0 días', async () => {
    const r = await caso({ materia: 'nunca' }, { dictado: { diasDesdeInicio: -3 } });
    expect(r.dias_sin_abrir).toBe(0);
  });

  it('sin_dato: días nulos y no es nunca_abrio', async () => {
    const r = await caso({ materia: 'sin_dato' });
    expect(r.dias_sin_abrir).toBeNull();
    expect(r.nunca_abrio).toBe(false);
  });
});

describe('actividades vencidas y racha', () => {
  it('racha cortada por una entrega: entregada, no, entregada, no, no es 2', async () => {
    const r = await caso(
      { resultados: { 0: 'entregada', 2: 'entregada' } },
      { dictado: { actividades: venceEn(-50, -40, -30, -20, -10) } },
    );
    expect(r.racha_sin_entregar).toBe(2);
  });

  it('sin vencidas la racha es 0; sin ninguna entregada es la cantidad de vencidas', async () => {
    expect((await caso({}, { dictado: { actividades: [{ vence: 5 }] } })).racha_sin_entregar).toBe(0);
    expect((await caso({}, { dictado: { actividades: venceEn(-30, -20, -10) } })).racha_sin_entregar).toBe(3);
  });

  it('aula sin fechas: la racha de todos los alumnos es 0', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [{}, { abrio: 40 }, { todoEntregado: true }],
        dictado: { actividades: [{ vence: null }, { vence: null }, { vence: null }] },
      });
      await recalcular(c, com.comisionId);
      const filas = await clasificados(c, com.inscripciones);
      expect(filas.map((f) => f.racha_sin_entregar)).toEqual([0, 0, 0]);
    });
  });

  it('un borrador en la última vencida cuenta como no entregada', async () => {
    const r = await caso({ resultados: { 0: 'entregada', 1: 'borrador' } }, { dictado: { actividades: venceEn(-30, -10) } });
    expect(r.racha_sin_entregar).toBe(1);
  });

  it('no cuentan las actividades futuras, de otro tipo, ocultas ni no incluidas', async () => {
    const r = await caso(
      {},
      {
        dictado: {
          actividades: [
            { vence: -10 },
            { vence: 3 },
            { vence: -10, tipo: 'cuestionario' },
            { vence: -10, visible: false },
            { vence: -10, incluida: false },
          ],
        },
      },
    );
    expect(r.racha_sin_entregar).toBe(1);
  });

  it('el tipo cierre_unidad cuenta como cadencia y el vencimiento exacto en T también', async () => {
    const r = await caso({}, { dictado: { actividades: [{ vence: 0 }, { vence: -5, tipo: 'cierre_unidad' }] } });
    expect(r.racha_sin_entregar).toBe(2);
  });

  it('los tipos de cadencia se pueden cambiar por dictado', async () => {
    const r = await caso(
      {},
      { dictado: { actividades: [{ vence: -10, tipo: 'cuestionario' }, { vence: -5, tipo: 'tp' }], umbrales: { tipos_cadencia: ['cuestionario'] } } },
    );
    expect(r.racha_sin_entregar).toBe(1);
  });
});

describe('alumno activo', () => {
  it('abrió hace 14 días justos: activo (borde inclusivo)', async () => {
    const r = await caso({ abrio: 14, campusHace: 30 });
    expect(r).toMatchObject({ es_activo: true, es_en_riesgo: false, es_inactivo: false, clasificacion: 'activo' });
  });

  it('abrió hace 15 días y no entregó nada reciente: no es activo', async () => {
    const r = await caso({ abrio: 15, campusHace: 30 });
    expect(r.es_activo).toBe(false);
  });

  it('entregó sin abrir recientemente: abrió hace 30 días pero entregó hace 5 y no es inactivo', async () => {
    const r = await caso({ abrio: 30, resultados: { 0: { entrega: 'entregada', hace: 5 } } }, { dictado: { actividades: venceEn(-10) } });
    expect(r.es_inactivo).toBe(false);
    expect(r.es_activo).toBe(true);
  });

  it('al día: abrió hace 3 días y entregó todo lo vencido', async () => {
    const r = await caso({ abrio: 3, todoEntregado: true }, { dictado: { actividades: CUATRO } });
    expect(r).toMatchObject({ es_activo: true, es_en_riesgo: false, es_inactivo: false, clasificacion: 'activo', motivos: [] });
  });

  it('dias_activo se puede cambiar por dictado', async () => {
    const r = await caso({ abrio: 20 }, { dictado: { umbrales: { dias_activo: 20 } } });
    expect(r.es_activo).toBe(true);
  });

  it('un alumno que nunca abrió pero entregó hace pocos días es activo si no es inactivo', async () => {
    const r = await caso({ materia: 'nunca', resultados: { 0: { entrega: 'entregada', hace: 2 } } }, { dictado: { diasDesdeInicio: 10, actividades: venceEn(-5) } });
    expect(r.es_activo).toBe(true);
    expect(r.nunca_abrio).toBe(true);
  });
});

describe('alumno en riesgo', () => {
  it('elige no entrar a la materia: campus hace 2 días y materia hace 9 (campus_sin_materia)', async () => {
    const r = await caso({ abrio: 9, campusHace: 2 });
    expect(r).toMatchObject({ es_en_riesgo: true, clasificacion: 'en_riesgo', motivos: ['campus_sin_materia'] });
  });

  it('bordes de campus_sin_materia: campus 7 días sí, 8 no; materia 7 días no, 8 sí', async () => {
    expect((await caso({ abrio: 9, campusHace: 7 })).es_en_riesgo).toBe(true);
    expect((await caso({ abrio: 9, campusHace: 8 })).es_en_riesgo).toBe(false);
    expect((await caso({ abrio: 7, campusHace: 2 })).es_en_riesgo).toBe(false);
    expect((await caso({ abrio: 8, campusHace: 2 })).es_en_riesgo).toBe(true);
  });

  it('sin acceso al campus (nunca o sin dato) no dispara campus_sin_materia', async () => {
    expect((await caso({ abrio: 9, campus: 'nunca' })).es_en_riesgo).toBe(false);
    expect((await caso({ abrio: 9, campus: 'sin_dato' })).es_en_riesgo).toBe(false);
  });

  it('racha de dos: las dos últimas vencidas sin entregar (motivo racha)', async () => {
    const r = await caso({ abrio: 1, resultados: { 0: 'entregada', 1: 'entregada' } }, { dictado: { actividades: CUATRO } });
    expect(r).toMatchObject({ es_en_riesgo: true, motivos: ['racha'], racha_sin_entregar: 2 });
  });

  it('racha de uno no alcanza', async () => {
    const r = await caso({ resultados: { 0: 'entregada', 1: 'entregada', 2: 'entregada' } }, { dictado: { actividades: CUATRO } });
    expect(r).toMatchObject({ es_en_riesgo: false, racha_sin_entregar: 1 });
  });

  it('más de 14 días sin abrir con algo pendiente (mucho_sin_abrir_con_pendiente) y borde de 14', async () => {
    const dic = { dictado: { actividades: venceEn(-10) } };
    const r = await caso({ abrio: 15, campusHace: 30, resultados: {} }, dic);
    expect(r).toMatchObject({ es_en_riesgo: true, motivos: ['mucho_sin_abrir_con_pendiente'] });
    expect((await caso({ abrio: 14, campusHace: 30 }, dic)).es_en_riesgo).toBe(false);
    // Sin nada pendiente (entregó lo vencido) no hay riesgo por este motivo.
    expect((await caso({ abrio: 16, campusHace: 30, todoEntregado: true }, dic)).es_en_riesgo).toBe(false);
  });

  it('activo y en riesgo a la vez: clasificacion en_riesgo y las dos banderas verdaderas', async () => {
    const r = await caso({ abrio: 3 }, { dictado: { actividades: venceEn(-20, -10) } });
    expect(r).toMatchObject({ es_activo: true, es_en_riesgo: true, es_inactivo: false, clasificacion: 'en_riesgo' });
  });

  it('un umbral propio del dictado cambia el riesgo (riesgo_racha: 3)', async () => {
    const r = await caso({ abrio: 1 }, { dictado: { actividades: venceEn(-20, -10), umbrales: { riesgo_racha: 3 } } });
    expect(r.es_en_riesgo).toBe(false);
  });
});

describe('alumno inactivo', () => {
  it('más de 21 días sin abrir y sin entregar las dos últimas vencidas', async () => {
    const r = await caso({ abrio: 25, campusHace: 25, resultados: { 0: 'entregada' } }, { dictado: { actividades: CUATRO } });
    expect(r).toMatchObject({ es_inactivo: true, es_activo: false, es_en_riesgo: false, clasificacion: 'inactivo', motivos: ['sin_abrir_inactivo'] });
  });

  it('más de 21 días sin abrir pero entregó la última vencida: no es inactivo', async () => {
    const r = await caso({ abrio: 25, campusHace: 25, resultados: { 3: { entrega: 'entregada', hace: 8 } } }, { dictado: { actividades: CUATRO } });
    expect(r.es_inactivo).toBe(false);
    expect(r.clasificacion).toBe('en_riesgo');
  });

  it('bordes de los días: 21 no es inactivo, 22 sí', async () => {
    const dic = { dictado: { actividades: CUATRO } };
    expect((await caso({ abrio: 21, campusHace: 30 }, dic)).es_inactivo).toBe(false);
    expect((await caso({ abrio: 22, campusHace: 30 }, dic)).es_inactivo).toBe(true);
  });

  it('con menos vencidas que inactivo_ultimas se consideran las que existan', async () => {
    const r = await caso({ abrio: 25, campusHace: 30 }, { dictado: { actividades: venceEn(-10) } });
    expect(r.es_inactivo).toBe(true);
    const entregada = await caso({ abrio: 25, campusHace: 30, resultados: { 0: 'entregada' } }, { dictado: { actividades: venceEn(-10) } });
    expect(entregada.es_inactivo).toBe(false);
  });

  it('sin vencidas: inactivo si no tiene entregas en los últimos 21 días, y no si entregó hace 10', async () => {
    const dic = { dictado: { actividades: [{ vence: null }, { vence: 5 }] } };
    expect((await caso({ abrio: 25, campusHace: 30 }, dic)).es_inactivo).toBe(true);
    expect((await caso({ abrio: 25, campusHace: 30, resultados: { 0: { entrega: 'entregada', hace: 10 } } }, dic)).es_inactivo).toBe(false);
    expect((await caso({ abrio: 25, campusHace: 30, resultados: { 0: { entrega: 'entregada', hace: 40 } } }, dic)).es_inactivo).toBe(true);
  });

  it('un borrador no cuenta como entrega: sigue inactivo', async () => {
    const r = await caso({ abrio: 25, campusHace: 30, resultados: { 2: 'borrador', 3: 'borrador' } }, { dictado: { actividades: CUATRO } });
    expect(r.es_inactivo).toBe(true);
  });

  it('nunca abrió a 20 días del inicio: no es inactivo; a 21 tampoco; a 25 sí', async () => {
    expect((await caso({ materia: 'nunca' }, { dictado: { diasDesdeInicio: 20 } })).es_inactivo).toBe(false);
    expect((await caso({ materia: 'nunca' }, { dictado: { diasDesdeInicio: 21 } })).es_inactivo).toBe(false);
    const r = await caso({ materia: 'nunca' }, { dictado: { diasDesdeInicio: 25 } });
    expect(r).toMatchObject({ es_inactivo: true, nunca_abrio: true, clasificacion: 'inactivo' });
    expect(r.motivos).toContain('nunca_abrio');
  });

  it('nunca abrió pasadas tres semanas es inactivo aunque haya entregado todo', async () => {
    const r = await caso({ materia: 'nunca', todoEntregado: true }, { dictado: { diasDesdeInicio: 40, actividades: CUATRO } });
    expect(r.es_inactivo).toBe(true);
  });

  it('inactivo que entregó algo reciente (en una actividad fuera de la cadencia): sigue inactivo y no es activo', async () => {
    const r = await caso(
      { abrio: 30, campusHace: 30, resultados: { 2: { entrega: 'entregada', hace: 3 } } },
      { dictado: { actividades: [{ vence: -20 }, { vence: -10 }, { vence: -8, tipo: 'cuestionario', modulo: 'quiz' }] } },
    );
    expect(r).toMatchObject({ es_inactivo: true, es_activo: false, clasificacion: 'inactivo' });
  });
});

describe('alumno sin dato de acceso', () => {
  it('entregó hace 3 días pero no se sabe si abrió: ni activo ni inactivo, con motivo sin_dato_acceso', async () => {
    const r = await caso({ materia: 'sin_dato', resultados: { 0: { entrega: 'entregada', hace: 3 } } }, { dictado: { actividades: venceEn(-10) } });
    expect(r).toMatchObject({ es_activo: false, es_inactivo: false, nunca_abrio: false, clasificacion: null, motivos: ['sin_dato_acceso'] });
  });

  it('sin entrega reciente tampoco es inactivo, por viejo que sea el periodo', async () => {
    const r = await caso({ materia: 'sin_dato' }, { dictado: { diasDesdeInicio: 200, actividades: [{ vence: null }] } });
    expect(r).toMatchObject({ es_activo: false, es_inactivo: false, nunca_abrio: false, clasificacion: null });
  });

  it('con racha de dos figura en riesgo con los motivos racha y sin_dato_acceso', async () => {
    const r = await caso({ materia: 'sin_dato' }, { dictado: { actividades: venceEn(-20, -10) } });
    expect(r).toMatchObject({ es_en_riesgo: true, es_activo: false, es_inactivo: false, clasificacion: 'en_riesgo', motivos: ['racha', 'sin_dato_acceso'] });
  });
});

describe('clasificación única guardada', () => {
  it('un alumno que no cumple ninguna de las tres condiciones queda sin clasificar', async () => {
    const r = await caso({ abrio: 16, campusHace: 30 }, { dictado: { actividades: [{ vence: null }] } });
    expect(r).toMatchObject({ clasificacion: null, es_activo: false, es_en_riesgo: false, es_inactivo: false, motivos: [] });
  });

  it('una inscripción en baja queda con clasificacion baja y sin banderas', async () => {
    const r = await caso({ baja: true, abrio: 40 });
    expect(r).toMatchObject({ clasificacion: 'baja', es_activo: false, es_en_riesgo: false, es_inactivo: false, nunca_abrio: false });
  });

  it('en una comisión mixta cada alumno recibe la suya y las bajas no cuentan como activas', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [{ abrio: 2, todoEntregado: true }, { abrio: 25, campusHace: 25 }, { materia: 'sin_dato' }, { baja: true }, { abrio: 16, campusHace: 30 }],
        dictado: { actividades: CUATRO },
      });
      await recalcular(c, com.comisionId);
      const r = await clasificados(c, com.inscripciones);
      expect(r.map((f) => f.clasificacion)).toEqual(['activo', 'inactivo', 'en_riesgo', 'baja', 'en_riesgo']);
    });
  });

  it('no hay ranking: ninguna columna de estado_alumno es un puntaje y la clasificación es un texto de cuatro valores', async () => {
    await comoDueno(db, async (c) => {
      const columnas = await c.query<{ column_name: string; data_type: string }>(
        `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'estado_alumno'`,
      );
      expect(columnas.map((f) => f.column_name).filter((n) => /puntaje|score|ranking|indice|prioridad|orden/.test(n))).toEqual([]);
      const clasif = columnas.find((f) => f.column_name === 'clasificacion');
      expect(clasif?.data_type).toBe('text');
      const restriccion = await c.valor<string>(
        `SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.estado_alumno'::regclass AND pg_get_constraintdef(oid) ILIKE '%clasificacion%' LIMIT 1`,
      );
      for (const valor of ['activo', 'en_riesgo', 'inactivo', 'baja']) expect(restriccion).toContain(valor);
    });
  });
});

describe('momento de referencia y universo', () => {
  it('una comisión sin snapshot aplicado no tiene clasificación ni indicadores', async () => {
    await comoDueno(db, async (c) => {
      const d = await construirDictado(c);
      await c.query(`INSERT INTO public.comision (id, dictado_id, moodle_group_id, nombre) VALUES (gen_random_uuid(), $1, 777, 'Sin cargas')`, [d.dictadoId]);
      const id = await c.valor<string>(`SELECT id::text FROM public.comision WHERE dictado_id = $1`, [d.dictadoId]);
      await recalcular(c, id);
      expect(await c.cuenta('public.indicador_comision')).toBe(0);
      expect(await c.cuenta('public.estado_alumno')).toBe(0);
      expect(await c.valor('SELECT calculo.clasificar($1, now())', [id])).toBeNull();
    });
  });

  it('con cargas fuera de orden se clasifica el snapshot de fecha de corte más reciente', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: [{ abrio: 25, campusHace: 30 }], dictado: { actividades: CUATRO } });
      // Se aplica «hoy» un snapshot con fecha de corte anterior: no debe ser el clasificado.
      const viejo = haceDias(CORTE, 14);
      await c.query(
        `INSERT INTO public.snapshot (id, dictado_id, comision_id, fecha_corte, modo, version_contrato, herramienta, hash, estado, subido_en)
         VALUES ('11111111-1111-4111-8111-111111111111', $1, $2, $3, 'tutor', '1.0.0', 'pruebas', repeat('a', 64), 'aplicado', now() + interval '1 hour')`,
        [com.dictado.dictadoId, com.comisionId, viejo],
      );
      await c.query(
        `INSERT INTO public.estado_alumno (snapshot_id, inscripcion_id, comision_id, fecha_corte, activo_en_moodle, acceso_materia, ultimo_acceso_materia)
         VALUES ('11111111-1111-4111-8111-111111111111', $1, $2, $3, true, 'registrado', $3)`,
        [com.inscripciones[0], com.comisionId, viejo],
      );
      await recalcular(c, com.comisionId);
      const filas = await c.query<{ fecha: string; clasificacion: string | null }>(
        `SELECT fecha_corte::text AS fecha, clasificacion FROM public.estado_alumno ORDER BY fecha_corte`,
      );
      expect(filas).toHaveLength(2);
      expect(filas[0]?.clasificacion).toBeNull();
      expect(filas[1]?.clasificacion).toBe('inactivo');
    });
  });

  it('el momento de referencia es la fecha de corte, no el reloj: cambiar p_ahora no cambia la clasificación', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: [{ abrio: 3 }, { abrio: 25, campusHace: 30 }], dictado: { actividades: CUATRO } });
      await recalcular(c, com.comisionId, CORTE);
      const a = await clasificados(c, com.inscripciones);
      await recalcular(c, com.comisionId, haceDias(CORTE, -400));
      expect(await clasificados(c, com.inscripciones)).toEqual(a);
    });
  });
});

describe('sin cambios en los hechos', () => {
  it('recalcular dos veces deja idénticos resultado, inscripcion, snapshot y resultado_historial', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [{ abrio: 25, campusHace: 3, resultados: { 0: 'borrador' } }, { baja: true }, { abrio: 1, todoEntregado: true }],
        dictado: { actividades: CUATRO },
      });
      const foto = async (): Promise<string[]> => {
        const huellas: string[] = [];
        for (const tabla of ['resultado', 'inscripcion', 'snapshot', 'resultado_historial', 'alumno', 'actividad']) {
          huellas.push(
            await c.valor<string>(
              `SELECT coalesce(md5(string_agg(t::text, '|' ORDER BY t::text)), '') FROM public.${tabla} t`,
            ),
          );
        }
        return huellas;
      };
      const antes = await foto();
      await recalcular(c, com.comisionId);
      expect(await foto()).toEqual(antes);
      await recalcular(c, com.comisionId);
      expect(await foto()).toEqual(antes);
    });
  });

  it('el cálculo solo escribe columnas de clasificación en estado_alumno', async () => {
    await comoDueno(db, async (c: Cliente) => {
      const com = await construirComision(c, { alumnos: [{ abrio: 12 }], dictado: { actividades: CUATRO } });
      const antes = await c.query(`SELECT id, snapshot_id, inscripcion_id, acceso_materia, ultimo_acceso_materia, acceso_campus,
        ultimo_acceso_campus, entregadas, vencidas_sin_entregar, activo_en_moodle, fecha_corte FROM public.estado_alumno`);
      await recalcular(c, com.comisionId);
      const despues = await c.query(`SELECT id, snapshot_id, inscripcion_id, acceso_materia, ultimo_acceso_materia, acceso_campus,
        ultimo_acceso_campus, entregadas, vencidas_sin_entregar, activo_en_moodle, fecha_corte FROM public.estado_alumno`);
      expect(despues).toEqual(antes);
    });
  });
});
