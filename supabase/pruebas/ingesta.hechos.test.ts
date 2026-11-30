/**
 * Ingesta (change 4): escritura de hechos y serie. Usa la serie sintética de cuatro cortes
 * (`contrato/ejemplos/sinteticos/serie/`) sobre el catálogo sintético, y documentos del contrato
 * para los casos de borde.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, comoDueno, crearBase, ids, type Cliente, type Db } from './arnes';
import { crearBaseConCatalogo } from './fixture';
import {
  contarHechos,
  escenario,
  ingestar,
  leerEjemplo,
  variante,
  type Documento,
  type OpcionesEscenario,
  req,
} from './ingesta';

const FECHAS = ['2026-10-30', '2026-11-06', '2026-11-13', '2026-11-20'] as const;

/** Base con el catálogo sintético; `limpia` solo tiene las migraciones. */
let db: Db;
let limpia: Db;
let serie: Documento[];
const TUTOR = ids.usuario('tutor.a1c1@example.edu');

beforeAll(async () => {
  db = await crearBaseConCatalogo();
  limpia = await crearBase();
  // Estas pruebas miden lo que escribe la ingesta por sí sola: se quita el cálculo del change 7 (que
  // completa clasificación y días sin abrir). La ingesta con el cálculo real se prueba en indicadores.integracion.test.ts.
  for (const base of [db, limpia]) {
    await base.exec(`
      DROP FUNCTION public.recalcular_indicadores(uuid, timestamptz);
      DROP FUNCTION public.evaluar_frescura(timestamptz);`);
  }
  serie = FECHAS.map((f) => leerEjemplo(`sinteticos/serie/${f}/sede-a-prog1-c1.json`));
}, 120_000);

afterAll(async () => {
  await db.close();
  await limpia.close();
});

/** Ejecuta como el tutor de la comisión 1 de PROG1 (sede A) del catálogo sintético. */
function comoTutor<T>(fn: (c: Cliente) => Promise<T>): Promise<T> {
  return como(db, TUTOR, fn);
}

async function filas<T extends object>(c: Cliente, sql: string, params: unknown[] = []): Promise<T[]> {
  await c.cambiarA('dueno');
  try {
    return await c.query<T>(sql, params);
  } finally {
    await c.cambiarA(TUTOR);
  }
}

async function cuenta(c: Cliente, tabla: string, donde?: string): Promise<number> {
  await c.cambiarA('dueno');
  try {
    return await c.cuenta(`public.${tabla}`, donde);
  } finally {
    await c.cambiarA(TUTOR);
  }
}

/** Resultados indexados por `usuario/cmid` de un documento. */
function matriz(doc: Documento): Map<string, string> {
  const m = new Map<string, string>();
  for (const a of doc.comisiones[0].alumnos) for (const r of a.resultados) m.set(`${String(a.moodle_user_id)}/${String(r.cmid)}`, JSON.stringify(r));
  return m;
}

function cambiosEntre(antes: Documento, despues: Documento): string[] {
  const previa = matriz(antes);
  return [...matriz(despues)].filter(([k, v]) => previa.has(k) && previa.get(k) !== v).map(([k]) => k);
}

