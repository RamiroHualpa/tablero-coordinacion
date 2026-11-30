/**
 * Change 7: indicadores por comisión y agregados por dictado y carrera (spec indicadores-de-comision):
 * deserción con su base inicial, entregas al día, corrección pendiente, frescura, ponderación,
 * idempotencia y que las dos cargas de un mismo día dejan una sola fila.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { comoDueno, crearBase, uuidDeterminista, type Cliente, type Db } from './arnes';
import {
  alertasDe,
  construirComision,
  CORTE,
  despuesDeCorte,
  haceDias,
  indicadorDe,
  recalcular,
  type ActividadSpec,
  type AlumnoSpec,
} from './indicadores';

let db: Db;

beforeAll(async () => {
  db = await crearBase();
}, 60_000);

afterAll(async () => {
  await db.close();
});

/** `n` copias del mismo alumno. */
const muchos = (n: number, alumno: AlumnoSpec = {}): AlumnoSpec[] => Array.from({ length: n }, () => ({ ...alumno }));

const AL_DIA: AlumnoSpec = { abrio: 1, todoEntregado: true };
const INACTIVO: AlumnoSpec = { abrio: 30, campusHace: 30 };
const BAJA: AlumnoSpec = { baja: true };

describe('fila de indicador_comision', () => {
  it('matriculados cuenta las inscripciones activas y bajas las de baja', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: [...muchos(19, AL_DIA), BAJA] });
      await recalcular(c, com.comisionId);
      const i = await indicadorDe(c, com.comisionId);
      expect(i).toMatchObject({ matriculados: 19, bajas: 1 });
    });
  });

  it('activos, en riesgo e inactivos son los recuentos de la clasificación guardada y no se solapan', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [...muchos(6, AL_DIA), ...muchos(3, { abrio: 3 }), ...muchos(2, INACTIVO), BAJA, { abrio: 16, campusHace: 30, todoEntregado: true }],
        dictado: { actividades: [{ vence: -10 }, { vence: -5 }] },
      });
      await recalcular(c, com.comisionId);
      const i = await indicadorDe(c, com.comisionId);
      // 6 al día (activo), 3 con racha de 2 (en riesgo), 2 inactivos, 1 baja y 1 sin clasificar.
      expect(i).toMatchObject({ matriculados: 12, activos: 6, en_riesgo: 3, inactivos: 2, bajas: 1 });
      expect(i.activos + i.en_riesgo + i.inactivos).toBeLessThanOrEqual(i.matriculados);
    });
  });

  it('sin_dato_acceso cuenta a los matriculados sin dato y no se suma a activos ni a inactivos', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [...muchos(17, AL_DIA), ...muchos(3, { materia: 'sin_dato', todoEntregado: true })],
      });
      await recalcular(c, com.comisionId);
      const i = await indicadorDe(c, com.comisionId);
      expect(i).toMatchObject({ matriculados: 20, sin_dato_acceso: 3, activos: 17, inactivos: 0 });
    });
  });

  it('la fecha es el día de Buenos Aires del corte (UTC−3) y la fila trae fecha_corte y el snapshot', async () => {
    await comoDueno(db, async (c) => {
      // 23:30 en Buenos Aires del 20 es el 21 en UTC: la fila debe llevar el 20.
      const corte = '2026-11-20T23:30:00-03:00';
      const com = await construirComision(c, { alumnos: muchos(2, AL_DIA), dictado: { corte } });
      await recalcular(c, com.comisionId, corte);
      const i = await indicadorDe(c, com.comisionId);
      expect(i.fecha).toBe('2026-11-20');
      expect(new Date(i.fecha_corte).toISOString()).toBe('2026-11-21T02:30:00.000Z');
      expect(await c.valor('SELECT snapshot_id::text FROM public.indicador_comision')).toBe(com.snapshotId);
    });
  });

  it('dos cargas el mismo día dejan una sola fila, con los valores de la más reciente', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: [{ abrio: 1, todoEntregado: true }, { abrio: 1, todoEntregado: true }] });
      await recalcular(c, com.comisionId);
      expect(await c.cuenta('public.indicador_comision')).toBe(1);
      // Segundo snapshot del mismo día (cinco horas después) donde uno de los dos dejó de abrir la materia.
      const tarde = haceDias(CORTE, -5 / 24);
      await c.query(
        `INSERT INTO public.snapshot (id, dictado_id, comision_id, fecha_corte, modo, version_contrato, herramienta, hash, estado)
         VALUES ('22222222-2222-4222-8222-222222222222', $1, $2, $3, 'tutor', '1.0.0', 'pruebas', repeat('b', 64), 'aplicado')`,
        [com.dictado.dictadoId, com.comisionId, tarde],
      );
      await c.query(
        `INSERT INTO public.estado_alumno (snapshot_id, inscripcion_id, comision_id, fecha_corte, activo_en_moodle, acceso_materia, ultimo_acceso_materia, acceso_campus, ultimo_acceso_campus)
         SELECT '22222222-2222-4222-8222-222222222222', i.id, i.comision_id, $2::timestamptz, true, 'registrado',
                CASE WHEN row_number() OVER (ORDER BY i.id) = 1 THEN $2::timestamptz - interval '30 days' ELSE $2::timestamptz - interval '1 day' END,
                'registrado', $2::timestamptz - interval '30 days'
           FROM public.inscripcion i WHERE i.comision_id = $1`,
        [com.comisionId, tarde],
      );
      await recalcular(c, com.comisionId, tarde);
      expect(await c.cuenta('public.indicador_comision')).toBe(1);
      const i = await indicadorDe(c, com.comisionId);
      expect(new Date(i.fecha_corte).toISOString()).toBe(new Date(tarde).toISOString());
      expect(await c.valor('SELECT snapshot_id::text FROM public.indicador_comision')).toBe('22222222-2222-4222-8222-222222222222');
    });
  });

  it('una comisión cerrada también calcula su fila', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: muchos(3, AL_DIA), estado: 'cerrada' });
      await recalcular(c, com.comisionId);
      expect((await indicadorDe(c, com.comisionId)).matriculados).toBe(3);
    });
  });
});

