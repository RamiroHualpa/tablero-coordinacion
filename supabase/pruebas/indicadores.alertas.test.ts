/**
 * Change 7: alertas automáticas (spec alertas-automaticas): tipos y niveles con comparaciones
 * numéricas exactas e inclusivas, frescura con y sin carga, apertura sin duplicados, cierre
 * automático, que el estado de gestión no se pisa, escalamiento, recurrencia, cierre por baja del
 * ámbito y detalle sin datos personales.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { comoDueno, crearBase, SQLSTATE, type Cliente, type Db } from './arnes';
import {
  alertasDe,
  construirComision,
  construirDictado,
  CORTE,
  despuesDeCorte,
  recalcular,
  type ActividadSpec,
  type AlertaFila,
  type AlumnoSpec,
  type ComisionConstruida,
  type OpcionesComision,
} from './indicadores';

let db: Db;

beforeAll(async () => {
  db = await crearBase();
}, 60_000);

afterAll(async () => {
  await db.close();
});

const muchos = (n: number, alumno: AlumnoSpec = {}): AlumnoSpec[] => Array.from({ length: n }, () => ({ ...alumno }));
const AL_DIA: AlumnoSpec = { abrio: 1, todoEntregado: true };
const BAJA: AlumnoSpec = { baja: true };

/** Comisión de base 20 con `n` bajas (los demás al día): deserción n / 20. */
function conDesertores(c: Cliente, n: number, extra: Omit<OpcionesComision, 'alumnos'> = {}): Promise<ComisionConstruida> {
  return construirComision(c, { primerCorteHace: 50, alumnos: [...muchos(20 - n, AL_DIA), ...muchos(n, BAJA)], ...extra });
}

const claveDesercion = (id: string): string => `desercion:comision:${id}`;

/** Cambia el estado de inscripciones (y su fila de la serie) como si hubieran vuelto o se hubieran ido. */
async function cambiarBajas(c: Cliente, inscripciones: string[], baja: boolean): Promise<void> {
  await c.query(`UPDATE public.inscripcion SET estado = $2, motivo_baja = $3, baja_en = $4 WHERE id = ANY ($1::uuid[])`, [
    inscripciones,
    baja ? 'baja' : 'activa',
    baja ? 'suspendido_en_moodle' : null,
    baja ? CORTE : null,
  ]);
  await c.query(`UPDATE public.estado_alumno SET activo_en_moodle = $2 WHERE inscripcion_id = ANY ($1::uuid[])`, [inscripciones, !baja]);
}

/** Las que no son baja (índices desde `desde`) del comienzo de la lista de inscripciones. */
const idsActivos = (com: ComisionConstruida, desde: number, hasta: number): string[] => com.inscripciones.slice(desde, hasta);