describe('serie sintética de cuatro cortes', () => {
  it('la serie tiene los cambios que se esperan entre cortes', () => {
    expect(cambiosEntre(req(serie[0]), req(serie[1]))).toHaveLength(14);
    expect(cambiosEntre(req(serie[1]), req(serie[2]))).toHaveLength(10);
    expect(cambiosEntre(req(serie[2]), req(serie[3]))).toHaveLength(15);
  });

  it('primera carga: alumnos, inscripciones, resultados y serie sin historial', async () => {
    await comoTutor(async (c) => {
      const r = await ingestar(c, serie[0]);
      expect(r).toMatchObject({ ok: true, duplicado: false });
      const resumen = r.snapshots?.[0]?.resumen;
      expect(resumen?.alumnos).toEqual({ total: 16, nuevos: 16, bajas_nuevas: 1, reincorporados: 0 });
      expect(resumen?.resultados).toEqual({ total: 224, nuevos: 224, cambiados: 0, sin_cambios: 0 });
      expect(resumen?.actividades).toMatchObject({ total: 14, nuevas: 0, actualizadas: 0, sin_clasificar: 0 });
      expect(resumen?.comision_nueva).toBe(false);
      expect(resumen?.docentes).toBe(2);
      expect(await cuenta(c, 'alumno')).toBe(16);
      expect(await cuenta(c, 'inscripcion', `estado = 'activa'`)).toBe(15);
      expect(await cuenta(c, 'inscripcion', `estado = 'baja' AND motivo_baja = 'suspendido_en_moodle'`)).toBe(1);
      expect(await cuenta(c, 'resultado')).toBe(224);
      expect(await cuenta(c, 'resultado_historial')).toBe(0);
      expect(await cuenta(c, 'estado_alumno')).toBe(16);
      expect(await cuenta(c, 'inscripcion', `primera_vez_visto = '2026-10-30T10:00:00-03:00'`)).toBe(16);
      const baja = await filas<{ baja_en: string }>(c, `SELECT baja_en::text FROM public.inscripcion WHERE estado = 'baja'`);
      expect(baja).toHaveLength(1);
      expect(new Date(req(baja[0]).baja_en).toISOString()).toBe('2026-10-30T13:00:00.000Z');
    });
  });

  it('cuatro cortes: historial por cambio, una fila de serie por alumno y snapshot, y línea de tiempo', async () => {
    // Un resultado que cambió en el corte 2 vuelve a cambiar en el corte 3.
    const doble = cambiosEntre(req(serie[0]), req(serie[1]))[0];
    expect(doble).toBeDefined();
    const [u0, k0] = (doble ?? '/').split('/').map(Number);
    const fijar = (d: Documento): void => {
      const r = req(req(d.comisiones[0].alumnos.find((a) => a.moodle_user_id === u0)).resultados.find((x) => x.cmid === k0));
      Object.assign(r, { entrega: 'entregada', entregada_en: '2026-11-10T10:00:00-03:00', correccion: 'corregida', nota: 51, nota_texto: '51', calificada_en: '2026-11-12T10:00:00-03:00' });
    };
    const tercero = await variante(req(serie[2]), fijar);
    const cuarto = await variante(req(serie[3]), fijar);
    const siguientes = cambiosEntre(req(serie[1]), tercero);
    expect(siguientes).toContain(doble);
    await comoTutor(async (c) => {
      const resumenes = [];
      for (const doc of [req(serie[0]), req(serie[1]), tercero, cuarto]) resumenes.push((await ingestar(c, doc)).snapshots?.[0]?.resumen);
      expect(resumenes.map((r) => r?.resultados.cambiados)).toEqual([0, 14, siguientes.length, cambiosEntre(tercero, cuarto).length]);
      expect(await cuenta(c, 'snapshot', `estado = 'aplicado'`)).toBe(4);
      expect(await cuenta(c, 'resultado')).toBe(224);
      expect(await cuenta(c, 'resultado_historial')).toBe(14 + siguientes.length + cambiosEntre(tercero, cuarto).length);
      expect(await cuenta(c, 'estado_alumno')).toBe(64);
      // La baja por suspensión conserva la fecha de la primera vez en los cortes siguientes.
      const suspendida = await filas<{ baja_en: string }>(c, `SELECT baja_en::text FROM public.inscripcion WHERE motivo_baja = 'suspendido_en_moodle'`);
      expect(suspendida.map((f) => new Date(f.baja_en).toISOString())).toEqual(['2026-10-30T13:00:00.000Z']);
      const porAlumno = await filas<{ n: number }>(c, `SELECT count(*)::int AS n FROM public.estado_alumno GROUP BY inscripcion_id`);
      expect(porAlumno.every((f) => f.n === 4)).toBe(true);

      // Un resultado que cambió en dos cortes consecutivos tiene dos filas de historial.
      const [usuario, cmid] = (doble ?? '/').split('/').map(Number);
      const historial = await filas<{ entrega: string; correccion: string; nota: string | null; desde: string; hasta: string }>(
        c,
        `SELECT h.entrega, h.correccion, h.nota::text, h.vigente_desde::text AS desde, h.vigente_hasta::text AS hasta
           FROM public.resultado_historial h
           JOIN public.inscripcion i ON i.id = h.inscripcion_id
           JOIN public.alumno a ON a.id = i.alumno_id
           JOIN public.actividad ac ON ac.id = h.actividad_id
          WHERE a.moodle_user_id = $1 AND ac.cmid = $2 ORDER BY h.vigente_hasta`,
        [usuario, cmid],
      );
      const valor = (doc: Documento): { entrega: string; correccion: string; nota: number | null } => {
        const r = doc.comisiones[0].alumnos.find((a) => a.moodle_user_id === usuario)?.resultados.find((x) => x.cmid === cmid);
        if (r === undefined) throw new Error('resultado inexistente en la serie');
        return { entrega: r.entrega, correccion: r.correccion, nota: r.nota };
      };
      expect(historial).toHaveLength(2);
      expect(historial.map((h) => ({ entrega: h.entrega, correccion: h.correccion, nota: h.nota === null ? null : Number(h.nota) }))).toEqual([
        valor(req(serie[0])),
        valor(req(serie[1])),
      ]);
      expect(new Date(req(historial[0]).hasta).toISOString()).toBe('2026-11-06T13:00:00.000Z');
      expect(new Date(req(historial[1]).desde).toISOString()).toBe('2026-11-06T13:00:00.000Z');
      expect(new Date(req(historial[1]).hasta).toISOString()).toBe('2026-11-13T13:00:00.000Z');
      const vigente = await filas<{ entrega: string; desde: string }>(
        c,
        `SELECT r.entrega, r.vigente_desde::text AS desde
           FROM public.resultado r
           JOIN public.inscripcion i ON i.id = r.inscripcion_id
           JOIN public.alumno a ON a.id = i.alumno_id
           JOIN public.actividad ac ON ac.id = r.actividad_id
          WHERE a.moodle_user_id = $1 AND ac.cmid = $2`,
        [usuario, cmid],
      );
      expect(vigente[0]?.entrega).toBe(valor(tercero).entrega);
      expect(new Date(req(vigente[0]).desde).toISOString()).toBe('2026-11-13T13:00:00.000Z');
    });
  });

  it('un corte sin cambios no actualiza ninguna fila de resultado', async () => {
    const mismoContenido = await variante(req(serie[0]), (d) => { d.fecha_corte = '2026-11-02T10:00:00-03:00'; });
    await comoTutor(async (c) => {
      await ingestar(c, serie[0]);
      const antes = await filas<{ sello: string }>(c, `SELECT max(actualizado_en)::text || count(*) AS sello FROM public.resultado`);
      const r = await ingestar(c, mismoContenido);
      expect(r.snapshots?.[0]?.resumen.resultados).toEqual({ total: 224, nuevos: 0, cambiados: 0, sin_cambios: 224 });
      const despues = await filas<{ sello: string }>(c, `SELECT max(actualizado_en)::text || count(*) AS sello FROM public.resultado`);
      expect(despues).toEqual(antes);
      expect(await cuenta(c, 'resultado_historial')).toBe(0);
      expect(await cuenta(c, 'resultado', `vigente_desde = '2026-10-30T10:00:00-03:00'`)).toBe(224);
      expect(await cuenta(c, 'estado_alumno')).toBe(32);
    });
  });
});