describe('tasa de deserción', () => {
  const PRIMER_CORTE_EN_VENTANA = { primerCorteHace: 50 } as const;

  it('dos de veinte: una baja y un inactivo de la base dan 0,10', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { ...PRIMER_CORTE_EN_VENTANA, alumnos: [...muchos(18, AL_DIA), BAJA, INACTIVO] });
      await recalcular(c, com.comisionId);
      const i = await indicadorDe(c, com.comisionId);
      expect(i).toMatchObject({ base_inicial: 20, desertores: 2, base_tardia: false });
      expect(i.tasa_desercion).toBeCloseTo(0.1, 12);
    });
  });

  it('sin base (comisión sin inscripciones) la tasa es nula', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: [] });
      await recalcular(c, com.comisionId);
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ base_inicial: 0, desertores: 0, tasa_desercion: null });
    });
  });

  it('sistema adoptado a mitad del periodo: la base son los inscriptos del primer snapshot y base_tardia es verdadero', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { dictado: { diasDesdeInicio: 70 }, alumnos: [...muchos(8, AL_DIA), BAJA, INACTIVO] });
      await recalcular(c, com.comisionId);
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ base_inicial: 10, desertores: 2, base_tardia: true });
    });
  });

  it('el primer snapshot dentro de la ventana de 21 días no es tardío', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { dictado: { diasDesdeInicio: 40 }, primerCorteHace: 25, alumnos: muchos(3, AL_DIA) });
      await recalcular(c, com.comisionId);
      expect((await indicadorDe(c, com.comisionId)).base_tardia).toBe(false);
    });
  });

  it('un alumno que ingresa después de la base no cuenta en desertores ni en la base', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        ...PRIMER_CORTE_EN_VENTANA,
        alumnos: [...muchos(9, AL_DIA), INACTIVO, { ...INACTIVO, visto: haceDias(CORTE, 10) }, { baja: true, visto: haceDias(CORTE, 10) }],
      });
      await recalcular(c, com.comisionId);
      // Base: 10 (los 9 al día y el inactivo de siempre); los dos que entraron tarde quedan fuera.
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ base_inicial: 10, desertores: 1, matriculados: 11, bajas: 1 });
    });
  });

  it('un umbral propio de ventana cambia la base (ventana_matricula_inicial_dias)', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        ...PRIMER_CORTE_EN_VENTANA,
        dictado: { umbrales: { ventana_matricula_inicial_dias: 5 } },
        alumnos: [...muchos(4, AL_DIA), { ...INACTIVO, visto: haceDias(CORTE, 30) }],
      });
      await recalcular(c, com.comisionId);
      // Con ventana de 5 días la base cierra en T-55; el primer snapshot (T-50) es posterior: base tardía.
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ base_inicial: 4, base_tardia: true });
    });
  });
});