describe('deserción por comisión: umbrales con base 20', () => {
  it('un desertor (5 %) no abre alerta', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 1);
      await recalcular(c, com.comisionId);
      expect(await alertasDe(c, 'desercion:')).toEqual([]);
    });
  });

  it('dos desertores (10 %, inclusivo) abren aviso con valor 0,10 y umbral 0,10', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId);
      const alertas = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alertas).toHaveLength(1);
      expect(alertas[0]).toMatchObject({
        tipo: 'desercion', nivel: 'aviso', ambito: 'comision', ambito_id: com.comisionId, estado: 'abierta', umbral: 0.1,
        condicion_vigente: true, cerrada_en: null, responsable_id: null, notas: null,
      });
      expect(alertas[0]?.valor).toBeCloseTo(0.1, 12);
    });
  });

  it('tres desertores (15 %, inclusivo) son críticos con valor 0,15 y umbral 0,15', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 3);
      await recalcular(c, com.comisionId);
      const [alerta] = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alerta).toMatchObject({ nivel: 'critica', umbral: 0.15 });
      expect(alerta?.valor).toBeCloseTo(0.15, 12);
    });
  });

  it('mezcla de bajas e inactivos: cuentan los dos', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, {
        primerCorteHace: 50,
        alumnos: [...muchos(17, AL_DIA), BAJA, { abrio: 30, campusHace: 30 }, { abrio: 40, campusHace: 40 }],
      });
      await recalcular(c, com.comisionId);
      const [alerta] = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alerta).toMatchObject({ nivel: 'critica', detalle: { base: 20, desertores: 3, bajas: 1, inactivos: 2, base_tardia: false } });
    });
  });

  it('un umbral propio del dictado cambia el resultado: 12 % con aviso 0,2 y crítica 0,3 no alerta', async () => {
    await comoDueno(db, async (c) => {
      const propio = await construirComision(c, {
        dictado: { clave: 'propio', umbrales: { desercion_aviso: 0.2, desercion_critica: 0.3 } },
        primerCorteHace: 50,
        alumnos: [...muchos(22, AL_DIA), ...muchos(3, BAJA)],
      });
      const defecto = await construirComision(c, {
        dictado: { clave: 'defecto' },
        primerCorteHace: 50,
        alumnos: [...muchos(22, AL_DIA), ...muchos(3, BAJA)],
      });
      await recalcular(c, propio.comisionId);
      await recalcular(c, defecto.comisionId);
      expect(await alertasDe(c, claveDesercion(propio.comisionId))).toEqual([]);
      expect(await alertasDe(c, claveDesercion(defecto.comisionId))).toHaveLength(1);
    });
  });

  it('con base tardía el detalle lo declara', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: [...muchos(8, AL_DIA), ...muchos(2, BAJA)] });
      await recalcular(c, com.comisionId);
      const [alerta] = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alerta?.detalle).toMatchObject({ base_tardia: true, base: 10, desertores: 2 });
    });
  });

  it('el dictado y la carrera abren su propia alerta con la tasa ponderada (7 de 40)', async () => {
    await comoDueno(db, async (c) => {
      const a = await construirComision(c, { clave: 'a', primerCorteHace: 50, alumnos: [...muchos(9, AL_DIA), BAJA] });
      const b = await construirComision(c, { clave: 'b', contexto: a.dictado, primerCorteHace: 50, alumnos: [...muchos(24, AL_DIA), ...muchos(6, BAJA)] });
      await recalcular(c, a.comisionId);
      await recalcular(c, b.comisionId);
      const dictado = await alertasDe(c, `desercion:dictado:${a.dictado.dictadoId}`);
      const carrera = await alertasDe(c, `desercion:carrera:${a.dictado.carreraId}`);
      expect(dictado).toHaveLength(1);
      expect(carrera).toHaveLength(1);
      expect(dictado[0]).toMatchObject({ nivel: 'critica', ambito: 'dictado', ambito_id: a.dictado.dictadoId });
      expect(dictado[0]?.valor).toBeCloseTo(0.175, 12);
      expect(carrera[0]).toMatchObject({ nivel: 'critica', ambito: 'carrera', ambito_id: a.dictado.carreraId });
      // Por comisión: la A está en aviso (10 %) y la B es crítica (20 %).
      expect((await alertasDe(c, claveDesercion(a.comisionId)))[0]?.nivel).toBe('aviso');
      expect((await alertasDe(c, claveDesercion(b.comisionId)))[0]?.nivel).toBe('critica');
    });
  });
});