describe('alumnos e inscripciones', () => {
  it('un alumno conocido en otra materia no se duplica y suma una inscripción', async () => {
    const prog1 = leerEjemplo('sinteticos/cortes/2026-11-20/sede-a-prog1-c1.json');
    const prog2 = leerEjemplo('sinteticos/cortes/2026-11-20/sede-a-prog2-c1.json');
    const compartidos = prog2.comisiones[0].alumnos.filter((a) =>
      prog1.comisiones[0].alumnos.some((b) => b.moodle_user_id === a.moodle_user_id),
    ).length;
    expect(compartidos).toBeGreaterThan(0);
    await como(db, ids.usuario('admin@example.edu'), async (c) => {
      await ingestar(c, prog1);
      await ingestar(c, prog2);
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.alumno')).toBe(16 + 15 - compartidos);
      expect(await c.cuenta('public.inscripcion')).toBe(16 + 15);
    });
  });

  it('un apellido corregido en Moodle actualiza al alumno sin duplicarlo', async () => {
    const corregido = await variante(req(serie[1]), (d) => { req(d.comisiones[0].alumnos[0]).apellido = 'Apellido-Corregido-Prueba'; });
    await comoTutor(async (c) => {
      await ingestar(c, serie[0]);
      await ingestar(c, corregido);
      expect(await cuenta(c, 'alumno')).toBe(16);
      expect(await cuenta(c, 'alumno', `apellido = 'Apellido-Corregido-Prueba'`)).toBe(1);
    });
  });

  it('alumno ausente: baja por ausencia con baja_en en el corte, conserva resultados y serie; reaparece como reincorporado', async () => {
    const ausente = req(req(serie[2]).comisiones[0].alumnos[5]).moodle_user_id;
    const sinAlumno = await variante(req(serie[2]), (d) => {
      d.comisiones[0].alumnos = d.comisiones[0].alumnos.filter((a) => a.moodle_user_id !== ausente);
    });
    await comoTutor(async (c) => {
      await ingestar(c, serie[0]);
      await ingestar(c, serie[1]);
      const r3 = await ingestar(c, sinAlumno);
      expect(r3.snapshots?.[0]?.resumen.alumnos).toMatchObject({ total: 15, bajas_nuevas: 1, reincorporados: 0 });
      const baja = await filas<{ estado: string; motivo_baja: string; baja_en: string }>(
        c,
        `SELECT i.estado, i.motivo_baja, i.baja_en::text FROM public.inscripcion i JOIN public.alumno a ON a.id = i.alumno_id WHERE a.moodle_user_id = $1`,
        [ausente],
      );
      expect(baja[0]).toMatchObject({ estado: 'baja', motivo_baja: 'ausente_del_snapshot' });
      expect(new Date(req(baja[0]).baja_en).toISOString()).toBe('2026-11-13T13:00:00.000Z');
      expect(await cuenta(c, 'resultado')).toBe(224);
      expect(await cuenta(c, 'estado_alumno')).toBe(16 + 16 + 15);

      // Sigue ausente un corte después: baja_en conserva la fecha original.
      const sigueAusente = await variante(req(serie[3]), (d) => {
        d.comisiones[0].alumnos = d.comisiones[0].alumnos.filter((a) => a.moodle_user_id !== ausente);
      });
      const r4 = await ingestar(c, sigueAusente);
      expect(r4.snapshots?.[0]?.resumen.alumnos.bajas_nuevas).toBe(0);
      const sigue = await filas<{ baja_en: string }>(
        c,
        `SELECT i.baja_en::text FROM public.inscripcion i JOIN public.alumno a ON a.id = i.alumno_id WHERE a.moodle_user_id = $1`,
        [ausente],
      );
      expect(new Date(req(sigue[0]).baja_en).toISOString()).toBe('2026-11-13T13:00:00.000Z');

      // Vuelve a figurar activo: se reincorpora y se conserva su historia.
      const vuelve = await variante(req(serie[3]), (d) => { d.fecha_corte = '2026-11-27T10:00:00-03:00'; });
      const r5 = await ingestar(c, vuelve);
      expect(r5.snapshots?.[0]?.resumen.alumnos).toMatchObject({ reincorporados: 1, bajas_nuevas: 0 });
      const activa = await filas<{ estado: string; motivo_baja: string | null; baja_en: string | null }>(
        c,
        `SELECT i.estado, i.motivo_baja, i.baja_en::text FROM public.inscripcion i JOIN public.alumno a ON a.id = i.alumno_id WHERE a.moodle_user_id = $1`,
        [ausente],
      );
      expect(activa).toEqual([{ estado: 'activa', motivo_baja: null, baja_en: null }]);
      expect(await cuenta(c, 'inscripcion')).toBe(16);
    });
  });

  it('un alumno suspendido en Moodle queda de baja con su fila de serie y se reactiva al volver a estar activo', async () => {
    const suspendido = req(req(serie[0]).comisiones[0].alumnos.find((a) => a.activo_en_moodle)).moodle_user_id;
    const corte2 = await variante(req(serie[1]), (d) => {
      req(d.comisiones[0].alumnos.find((a) => a.moodle_user_id === suspendido)).activo_en_moodle = false;
    });
    const corte3 = await variante(req(serie[2]), (d) => {
      req(d.comisiones[0].alumnos.find((a) => a.moodle_user_id === suspendido)).activo_en_moodle = true;
    });
    await comoTutor(async (c) => {
      await ingestar(c, serie[0]);
      const r2 = await ingestar(c, corte2);
      expect(r2.snapshots?.[0]?.resumen.alumnos.bajas_nuevas).toBe(1);
      const a = await filas<{ estado: string; motivo_baja: string }>(
        c,
        `SELECT i.estado, i.motivo_baja FROM public.inscripcion i JOIN public.alumno al ON al.id = i.alumno_id WHERE al.moodle_user_id = $1`,
        [suspendido],
      );
      expect(a).toEqual([{ estado: 'baja', motivo_baja: 'suspendido_en_moodle' }]);
      expect(await cuenta(c, 'estado_alumno')).toBe(32);
      expect(await cuenta(c, 'estado_alumno', `activo_en_moodle = false`)).toBe(3);
      const r3 = await ingestar(c, corte3);
      expect(r3.snapshots?.[0]?.resumen.alumnos.reincorporados).toBe(1);
    });
  });

  it('un alumno nuevo en un corte posterior entra con primera_vez_visto en ese corte y ultima_vez_visto se actualiza', async () => {
    const nuevo = await variante(req(serie[1]), (d) => {
      const base = req(d.comisiones[0].alumnos[0]);
      d.comisiones[0].alumnos.push({ ...structuredClone(base), moodle_user_id: 990001, apellido: 'Nuevo-Prueba', nombres: 'Alumno' });
    });
    await comoTutor(async (c) => {
      await ingestar(c, serie[0]);
      await ingestar(c, nuevo);
      const filasN = await filas<{ primera: string; ultima: string }>(
        c,
        `SELECT i.primera_vez_visto::text AS primera, i.ultima_vez_visto::text AS ultima
           FROM public.inscripcion i JOIN public.alumno a ON a.id = i.alumno_id WHERE a.moodle_user_id = 990001`,
      );
      expect(new Date(req(filasN[0]).primera).toISOString()).toBe('2026-11-06T13:00:00.000Z');
      const viejos = await filas<{ primera: string; ultima: string }>(
        c,
        `SELECT i.primera_vez_visto::text AS primera, i.ultima_vez_visto::text AS ultima
           FROM public.inscripcion i JOIN public.alumno a ON a.id = i.alumno_id WHERE a.moodle_user_id = 500000`,
      );
      expect(new Date(req(viejos[0]).primera).toISOString()).toBe('2026-10-30T13:00:00.000Z');
      expect(new Date(req(viejos[0]).ultima).toISOString()).toBe('2026-11-06T13:00:00.000Z');
    });
  });
});