describe('entregas al día', () => {
  it('sin actividades vencidas entregas_al_dia es nulo', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: muchos(5, AL_DIA), dictado: { actividades: [{ vence: null }, { vence: 4 }] } });
      await recalcular(c, com.comisionId);
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ entregas_esperadas: 0, entregas_hechas: 0, entregas_al_dia: null });
    });
  });

  it('veinte matriculados, dos vencidas y treinta entregas: tres cuartos al día', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [...muchos(10, { resultados: { 0: 'entregada', 1: 'entregada' } }), ...muchos(10, { resultados: { 0: 'entregada' } })],
        dictado: { actividades: [{ vence: -10 }, { vence: -5 }] },
      });
      await recalcular(c, com.comisionId);
      const i = await indicadorDe(c, com.comisionId);
      expect(i).toMatchObject({ entregas_esperadas: 40, entregas_hechas: 30 });
      expect(i.entregas_al_dia).toBeCloseTo(0.75, 12);
    });
  });

  it('los borradores no cuentan como entregas y las bajas no suman a lo esperado', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [{ resultados: { 0: 'borrador' } }, { resultados: { 0: 'entregada' } }, { baja: true, resultados: { 0: 'entregada' } }],
        dictado: { actividades: [{ vence: -10 }] },
      });
      await recalcular(c, com.comisionId);
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ entregas_esperadas: 2, entregas_hechas: 1, entregas_al_dia: 0.5 });
    });
  });
});

describe('corrección pendiente y espera máxima', () => {
  it('una entrega esperando once días da espera_max_dias 11,0 y cuenta las pendientes', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [
          { resultados: { 0: { entrega: 'entregada', hace: 11, correccion: 'pendiente' } } },
          { resultados: { 0: { entrega: 'entregada', hace: 3, correccion: 'pendiente' } } },
          { resultados: { 0: { entrega: 'entregada', hace: 30, correccion: 'corregida' } } },
        ],
        dictado: { actividades: [{ vence: -20 }] },
      });
      await recalcular(c, com.comisionId);
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ correccion_pendiente: 2, espera_max_dias: 11 });
    });
  });

  it('sin pendientes la espera es nula; las que no tienen fecha de entrega se ignoran en la espera', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: muchos(2, { todoEntregado: true }), dictado: { actividades: [{ vence: -20 }] } });
      await recalcular(c, com.comisionId);
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ correccion_pendiente: 0, espera_max_dias: null });
      await c.query(`UPDATE public.resultado SET correccion = 'pendiente', entregada_en = NULL WHERE entrega = 'entregada'`);
      await recalcular(c, com.comisionId);
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ correccion_pendiente: 2, espera_max_dias: null });
    });
  });

  it('la espera lleva un decimal', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [{ resultados: { 0: { entrega: 'entregada', hace: 11.26, correccion: 'pendiente' } } }],
        dictado: { actividades: [{ vence: -20 }] },
      });
      await recalcular(c, com.comisionId);
      expect((await indicadorDe(c, com.comisionId)).espera_max_dias).toBe(11.3);
    });
  });

  it('solo cuentan las actividades incluidas', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        alumnos: [{ resultados: { 0: { entrega: 'entregada', hace: 15, correccion: 'pendiente' } } }],
        dictado: { actividades: [{ vence: -20, incluida: false }] },
      });
      await recalcular(c, com.comisionId);
      expect(await indicadorDe(c, com.comisionId)).toMatchObject({ correccion_pendiente: 0, espera_max_dias: null });
    });
  });
});

describe('frescura', () => {
  it('la fila calculada con p_ahora ocho días después de T tiene 192 horas', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: muchos(2, AL_DIA) });
      await recalcular(c, com.comisionId, despuesDeCorte(8));
      expect((await indicadorDe(c, com.comisionId)).frescura_horas).toBe(192);
    });
  });

  it('evaluar_frescura actualiza frescura_horas de la última fila de cada comisión activa y de los agregados', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: muchos(2, AL_DIA) });
      await recalcular(c, com.comisionId, CORTE);
      expect((await indicadorDe(c, com.comisionId)).frescura_horas).toBe(0);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(8)]);
      expect((await indicadorDe(c, com.comisionId)).frescura_horas).toBe(192);
      expect(await c.valor<number>('SELECT frescura_horas::float8 FROM public.indicador_dictado')).toBe(192);
      expect(await c.valor<number>('SELECT frescura_horas::float8 FROM public.indicador_carrera')).toBe(192);
    });
  });

  it('con el reloj antes de T la frescura no es negativa', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: muchos(2, AL_DIA) });
      await recalcular(c, com.comisionId, haceDias(CORTE, 3));
      expect((await indicadorDe(c, com.comisionId)).frescura_horas).toBe(0);
    });
  });
});