describe('datos sin frescura', () => {
  const frescura = (id: string): string => `sin_datos_frescos:comision:${id}`;

  async function cargada(c: Cliente): Promise<ComisionConstruida> {
    const com = await construirComision(c, { alumnos: muchos(3, AL_DIA) });
    await recalcular(c, com.comisionId, CORTE);
    return com;
  }

  it('ocho días sin cargar: aviso', async () => {
    await comoDueno(db, async (c) => {
      const com = await cargada(c);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(8)]);
      const [a] = await alertasDe(c, frescura(com.comisionId));
      expect(a).toMatchObject({ nivel: 'aviso', tipo: 'sin_datos_frescos', umbral: 7, detalle: { nunca: false } });
      expect(a?.valor).toBeCloseTo(8, 9);
    });
  });

  it('quince días sin cargar: crítica; y en el borde de 7 y 14 días exactos todavía no se supera', async () => {
    await comoDueno(db, async (c) => {
      const com = await cargada(c);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(7)]);
      expect(await alertasDe(c, frescura(com.comisionId))).toEqual([]);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(14)]);
      expect((await alertasDe(c, frescura(com.comisionId)))[0]?.nivel).toBe('aviso');
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(15)]);
      const alertas = await alertasDe(c, frescura(com.comisionId));
      expect(alertas).toHaveLength(1);
      expect(alertas[0]).toMatchObject({ nivel: 'critica', umbral: 14, estado: 'abierta' });
    });
  });

  it('una nueva carga normaliza la frescura y la alerta sin gestionar se cierra sola', async () => {
    await comoDueno(db, async (c) => {
      const com = await cargada(c);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(9)]);
      expect(await alertasDe(c, frescura(com.comisionId))).toHaveLength(1);
      await recalcular(c, com.comisionId, despuesDeCorte(0.5));
      const [a] = await alertasDe(c, frescura(com.comisionId));
      expect(a).toMatchObject({ estado: 'resuelta', cerrada_automaticamente: true, condicion_vigente: false });
    });
  });

  it('comisión que nunca cargó: aviso con detalle {nunca: true} una vez pasados 7 días del inicio', async () => {
    await comoDueno(db, async (c) => {
      const d = await construirDictado(c, { diasDesdeInicio: 10 });
      await c.query(`INSERT INTO public.comision (id, dictado_id, moodle_group_id, nombre) VALUES ('33333333-3333-4333-8333-333333333333', $1, 31, 'Nunca cargó')`, [d.dictadoId]);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [CORTE]);
      const [a] = await alertasDe(c, frescura('33333333-3333-4333-8333-333333333333'));
      expect(a).toMatchObject({ nivel: 'aviso', valor: null, detalle: { nunca: true }, estado: 'abierta' });
    });
  });

  it('comisión que nunca cargó pero el periodo empezó hace 3 días: sin alerta; a 20 días: crítica', async () => {
    await comoDueno(db, async (c) => {
      const reciente = await construirDictado(c, { clave: 'reciente', diasDesdeInicio: 3 });
      const viejo = await construirDictado(c, { clave: 'viejo', diasDesdeInicio: 20 });
      await c.query(`INSERT INTO public.comision (id, dictado_id, moodle_group_id, nombre) VALUES ('44444444-4444-4444-8444-444444444444', $1, 41, 'R'), ('55555555-5555-4555-8555-555555555555', $2, 42, 'V')`, [reciente.dictadoId, viejo.dictadoId]);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [CORTE]);
      expect(await alertasDe(c, frescura('44444444-4444-4444-8444-444444444444'))).toEqual([]);
      expect((await alertasDe(c, frescura('55555555-5555-4555-8555-555555555555')))[0]).toMatchObject({ nivel: 'critica', detalle: { nunca: true } });
    });
  });

  it('una comisión cerrada no alerta por frescura y cierra la alerta que tenía', async () => {
    await comoDueno(db, async (c) => {
      const com = await cargada(c);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(9)]);
      expect((await alertasDe(c, frescura(com.comisionId)))[0]?.estado).toBe('abierta');
      await c.query(`UPDATE public.comision SET estado = 'cerrada' WHERE id = $1`, [com.comisionId]);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(10)]);
      expect((await alertasDe(c, frescura(com.comisionId)))[0]).toMatchObject({ estado: 'resuelta', cerrada_automaticamente: true });
    });
  });

  it('frescura_aviso_dias propio del dictado: con 10 días, a los 8 no hay alerta', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: muchos(3, AL_DIA), dictado: { umbrales: { frescura_aviso_dias: 10 } } });
      await recalcular(c, com.comisionId, CORTE);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(8)]);
      expect(await alertasDe(c, frescura(com.comisionId))).toEqual([]);
    });
  });
});

describe('corrección demorada', () => {
  const pendiente = (hace: number): AlumnoSpec => ({ resultados: { 0: { entrega: 'entregada', hace, correccion: 'pendiente' } } });
  const act: ActividadSpec[] = [{ vence: -30 }];

  async function alertaPara(hace: number): Promise<AlertaFila | undefined> {
    return comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: [pendiente(hace), AL_DIA], dictado: { actividades: act } });
      await recalcular(c, com.comisionId);
      return (await alertasDe(c, `correccion_demorada:comision:${com.comisionId}`))[0];
    });
  }

  it('once días de espera: aviso con valor 11 y umbral 10', async () => {
    expect(await alertaPara(11)).toMatchObject({ nivel: 'aviso', valor: 11, umbral: 10, tipo: 'correccion_demorada', detalle: { pendientes: 1 } });
  });

  it('diez días exactos no superan el umbral', async () => {
    expect(await alertaPara(10)).toBeUndefined();
  });

  it('veinte días exactos siguen en aviso y veintiuno son críticos', async () => {
    expect((await alertaPara(20))?.nivel).toBe('aviso');
    expect(await alertaPara(21)).toMatchObject({ nivel: 'critica', umbral: 20, valor: 21 });
  });
});