describe('resultados vigentes', () => {
  it('una nota nueva: el resultado vigente la tiene, con vigente_desde del nuevo corte y una fila de historial', async () => {
    const pendiente = req(req(serie[0]).comisiones[0].alumnos.find((a) => a.activo_en_moodle));
    const objetivo = req(pendiente.resultados.find((r) => r.correccion === 'pendiente' && r.nota === null));
    const corte2 = await variante(req(serie[0]), (d) => {
      d.fecha_corte = '2026-11-06T10:00:00-03:00';
      const r = req(req(d.comisiones[0].alumnos.find((a) => a.moodle_user_id === pendiente.moodle_user_id)).resultados.find((x) => x.cmid === objetivo.cmid));
      Object.assign(r, { entrega: 'entregada', entregada_en: '2026-11-05T10:00:00-03:00', correccion: 'corregida', nota: 85, nota_texto: '85', calificada_en: '2026-11-06T09:00:00-03:00' });
    });
    await comoTutor(async (c) => {
      await ingestar(c, serie[0]);
      const r = await ingestar(c, corte2);
      expect(r.snapshots?.[0]?.resumen.resultados).toEqual({ total: 224, nuevos: 0, cambiados: 1, sin_cambios: 223 });
      const f = await filas<{ nota: string; desde: string }>(
        c,
        `SELECT r.nota::text, r.vigente_desde::text AS desde FROM public.resultado r
           JOIN public.inscripcion i ON i.id = r.inscripcion_id JOIN public.alumno a ON a.id = i.alumno_id
           JOIN public.actividad ac ON ac.id = r.actividad_id WHERE a.moodle_user_id = $1 AND ac.cmid = $2`,
        [pendiente.moodle_user_id, objetivo.cmid],
      );
      expect(Number(f[0]?.nota)).toBe(85);
      expect(new Date(req(f[0]).desde).toISOString()).toBe('2026-11-06T13:00:00.000Z');
      expect(await cuenta(c, 'resultado_historial')).toBe(1);
    });
  });

  it('un resultado no informado conserva el valor guardado y suma el aviso MATRIZ_INCOMPLETA', async () => {
    const incompleto = await variante(req(serie[1]), (d) => { req(d.comisiones[0].alumnos[2]).resultados.pop(); });
    await comoTutor(async (c) => {
      await ingestar(c, serie[0]);
      const r = await ingestar(c, incompleto);
      expect(r.ok).toBe(true);
      expect(r.avisos).toEqual([expect.objectContaining({ codigo: 'MATRIZ_INCOMPLETA', cantidad: 1 })]);
      expect(r.snapshots?.[0]?.resumen.avisos).toEqual([expect.objectContaining({ codigo: 'MATRIZ_INCOMPLETA' })]);
      expect(await cuenta(c, 'resultado')).toBe(224);
    });
  });
});