describe('agregados por dictado y por carrera', () => {
  /** Dos comisiones del mismo dictado: base 10 con 1 desertor y base 30 con 6. */
  async function dosComisiones(c: Cliente): Promise<{ a: string; b: string; dictadoId: string; carreraId: string }> {
    const a = await construirComision(c, { clave: 'a', primerCorteHace: 50, alumnos: [...muchos(9, AL_DIA), BAJA] });
    const b = await construirComision(c, {
      clave: 'b',
      contexto: a.dictado,
      primerCorteHace: 50,
      alumnos: [...muchos(24, AL_DIA), ...muchos(6, BAJA)],
    });
    await recalcular(c, a.comisionId);
    await recalcular(c, b.comisionId);
    return { a: a.comisionId, b: b.comisionId, dictadoId: a.dictado.dictadoId, carreraId: a.dictado.carreraId };
  }

  it('tasa ponderada: 7 de 40 es 0,175 y no el promedio 0,15', async () => {
    await comoDueno(db, async (c) => {
      const { dictadoId, carreraId } = await dosComisiones(c);
      const d = await c.query<{ base_inicial: number; desertores: number; tasa: number; matriculados: number; bajas: number }>(
        `SELECT base_inicial, desertores, tasa_desercion::float8 AS tasa, matriculados, bajas FROM public.indicador_dictado WHERE dictado_id = $1`,
        [dictadoId],
      );
      expect(d).toHaveLength(1);
      expect(d[0]).toMatchObject({ base_inicial: 40, desertores: 7, matriculados: 33, bajas: 7 });
      expect(d[0]?.tasa).toBeCloseTo(0.175, 12);
      const k = await c.query<{ tasa: number; desertores: number }>(
        `SELECT tasa_desercion::float8 AS tasa, desertores FROM public.indicador_carrera WHERE carrera_id = $1`,
        [carreraId],
      );
      expect(k[0]?.desertores).toBe(7);
      expect(k[0]?.tasa).toBeCloseTo(0.175, 12);
    });
  });

  it('una comisión que nunca cargó cuenta en comisiones_totales pero no en comisiones_con_datos', async () => {
    await comoDueno(db, async (c) => {
      const { a, dictadoId } = await dosComisiones(c);
      await c.query(`INSERT INTO public.comision (dictado_id, moodle_group_id, nombre) VALUES ($1, 4242, 'Sin cargas')`, [dictadoId]);
      await recalcular(c, a);
      expect(await c.query(`SELECT comisiones_con_datos, comisiones_totales FROM public.indicador_dictado`)).toEqual([
        { comisiones_con_datos: 2, comisiones_totales: 3 },
      ]);
    });
  });

  it('suma recuentos, toma la mayor espera y la mayor frescura entre comisiones', async () => {
    await comoDueno(db, async (c) => {
      const act: ActividadSpec[] = [{ vence: -20 }];
      const a = await construirComision(c, {
        clave: 'a',
        dictado: { actividades: act },
        alumnos: [{ resultados: { 0: { entrega: 'entregada', hace: 5, correccion: 'pendiente' } } }, AL_DIA],
      });
      const b = await construirComision(c, {
        clave: 'b',
        contexto: a.dictado,
        alumnos: [{ resultados: { 0: { entrega: 'entregada', hace: 12, correccion: 'pendiente' } } }],
      });
      await recalcular(c, a.comisionId);
      await recalcular(c, b.comisionId);
      const fila = await c.query<{ pendientes: number; espera: number; matriculados: number }>(
        `SELECT correccion_pendiente AS pendientes, espera_max_dias::float8 AS espera, matriculados FROM public.indicador_dictado`,
      );
      expect(fila).toEqual([{ pendientes: 2, espera: 12, matriculados: 3 }]);
    });
  });

  it('la carrera agrega solo dictados activos; el dictado cerrado no suma', async () => {
    await comoDueno(db, async (c) => {
      const a = await construirComision(c, { dictado: { clave: 'abierto' }, alumnos: muchos(4, AL_DIA) });
      const cerrado = await construirComision(c, { dictado: { clave: 'cerrado', estado: 'cerrado' }, alumnos: muchos(9, AL_DIA) });
      await recalcular(c, a.comisionId);
      await recalcular(c, cerrado.comisionId);
      expect(await c.valor<number>('SELECT matriculados FROM public.indicador_carrera')).toBe(4);
      expect(await c.cuenta('public.indicador_carrera')).toBe(1);
    });
  });

  it('una comisión cerrada del dictado no entra en los agregados', async () => {
    await comoDueno(db, async (c) => {
      const a = await construirComision(c, { clave: 'a', alumnos: muchos(4, AL_DIA) });
      const b = await construirComision(c, { clave: 'b', contexto: a.dictado, alumnos: muchos(5, AL_DIA), estado: 'cerrada' });
      await recalcular(c, a.comisionId);
      await recalcular(c, b.comisionId);
      expect(await c.query('SELECT matriculados, comisiones_con_datos, comisiones_totales FROM public.indicador_dictado')).toEqual([
        { matriculados: 4, comisiones_con_datos: 1, comisiones_totales: 1 },
      ]);
    });
  });
});