describe('entrega baja a pocos días del vencimiento', () => {
  /** Veinte matriculados; `entregaron` de ellos entregaron la actividad 0. */
  async function conEntregas(c: Cliente, entregaron: number, actividades: ActividadSpec[]): Promise<ComisionConstruida> {
    const com = await construirComision(c, {
      alumnos: [...muchos(entregaron, { todoEntregado: false, resultados: { 0: 'entregada' }, abrio: 1 }), ...muchos(20 - entregaron, { abrio: 1 })],
      dictado: { actividades },
    });
    await recalcular(c, com.comisionId);
    return com;
  }
  const alertas = (c: Cliente, com: ComisionConstruida): Promise<AlertaFila[]> => alertasDe(c, `entrega_baja:comision:${com.comisionId}:`);

  it('faltan dos días y entregó el 40 %: aviso con valor 0,40 y clave con la actividad', async () => {
    await comoDueno(db, async (c) => {
      const com = await conEntregas(c, 8, [{ vence: 2 }]);
      const [a] = await alertas(c, com);
      expect(a).toMatchObject({ nivel: 'aviso', umbral: 0.5, tipo: 'entrega_baja', detalle: { entregaron: 8, matriculados: 20, dias_para_vencer: 2 } });
      expect(a?.valor).toBeCloseTo(0.4, 12);
      expect(a?.clave).toBe(`entrega_baja:comision:${com.comisionId}:${com.dictado.actividades[0]?.id ?? ''}`);
      expect(a?.detalle).toHaveProperty('actividad_id', com.dictado.actividades[0]?.id);
    });
  });

  it('una tarea que vence en diez días con 0 % entregado no abre alerta', async () => {
    await comoDueno(db, async (c) => {
      const com = await conEntregas(c, 0, [{ vence: 10 }]);
      expect(await alertas(c, com)).toEqual([]);
    });
  });

  it('los bordes: 50 % exacto no alerta, 25 % exacto es aviso, menos de 25 % es crítica; a 3 días sí, a 3,5 no', async () => {
    await comoDueno(db, async (c) => {
      expect(await alertas(c, await conEntregas(c, 10, [{ vence: 2 }]))).toEqual([]);
    });
    await comoDueno(db, async (c) => {
      expect((await alertas(c, await conEntregas(c, 5, [{ vence: 2 }])))[0]?.nivel).toBe('aviso');
    });
    await comoDueno(db, async (c) => {
      expect((await alertas(c, await conEntregas(c, 4, [{ vence: 2 }])))[0]).toMatchObject({ nivel: 'critica', umbral: 0.25 });
    });
    await comoDueno(db, async (c) => {
      expect((await alertas(c, await conEntregas(c, 0, [{ vence: 3 }])))[0]?.nivel).toBe('critica');
    });
    await comoDueno(db, async (c) => {
      expect(await alertas(c, await conEntregas(c, 0, [{ vence: 3.5 }]))).toEqual([]);
    });
  });

  it('solo cuentan tareas incluidas y visibles; un cuestionario o una actividad ya vencida no alertan', async () => {
    await comoDueno(db, async (c) => {
      const com = await conEntregas(c, 0, [
        { vence: 2, modulo: 'quiz', tipo: 'cuestionario' },
        { vence: 2, incluida: false },
        { vence: 2, visible: false },
        { vence: -1 },
      ]);
      expect(await alertas(c, com)).toEqual([]);
    });
  });

  it('abre una alerta por actividad y las cierra solas cuando la actividad deja de estar en la ventana', async () => {
    await comoDueno(db, async (c) => {
      const com = await conEntregas(c, 0, [{ vence: 1 }, { vence: 2 }]);
      expect(await alertas(c, com)).toHaveLength(2);
      await c.query(`UPDATE public.actividad SET vence = vence + interval '30 days' WHERE cmid = 1000`);
      await recalcular(c, com.comisionId, despuesDeCorte(0.1));
      const despues = await alertas(c, com);
      expect(despues.map((a) => a.estado).sort()).toEqual(['abierta', 'resuelta']);
      expect(despues.find((a) => a.estado === 'resuelta')?.cerrada_automaticamente).toBe(true);
    });
  });

  it('entrega_baja_dias_previos propio del dictado amplía la ventana', async () => {
    await comoDueno(db, async (c) => {
      const com = await construirComision(c, { alumnos: muchos(10, { abrio: 1 }), dictado: { actividades: [{ vence: 9 }], umbrales: { entrega_baja_dias_previos: 10 } } });
      await recalcular(c, com.comisionId);
      expect((await alertas(c, com))[0]?.nivel).toBe('critica');
    });
  });
});