describe('estado_alumno', () => {
  const completo = leerEjemplo('validos/completo.json');
  const corte2 = (): Promise<Documento> =>
    variante(completo, (d) => {
      d.fecha_corte = '2026-11-27T10:00:00-03:00';
    });

  async function dosCortes(c: Cliente, clasificar: boolean): Promise<void> {
    await ingestar(c, completo);
    if (clasificar) {
      await c.cambiarA('dueno');
      await c.exec(`UPDATE public.actividad SET incluida = true, clasificada = true`);
      await c.cambiarA(TUTOR);
    }
    await ingestar(c, await corte2());
  }

  /** Escenario propio: tutor con alcance sobre la comisión 9101 del documento `completo`. */
  async function conEscenario<T>(opciones: OpcionesEscenario, fn: (c: Cliente) => Promise<T>): Promise<T> {
    let usuario = '';
    return como(
      limpia,
      ids.usuario('tutor.prueba@example.edu'),
      async (c) => {
        const envuelto = {
          ...c,
          cambiarA: async (u: string | null): Promise<void> => c.cambiarA(u === TUTOR ? usuario : u),
        };
        return fn(envuelto);
      },
      async (c) => {
        usuario = (await escenario(c, completo, opciones)).usuario;
      },
    );
  }

  it('con ninguna actividad incluida, entregadas y vencidas valen cero y los resultados igual se guardan', async () => {
    await conEscenario({ alcance: 'comision' }, async (c) => {
      await dosCortes(c, false);
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.estado_alumno', 'entregadas <> 0 OR vencidas_sin_entregar <> 0')).toBe(0);
      expect(await c.cuenta('public.resultado')).toBe(15);
    });
  });

  it('alumnos al día, atrasados, que nunca abrieron y sin dato de acceso', async () => {
    await conEscenario({ alcance: 'comision' }, async (c) => {
      await dosCortes(c, true);
      await c.cambiarA('dueno');
      const f = await c.query<{
        id: number;
        activo: boolean;
        am: string;
        uam: string | null;
        ac: string;
        uac: string | null;
        e: number;
        v: number;
        d: number | null;
        clasificacion: string | null;
        motivos: string[] | null;
      }>(
        `SELECT a.moodle_user_id AS id, e.activo_en_moodle AS activo, e.acceso_materia AS am,
                e.ultimo_acceso_materia::text AS uam, e.acceso_campus AS ac, e.ultimo_acceso_campus::text AS uac,
                e.entregadas AS e, e.vencidas_sin_entregar AS v, e.dias_sin_abrir AS d, e.clasificacion, e.motivos
           FROM public.estado_alumno e
           JOIN public.snapshot s ON s.id = e.snapshot_id AND s.fecha_corte = '2026-11-27T10:00:00-03:00'
           JOIN public.inscripcion i ON i.id = e.inscripcion_id JOIN public.alumno a ON a.id = i.alumno_id
          ORDER BY a.moodle_user_id`,
      );
      const por = new Map(f.map((x) => [x.id, x]));
      // Al día: entregó la tarea y el cuestionario (el foro no aplica).
      expect(por.get(900101)).toMatchObject({ activo: true, am: 'registrado', ac: 'registrado', e: 2, v: 0, d: 7 });
      // Atrasado: borrador de una tarea vencida.
      expect(por.get(900102)).toMatchObject({ e: 0, v: 1, d: 7 });
      // Nunca abrió la materia (sí el campus): sin fecha ni días.
      expect(por.get(900103)).toMatchObject({ am: 'nunca', uam: null, ac: 'registrado', e: 0, v: 1, d: null });
      expect(por.get(900103)?.uac).not.toBeNull();
      // Sin dato: no se convierte en `nunca` y no tiene fechas ni días.
      expect(por.get(900104)).toMatchObject({ activo: false, am: 'sin_dato', uam: null, ac: 'sin_dato', uac: null, d: null });
      expect(por.get(900105)).toMatchObject({ e: 2, v: 0 });
      // La clasificación la completa el cálculo de indicadores (change 7).
      expect(f.every((x) => x.clasificacion === null && x.motivos === null)).toBe(true);
    });
  });

  it('ninguna tabla que escribe la función tiene una columna de condición derivada', async () => {
    await comoDueno(limpia, async (c) => {
      const columnas = await c.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name IN ('alumno', 'inscripcion', 'resultado', 'resultado_historial', 'estado_alumno', 'snapshot', 'actividad', 'comision', 'docente_comision')
            AND column_name ~ '(habilitad|regular|promocion|riesgo|desercion)'
            -- Banderas que completa el cálculo de indicadores (change 7), nunca la ingesta (ver arriba).
            AND column_name NOT IN ('es_en_riesgo')`,
      );
      expect(columnas).toEqual([]);
    });
  });
});

describe('todo o nada', () => {
  it('una falla a mitad de la segunda comisión no deja nada de la primera y responde ERROR_INTERNO', async () => {
    const varias = leerEjemplo('validos/varias_comisiones.json');
    await como(
      limpia,
      ids.usuario('admin.prueba@example.edu'),
      async (c) => {
        const r = await ingestar(c, varias);
        expect(r).toMatchObject({ ok: false, codigo: 'ERROR_INTERNO', detalles: { sqlstate: 'XX001' } });
        // La respuesta no revela el mensaje de PostgreSQL.
        expect(JSON.stringify(r)).not.toContain('falla inyectada');
        await c.cambiarA('dueno');
        const cuentas = await contarHechos(c);
        expect(cuentas).toMatchObject({
          alumno: 0,
          inscripcion: 0,
          resultado: 0,
          resultado_historial: 0,
          estado_alumno: 0,
          actividad: 0,
          docente_comision: 0,
        });
        // Solo quedan las filas «rechazado» de las comisiones que ya existían.
        expect(await c.cuenta('public.snapshot', `estado = 'aplicado'`)).toBe(0);
        expect(await c.cuenta('public.snapshot', `estado = 'rechazado'`)).toBe(3);
        const errores = await c.query<{ errores: unknown }>(`SELECT DISTINCT errores FROM public.snapshot`);
        expect(errores).toEqual([{ errores: [{ codigo: 'ERROR_INTERNO', ruta: '', detalles: { sqlstate: 'XX001' } }] }]);
      },
      async (c) => {
        await escenario(c, varias, { rol: 'admin', alcance: 'ninguno', comisiones: true, email: 'admin.prueba@example.edu' });
        await c.exec(`
          CREATE FUNCTION public.zz_falla_inyectada() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN
            IF EXISTS (SELECT 1 FROM public.comision WHERE id = NEW.comision_id AND moodle_group_id = 9102) THEN
              RAISE EXCEPTION 'falla inyectada' USING ERRCODE = 'XX001';
            END IF;
            RETURN NEW;
          END $$;
          CREATE TRIGGER zz_falla BEFORE INSERT ON public.estado_alumno
            FOR EACH ROW EXECUTE FUNCTION public.zz_falla_inyectada();`);
      },
    );
  });

  it('también revierte comisiones nuevas creadas por la carga', async () => {
    const varias = leerEjemplo('validos/varias_comisiones.json');
    await como(
      limpia,
      ids.usuario('admin.prueba@example.edu'),
      async (c) => {
        const r = await ingestar(c, varias);
        expect(r).toMatchObject({ ok: false, codigo: 'ERROR_INTERNO' });
        await c.cambiarA('dueno');
        expect(await c.cuenta('public.comision')).toBe(0);
        expect(await c.cuenta('public.snapshot')).toBe(0);
      },
      async (c) => {
        await escenario(c, varias, { rol: 'admin', alcance: 'ninguno', comisiones: false, email: 'admin.prueba@example.edu' });
        await c.exec(`
          CREATE FUNCTION public.zz_falla_inyectada() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'falla inyectada' USING ERRCODE = 'XX001'; END $$;
          CREATE TRIGGER zz_falla BEFORE INSERT ON public.estado_alumno
            FOR EACH ROW EXECUTE FUNCTION public.zz_falla_inyectada();`);
      },
    );
  });
});