describe('idempotencia', () => {
  it('recalcular con los mismos datos y el mismo p_ahora deja las mismas filas de indicadores y alertas', async () => {
    await comoDueno(db, async (c) => {
      const act: ActividadSpec[] = [{ vence: -10 }, { vence: 2 }];
      const com = await construirComision(c, {
        primerCorteHace: 50,
        dictado: { actividades: act },
        alumnos: [...muchos(7, { abrio: 25, campusHace: 30 }), ...muchos(3, AL_DIA), { resultados: { 0: { entrega: 'entregada', hace: 15, correccion: 'pendiente' } } }],
      });
      const ahora = despuesDeCorte(9);
      const foto = async (): Promise<unknown[]> => {
        const sin = `to_jsonb(t) - 'id' - 'creado_en' - 'actualizado_en'`;
        return [
          await c.query(`SELECT ${sin} AS f FROM public.indicador_comision t ORDER BY fecha`),
          await c.query(`SELECT ${sin} AS f FROM public.indicador_dictado t ORDER BY fecha`),
          await c.query(`SELECT ${sin} AS f FROM public.indicador_carrera t ORDER BY fecha`),
          await c.query(`SELECT ${sin} AS f FROM public.alerta t ORDER BY clave, abierta_en`),
          await c.query(`SELECT clasificacion, motivos, es_activo, es_en_riesgo, es_inactivo, nunca_abrio, racha_sin_entregar, dias_sin_abrir FROM public.estado_alumno ORDER BY id`),
        ];
      };
      await recalcular(c, com.comisionId, ahora);
      const primera = await foto();
      expect((await alertasDe(c, '')).length).toBeGreaterThan(0);
      await recalcular(c, com.comisionId, ahora);
      expect(await foto()).toEqual(primera);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [ahora]);
      expect(await foto()).toEqual(primera);
    });
  });

  it('el bloqueo FOR UPDATE se toma sobre la comisión: recalcular una comisión inexistente no hace nada', async () => {
    await comoDueno(db, async (c) => {
      await recalcular(c, uuidDeterminista('no existe'));
      expect(await c.cuenta('public.indicador_comision')).toBe(0);
    });
  });
});

describe('recálculo del dictado', () => {
  it('recalcular_indicadores_dictado rehace todas las comisiones con datos y deja sin cambio los hechos', async () => {
    await comoDueno(db, async (c) => {
      const a = await construirComision(c, { clave: 'a', alumnos: muchos(3, AL_DIA) });
      const b = await construirComision(c, { clave: 'b', contexto: a.dictado, alumnos: muchos(4, AL_DIA) });
      await c.query('SELECT public.recalcular_indicadores_dictado($1, $2::timestamptz)', [a.dictado.dictadoId, CORTE]);
      expect(await c.cuenta('public.indicador_comision')).toBe(2);
      expect((await indicadorDe(c, a.comisionId)).matriculados).toBe(3);
      expect((await indicadorDe(c, b.comisionId)).matriculados).toBe(4);
      expect(await c.valor<number>('SELECT matriculados FROM public.indicador_dictado')).toBe(7);
    });
  });

  it('los umbrales del dictado se usan en el cálculo: una espera de once días con correccion_aviso_dias 12 no alerta', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        dictado: { actividades: [{ vence: -20 }], umbrales: { correccion_aviso_dias: 12 } },
        alumnos: [{ resultados: { 0: { entrega: 'entregada', hace: 11, correccion: 'pendiente' } } }],
      });
      await recalcular(c, com.comisionId);
      expect(await alertasDe(c, 'correccion_demorada')).toEqual([]);
    });
  });
});