describe('saturación', () => {
  const dosVencidas: ActividadSpec[] = [{ vence: -10 }, { vence: -5 }];
  /** `n` alumnos en riesgo por racha y el resto al día. */
  async function conRiesgo(c: Cliente, total: number, enRiesgo: number): Promise<ComisionConstruida> {
    const com = await construirComision(c, {
      alumnos: [...muchos(enRiesgo, { abrio: 1 }), ...muchos(total - enRiesgo, AL_DIA)],
      dictado: { actividades: dosVencidas },
    });
    await recalcular(c, com.comisionId);
    return com;
  }
  const alertas = (c: Cliente, com: ComisionConstruida): Promise<AlertaFila[]> => alertasDe(c, `saturacion:comision:${com.comisionId}`);

  it('19 de 20 en riesgo abre la alerta de saturación', async () => {
    await comoDueno(db, async (c) => {
      const com = await conRiesgo(c, 20, 19);
      const [a] = await alertas(c, com);
      expect(a).toMatchObject({ nivel: 'aviso', umbral: 0.9, detalle: { matriculados: 20, en_riesgo: 19 } });
      expect(a?.valor).toBeCloseTo(0.95, 12);
    });
  });

  it('18 de 20 (90 % exacto) la abre y 17 de 20 no', async () => {
    await comoDueno(db, async (c) => {
      expect(await alertas(c, await conRiesgo(c, 20, 18))).toHaveLength(1);
    });
    await comoDueno(db, async (c) => {
      expect(await alertas(c, await conRiesgo(c, 20, 17))).toEqual([]);
    });
  });

  it('4 de 4 en riesgo no abre (menos de 8 matriculados) y 8 de 8 sí', async () => {
    await comoDueno(db, async (c) => {
      expect(await alertas(c, await conRiesgo(c, 4, 4))).toEqual([]);
    });
    await comoDueno(db, async (c) => {
      expect(await alertas(c, await conRiesgo(c, 8, 8))).toHaveLength(1);
    });
  });
});

describe('ciclo de vida: apertura única y reevaluación', () => {
  it('reevaluar con la condición vigente no duplica y actualiza valor y evaluada_en', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      const [antes] = await alertasDe(c, claveDesercion(com.comisionId));
      await cambiarBajas(c, idsActivos(com, 0, 1), true);
      await recalcular(c, com.comisionId, despuesDeCorte(1));
      const despues = await alertasDe(c, claveDesercion(com.comisionId));
      expect(despues).toHaveLength(1);
      expect(despues[0]).toMatchObject({ id: antes?.id, nivel: 'critica', estado: 'abierta' });
      expect(despues[0]?.valor).toBeCloseTo(0.15, 12);
      expect(new Date(despues[0]?.evaluada_en ?? '').getTime()).toBeGreaterThan(new Date(antes?.evaluada_en ?? '').getTime());
    });
  });

  it('bajar de crítica a aviso solo actualiza el nivel', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 3);
      await recalcular(c, com.comisionId);
      const [antes] = await alertasDe(c, claveDesercion(com.comisionId));
      expect(antes?.nivel).toBe('critica');
      await cambiarBajas(c, com.inscripciones.slice(17, 18), false);
      await recalcular(c, com.comisionId, despuesDeCorte(1));
      const despues = await alertasDe(c, claveDesercion(com.comisionId));
      expect(despues).toHaveLength(1);
      expect(despues[0]).toMatchObject({ id: antes?.id, nivel: 'aviso', estado: 'abierta' });
    });
  });

  it('nunca hay dos alertas vivas con la misma clave aunque se recalcule muchas veces', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      for (let k = 0; k < 4; k += 1) await recalcular(c, com.comisionId, despuesDeCorte(k));
      const vivas = await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.alerta WHERE estado IN ('abierta', 'en_revision') GROUP BY clave HAVING count(*) > 1`,
      );
      expect(vivas).toEqual([]);
      expect((await alertasDe(c, claveDesercion(com.comisionId))).length).toBe(1);
    });
  });

  it('el índice de unicidad de la clave viva sigue protegiendo ante una inserción duplicada', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId);
      const error = await c.intentar(
        `INSERT INTO public.alerta (clave, tipo, nivel, ambito, ambito_id) VALUES ($1, 'desercion', 'aviso', 'comision', $2)`,
        [claveDesercion(com.comisionId), com.comisionId],
      );
      expect(error?.codigo).toBe(SQLSTATE.unicidad);
    });
  });
});

describe('ciclo de vida: cierre automático y estado de gestión', () => {
  /** Alerta de deserción abierta y luego normalizada (los dos desertores vuelven). */
  async function normalizar(c: Cliente, com: ComisionConstruida, ahora: string): Promise<AlertaFila[]> {
    await cambiarBajas(c, com.inscripciones.slice(18), false);
    await recalcular(c, com.comisionId, ahora);
    return alertasDe(c, claveDesercion(com.comisionId));
  }

  it('se normaliza una alerta sin gestionar: pasa a resuelta y queda cerrada automáticamente', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      const ahora = despuesDeCorte(1);
      const [a] = await normalizar(c, com, ahora);
      expect(a).toMatchObject({ estado: 'resuelta', cerrada_automaticamente: true, condicion_vigente: false });
      expect(new Date(a?.cerrada_en ?? '').toISOString()).toBe(new Date(ahora).toISOString());
    });
  });

  it('una alerta en revisión con responsable y notas conserva todo y solo marca condicion_vigente en falso', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`INSERT INTO auth.users (id, email) VALUES ('66666666-6666-4666-8666-666666666666', 'r@example.edu')`);
      await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ('66666666-6666-4666-8666-666666666666', 'Responsable Ficticio', 'coordinacion_carrera')`);
      await c.query(
        `UPDATE public.alerta SET estado = 'en_revision', responsable_id = '66666666-6666-4666-8666-666666666666', notas = 'Seguimiento en curso'`,
      );
      const [a] = await normalizar(c, com, despuesDeCorte(1));
      expect(a).toMatchObject({
        estado: 'en_revision', responsable_id: '66666666-6666-4666-8666-666666666666', notas: 'Seguimiento en curso',
        condicion_vigente: false, cerrada_en: null, cerrada_automaticamente: false,
      });
    });
  });

  it('una alerta abierta con responsable no se cierra sola; tampoco una abierta solo con notas', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`INSERT INTO auth.users (id, email) VALUES ('66666666-6666-4666-8666-666666666666', 'r@example.edu')`);
      await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ('66666666-6666-4666-8666-666666666666', 'Responsable Ficticio', 'coordinacion_carrera')`);
      await c.query(`UPDATE public.alerta SET responsable_id = '66666666-6666-4666-8666-666666666666'`);
      const [a] = await normalizar(c, com, despuesDeCorte(1));
      expect(a).toMatchObject({ estado: 'abierta', responsable_id: '66666666-6666-4666-8666-666666666666', condicion_vigente: false, cerrada_en: null });
    });
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`UPDATE public.alerta SET notas = 'Hablar con el tutor'`);
      const [a] = await normalizar(c, com, despuesDeCorte(1));
      expect(a).toMatchObject({ estado: 'abierta', notas: 'Hablar con el tutor', condicion_vigente: false });
    });
  });

  it('si la condición vuelve a cumplirse, la alerta en revisión recupera condicion_vigente sin cambiar su gestión', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`UPDATE public.alerta SET estado = 'en_revision', notas = 'Nota'`);
      await normalizar(c, com, despuesDeCorte(1));
      await cambiarBajas(c, com.inscripciones.slice(18), true);
      await recalcular(c, com.comisionId, despuesDeCorte(2));
      const alertas = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alertas).toHaveLength(1);
      expect(alertas[0]).toMatchObject({ estado: 'en_revision', notas: 'Nota', condicion_vigente: true });
    });
  });

  it('las funciones de cálculo nunca cambian responsable_id ni notas, en ningún estado', async () => {
    await comoDueno(db, async (c) => {
      await c.query(`INSERT INTO auth.users (id, email) VALUES ('66666666-6666-4666-8666-666666666666', 'r@example.edu')`);
      await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ('66666666-6666-4666-8666-666666666666', 'Responsable Ficticio', 'coordinacion_carrera')`);
      for (const estado of ['abierta', 'en_revision', 'descartada']) {
        const com = await conDesertores(c, 2, { dictado: { clave: `d-${estado}` } });
        await recalcular(c, com.comisionId, CORTE);
        await c.query(`UPDATE public.alerta SET estado = $1, responsable_id = '66666666-6666-4666-8666-666666666666', notas = 'N-' || $1 WHERE ambito_id = $2`, [estado, com.comisionId]);
        const antes = (await alertasDe(c, claveDesercion(com.comisionId)))[0];
        await recalcular(c, com.comisionId, despuesDeCorte(1));
        await normalizar(c, com, despuesDeCorte(2));
        await cambiarBajas(c, com.inscripciones.slice(18), true);
        await recalcular(c, com.comisionId, despuesDeCorte(3));
        // La alerta gestionada conserva responsable y notas; si la recurrencia abre otra, esa nace limpia.
        const todas = await alertasDe(c, claveDesercion(com.comisionId));
        const misma = todas.find((a) => a.id === antes?.id);
        expect(misma?.responsable_id, estado).toBe(antes?.responsable_id);
        expect(misma?.notas, estado).toBe(antes?.notas);
        for (const otra of todas.filter((a) => a.id !== antes?.id)) {
          expect(otra.responsable_id, estado).toBeNull();
          expect(otra.notas, estado).toBeNull();
        }
      }
    });
  });
});

describe('ciclo de vida: descartadas, escalamiento y recurrencia', () => {
  it('una alerta descartada con la condición vigente no se reabre ni se abre otra', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`UPDATE public.alerta SET estado = 'descartada', cerrada_en = now()`);
      await recalcular(c, com.comisionId, despuesDeCorte(1));
      await recalcular(c, com.comisionId, despuesDeCorte(2));
      const alertas = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alertas).toHaveLength(1);
      expect(alertas[0]).toMatchObject({ estado: 'descartada', condicion_vigente: true });
    });
  });

  it('una descartada de aviso que se agrava a crítica vuelve a abierta con nivel crítica', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`UPDATE public.alerta SET estado = 'descartada', cerrada_en = now()`);
      await cambiarBajas(c, com.inscripciones.slice(0, 1), true);
      await recalcular(c, com.comisionId, despuesDeCorte(1));
      const alertas = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alertas).toHaveLength(1);
      expect(alertas[0]).toMatchObject({ estado: 'abierta', nivel: 'critica', cerrada_en: null, cerrada_automaticamente: false });
    });
  });

  it('una descartada crítica que baja a aviso solo actualiza el nivel y sigue descartada', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 3);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`UPDATE public.alerta SET estado = 'descartada', cerrada_en = now()`);
      await cambiarBajas(c, com.inscripciones.slice(17, 18), false);
      await recalcular(c, com.comisionId, despuesDeCorte(1));
      const alertas = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alertas).toHaveLength(1);
      expect(alertas[0]).toMatchObject({ estado: 'descartada', nivel: 'aviso' });
    });
  });

  it('una descartada cuya condición se normaliza y vuelve genera una alerta nueva', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`UPDATE public.alerta SET estado = 'descartada', cerrada_en = now()`);
      await cambiarBajas(c, com.inscripciones.slice(18), false);
      await recalcular(c, com.comisionId, despuesDeCorte(1));
      expect((await alertasDe(c, claveDesercion(com.comisionId)))[0]).toMatchObject({ estado: 'descartada', condicion_vigente: false });
      await cambiarBajas(c, com.inscripciones.slice(18), true);
      await recalcular(c, com.comisionId, despuesDeCorte(2));
      const alertas = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alertas).toHaveLength(2);
      expect(alertas.map((a) => a.estado).sort()).toEqual(['abierta', 'descartada']);
      expect(new Set(alertas.map((a) => a.id)).size).toBe(2);
    });
  });

  it('reaparece tras resolverse: una alerta nueva con otro id y la misma clave', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      const [primera] = await alertasDe(c, claveDesercion(com.comisionId));
      await cambiarBajas(c, com.inscripciones.slice(18), false);
      await recalcular(c, com.comisionId, despuesDeCorte(1));
      await cambiarBajas(c, com.inscripciones.slice(18), true);
      await recalcular(c, com.comisionId, despuesDeCorte(2));
      const alertas = await alertasDe(c, claveDesercion(com.comisionId));
      expect(alertas).toHaveLength(2);
      expect(alertas[0]).toMatchObject({ id: primera?.id, estado: 'resuelta' });
      expect(alertas[1]).toMatchObject({ estado: 'abierta', clave: primera?.clave });
      expect(alertas[1]?.id).not.toBe(primera?.id);
    });
  });
});

describe('cierre por baja del ámbito', () => {
  it('una comisión cerrada deja resuelta su alerta abierta sin responsable en la próxima evaluación', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`UPDATE public.comision SET estado = 'cerrada' WHERE id = $1`, [com.comisionId]);
      await recalcular(c, com.comisionId, despuesDeCorte(1));
      expect((await alertasDe(c, claveDesercion(com.comisionId)))[0]).toMatchObject({ estado: 'resuelta', cerrada_automaticamente: true });
    });
  });

  it('evaluar_frescura también cierra las alertas de cualquier tipo de una comisión o dictado cerrados', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      expect((await alertasDe(c, 'desercion:'))).toHaveLength(3);
      await c.query(`UPDATE public.dictado SET estado = 'cerrado' WHERE id = $1`, [com.dictado.dictadoId]);
      await c.query('SELECT public.evaluar_frescura($1::timestamptz)', [despuesDeCorte(1)]);
      const estados = (await alertasDe(c, 'desercion:')).map((a) => `${a.ambito}:${a.estado}`).sort();
      expect(estados).toEqual(['carrera:abierta', 'comision:resuelta', 'dictado:resuelta']);
    });
  });

  it('una alerta en revisión de un ámbito cerrado no se cierra: solo pierde la condición vigente', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId, CORTE);
      await c.query(`UPDATE public.alerta SET estado = 'en_revision' WHERE ambito = 'comision'`);
      await c.query(`UPDATE public.comision SET estado = 'cerrada' WHERE id = $1`, [com.comisionId]);
      await recalcular(c, com.comisionId, despuesDeCorte(1));
      expect((await alertasDe(c, claveDesercion(com.comisionId)))[0]).toMatchObject({ estado: 'en_revision', condicion_vigente: false });
    });
  });
});

describe('alertas sin datos personales', () => {
  it('el detalle de cada tipo solo tiene recuentos, claves de actividad y banderas', async () => {
    await comoDueno(db, async (c) => {
      const act: ActividadSpec[] = [{ vence: -10 }, { vence: -5 }, { vence: 2 }];
      const com = await construirComision(c, {
        primerCorteHace: 50,
        dictado: { actividades: act },
        alumnos: [
          ...muchos(9, { abrio: 1 }),
          ...muchos(3, BAJA),
          { resultados: { 0: { entrega: 'entregada', hace: 15, correccion: 'pendiente' } } },
        ],
      });
      await recalcular(c, com.comisionId, despuesDeCorte(9));
      const todas = await alertasDe(c, '');
      expect(new Set(todas.map((a) => a.tipo))).toEqual(
        new Set(['desercion', 'sin_datos_frescos', 'correccion_demorada', 'entrega_baja', 'saturacion']),
      );
      const permitidas: Record<string, string[]> = {
        desercion: ['base', 'desertores', 'bajas', 'inactivos', 'base_tardia'],
        sin_datos_frescos: ['nunca'],
        correccion_demorada: ['pendientes'],
        entrega_baja: ['actividad_id', 'entregaron', 'matriculados', 'dias_para_vencer'],
        saturacion: ['matriculados', 'en_riesgo'],
      };
      for (const alerta of todas) {
        expect(Object.keys(alerta.detalle ?? {}).sort(), alerta.tipo).toEqual([...(permitidas[alerta.tipo] ?? [])].sort());
        for (const valor of Object.values(alerta.detalle ?? {})) {
          // Números y banderas; la única cadena es el identificador (UUID) de la actividad.
          if (typeof valor === 'string') expect(valor).toMatch(/^[0-9a-f-]{36}$/);
        }
      }
      const texto = JSON.stringify(todas);
      expect(texto).not.toMatch(/Apellido|Nombre\d|moodle/i);
    });
  });

  it('el detalle de la deserción contiene únicamente base, desertores, bajas, inactivos y base_tardia', async () => {
    await comoDueno(db, async (c) => {
      const com = await conDesertores(c, 2);
      await recalcular(c, com.comisionId);
      const [a] = await alertasDe(c, claveDesercion(com.comisionId));
      expect(Object.keys(a?.detalle ?? {}).sort()).toEqual(['bajas', 'base', 'base_tardia', 'desertores', 'inactivos']);
    });
  });
});
