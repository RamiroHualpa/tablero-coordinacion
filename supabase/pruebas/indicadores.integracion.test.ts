/**
 * Change 7: prueba de punta a punta con la RPC de ingesta (change 4) y el conjunto sintético `chico`
 * del change 2: los alumnos que `perfiles.json` marca como abandono quedan inactivos en el último
 * corte y los que están al día no; la serie conserva la clasificación de cada semana; la RPC invoca
 * `recalcular_indicadores` y `evaluar_frescura`; y un fallo del cálculo no revierte la carga.
 */

import { readdirSync, readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, crearBase, ids, type Cliente, type Db } from './arnes';
import { crearBaseConCatalogo } from './fixture';
import { CARPETA_EJEMPLOS, escenario, ingestar, leerEjemplo, req, type Documento } from './ingesta';

let db: Db;

beforeAll(async () => {
  db = await crearBaseConCatalogo();
}, 120_000);

afterAll(async () => {
  await db.close();
});

const ADMIN = ids.usuario('admin@example.edu');
const TUTOR_C1 = ids.usuario('tutor.a1c1@example.edu');

interface Perfil {
  campus_alias: string;
  moodle_user_id: number;
  perfil: 'al_dia' | 'en_riesgo' | 'abandono' | 'baja' | 'atrasado';
  materias: string[];
}

function leerPerfiles(): Perfil[] {
  const ruta = new URL('sinteticos/perfiles.json', CARPETA_EJEMPLOS);
  return (JSON.parse(readFileSync(ruta, 'utf8')) as { alumnos: Perfil[] }).alumnos;
}

/** Archivos del único corte del conjunto `chico`. */
function cortesChico(): string[] {
  return readdirSync(new URL('sinteticos/cortes/2026-11-20/', CARPETA_EJEMPLOS))
    .filter((n) => n.endsWith('.json'))
    .sort();
}

interface FilaClasificada {
  campus: string;
  usuario: number;
  materia: string;
  clasificacion: string | null;
  es_inactivo: boolean | null;
  es_activo: boolean | null;
  acceso_materia: string;
}

/** Clasificación guardada en el último snapshot de cada comisión, con quién es cada alumno. */
async function ultimaClasificacion(c: Cliente): Promise<FilaClasificada[]> {
  await c.cambiarA('dueno');
  return c.query<FilaClasificada>(
    `SELECT cp.alias AS campus, a.moodle_user_id AS usuario, m.codigo AS materia, e.clasificacion, e.es_inactivo, e.es_activo, e.acceso_materia
       FROM public.estado_alumno e
       JOIN public.snapshot s ON s.id = e.snapshot_id
       JOIN public.inscripcion i ON i.id = e.inscripcion_id
       JOIN public.alumno a ON a.id = i.alumno_id
       JOIN public.campus cp ON cp.id = a.campus_id
       JOIN public.comision co ON co.id = e.comision_id
       JOIN public.dictado d ON d.id = co.dictado_id
       JOIN public.materia m ON m.id = d.materia_id
      WHERE s.fecha_corte = (SELECT max(s2.fecha_corte) FROM public.snapshot s2 WHERE s2.comision_id = s.comision_id AND s2.estado = 'aplicado')`,
  );
}

describe('conjunto sintético «chico»: perfiles de abandono', () => {
  it('los alumnos que perfiles.json marca como abandono quedan inactivos y los marcados al día no', async () => {
    const perfiles = leerPerfiles();
    await como(db, ADMIN, async (c) => {
      for (const archivo of cortesChico()) {
        const doc = leerEjemplo(`sinteticos/cortes/2026-11-20/${archivo}`);
        const r = await ingestar(c, doc);
        expect(r, archivo).toMatchObject({ ok: true, avisos: [] });
      }
      const filas = await ultimaClasificacion(c);
      const por = new Map(filas.map((f) => [`${f.campus}/${String(f.usuario)}/${f.materia}`, f]));
      let abandono = 0;
      let alDia = 0;
      let sinDato = 0;
      for (const p of perfiles) {
        for (const materia of p.materias) {
          const fila = por.get(`${p.campus_alias}/${String(p.moodle_user_id)}/${materia}`);
          if (fila === undefined) continue;
          if (p.perfil === 'abandono' && fila.acceso_materia === 'sin_dato') {
            // Moodle no informó los accesos: queda aparte, ni activo ni inactivo (nunca un falso desertor).
            sinDato += 1;
            expect(fila.es_inactivo, `sin dato ${String(p.moodle_user_id)}`).toBe(false);
            expect(fila.es_activo).toBe(false);
          } else if (p.perfil === 'abandono') {
            abandono += 1;
            expect(fila.clasificacion, `abandono ${String(p.moodle_user_id)}`).toBe('inactivo');
            expect(fila.es_inactivo).toBe(true);
          }
          if (p.perfil === 'al_dia') {
            alDia += 1;
            expect(fila.es_inactivo, `al día ${String(p.moodle_user_id)}`).toBe(false);
            expect(fila.clasificacion, `al día ${String(p.moodle_user_id)}`).not.toBe('inactivo');
          }
        }
      }
      // El conjunto trae ambos perfiles: la prueba no puede pasar en vacío.
      expect(abandono).toBeGreaterThan(5);
      expect(sinDato).toBeLessThan(abandono);
      expect(alDia).toBeGreaterThan(50);
    });
  }, 120_000);

  it('cada comisión cargada tiene su fila de indicadores y los agregados de su dictado y de la carrera', async () => {
    await como(db, ADMIN, async (c) => {
      for (const archivo of cortesChico()) await ingestar(c, leerEjemplo(`sinteticos/cortes/2026-11-20/${archivo}`));
      await c.cambiarA('dueno');
      const cargadas = await c.cuenta('public.snapshot', `estado = 'aplicado'`);
      expect(cargadas).toBeGreaterThan(10);
      expect(await c.cuenta('public.indicador_comision')).toBe(cargadas);
      expect(await c.cuenta('public.indicador_dictado')).toBeGreaterThan(0);
      expect(await c.cuenta('public.indicador_carrera')).toBe(1);
      const [k] = await c.query<{ matriculados: number; sumas: number; con_datos: number }>(
        `SELECT k.matriculados, (SELECT sum(matriculados)::int FROM public.indicador_comision) AS sumas, k.comisiones_con_datos AS con_datos
           FROM public.indicador_carrera k`,
      );
      expect(k?.matriculados).toBe(k?.sumas);
      expect(k?.con_datos).toBe(cargadas);
      // Nadie queda con una clasificación inconsistente con las banderas.
      expect(await c.cuenta('public.estado_alumno', `clasificacion = 'inactivo' AND NOT es_inactivo`)).toBe(0);
      expect(await c.cuenta('public.estado_alumno', `clasificacion = 'activo' AND es_inactivo`)).toBe(0);
    });
  }, 120_000);
});

describe('serie sintética de cuatro cortes', () => {
  it('conserva la clasificación de cada semana para cada inscripción', async () => {
    const fechas = ['2026-10-30', '2026-11-06', '2026-11-13', '2026-11-20'];
    const serie: Documento[] = fechas.map((f) => leerEjemplo(`sinteticos/serie/${f}/sede-a-prog1-c1.json`));
    await como(db, TUTOR_C1, async (c) => {
      for (const doc of serie) expect(await ingestar(c, doc)).toMatchObject({ ok: true, avisos: [] });
      await c.cambiarA('dueno');
      const filas = await c.query<{ fecha: string; filas: number; sin_calcular: number; bajas: number }>(
        `SELECT s.fecha_corte::text AS fecha, count(*)::int AS filas,
                count(*) FILTER (WHERE e.es_activo IS NULL OR e.es_en_riesgo IS NULL OR e.es_inactivo IS NULL)::int AS sin_calcular,
                count(*) FILTER (WHERE e.clasificacion = 'baja')::int AS bajas
           FROM public.estado_alumno e JOIN public.snapshot s ON s.id = e.snapshot_id
          GROUP BY s.fecha_corte ORDER BY s.fecha_corte`,
      );
      expect(filas).toHaveLength(4);
      for (const f of filas) {
        expect(f.filas).toBe(16);
        expect(f.sin_calcular).toBe(0);
        expect(f.bajas).toBeGreaterThanOrEqual(1);
      }
      // Una fila de indicador_comision por fecha de corte (cuatro semanas distintas).
      expect(await c.cuenta('public.indicador_comision')).toBe(4);
      // La clasificación de una semana no se pisa con la de la siguiente: hay inscripciones que cambian.
      const cambios = await c.valor<number>(
        `SELECT count(*)::int FROM (
           SELECT inscripcion_id FROM public.estado_alumno WHERE clasificacion IS NOT NULL
            GROUP BY inscripcion_id HAVING count(DISTINCT clasificacion) > 1) t`,
      );
      expect(cambios).toBeGreaterThan(0);
    });
  }, 120_000);
});

describe('enganche de la RPC con el cálculo', () => {
  // Base sin catálogo sintético: `completo.json` registra el suyo con `escenario`.
  const EMAIL = 'admin.escenario@example.edu';
  let limpia: Db;
  beforeAll(async () => {
    limpia = await crearBase();
  }, 60_000);
  afterAll(async () => {
    await limpia.close();
  });
  const doc = (): Documento => leerEjemplo('validos/completo.json');

  /** Ejecuta como un administrador con el catálogo del documento registrado; `preparar` corre antes, como dueño. */
  function conEscenario<T>(fn: (c: Cliente) => Promise<T>, preparar?: (c: Cliente, dictadoId: string) => Promise<void>): Promise<T> {
    return como(limpia, ids.usuario(EMAIL), fn, async (c) => {
      const { catalogo } = await escenario(c, doc(), { rol: 'admin', alcance: 'ninguno', email: EMAIL });
      if (preparar !== undefined) await preparar(c, catalogo.dictadoId);
    });
  }

  it('invoca recalcular_indicadores y evaluar_frescura: deja la fila de la comisión y refresca las demás', async () => {
    await conEscenario(
      async (c) => {
        const r = await ingestar(c, doc());
        expect(r).toMatchObject({ ok: true, avisos: [] });
        await c.cambiarA('dueno');
        const comision = req(r.snapshots?.[0]?.comision_id);
        expect(await c.cuenta('public.indicador_comision', `comision_id = '${comision}'`)).toBe(1);
        // evaluar_frescura rehízo la fila de otra comisión que tenía un valor imposible.
        expect(await c.cuenta('public.indicador_comision', 'frescura_horas = 99999999')).toBe(0);
        expect(await c.valor<number>("SELECT frescura_horas::float8 FROM public.indicador_comision WHERE fecha = DATE '2026-11-01'")).toBeGreaterThan(0);
      },
      async (c, dictadoId) => {
        // Otra comisión ya cargada, con una frescura vieja que solo evaluar_frescura puede corregir.
        const com = '88888888-8888-4888-8888-888888888888';
        await c.query(`INSERT INTO public.comision (id, dictado_id, moodle_group_id, nombre) VALUES ($1, $2, 987654, 'Otra comisión')`, [com, dictadoId]);
        await c.query(
          `INSERT INTO public.snapshot (id, dictado_id, comision_id, fecha_corte, modo, version_contrato, herramienta, hash, estado)
           VALUES ('99999999-9999-4999-8999-999999999999', $1, $2, '2026-11-01T10:00:00-03:00', 'tutor', '1.0.0', 'pruebas', repeat('c', 64), 'aplicado')`,
          [dictadoId, com],
        );
        await c.query(
          `INSERT INTO public.indicador_comision (comision_id, fecha, snapshot_id, fecha_corte, frescura_horas) VALUES ($1, '2026-11-01', '99999999-9999-4999-8999-999999999999', '2026-11-01T10:00:00-03:00', 99999999)`,
          [com],
        );
      },
    );
  });

  it('un fallo del cálculo no revierte la carga: la RPC avisa con el SQLSTATE y los hechos quedan', async () => {
    await conEscenario(
      async (c) => {
        const r = await ingestar(c, doc());
        expect(r.ok).toBe(true);
        expect(r.avisos).toEqual([expect.objectContaining({ codigo: 'INDICADORES_NO_ACTUALIZADOS', funcion: 'recalcular_indicadores', sqlstate: 'XX777' })]);
        expect(JSON.stringify(r)).not.toContain('cálculo roto a propósito');
        await c.cambiarA('dueno');
        expect(await c.cuenta('public.snapshot', `estado = 'aplicado' AND dictado_id = (SELECT dictado_id FROM public.comision WHERE id = comision_id) AND herramienta <> 'pruebas'`)).toBe(1);
        expect(await c.cuenta('public.estado_alumno')).toBe(5);
        expect(await c.cuenta('public.resultado')).toBe(15);
        // Lo que el cálculo había empezado a escribir antes de fallar se revierte.
        expect(await c.cuenta('public.indicador_comision')).toBe(0);
        const resumen = await c.valor<{ avisos: { sqlstate: string }[] }>(`SELECT resumen FROM public.snapshot WHERE herramienta <> 'pruebas'`);
        expect(resumen.avisos).toEqual([expect.objectContaining({ sqlstate: 'XX777' })]);
      },
      async (c) => {
        await c.exec(`
          CREATE FUNCTION public.zz_romper_calculo() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'cálculo roto a propósito' USING ERRCODE = 'XX777'; END $$;
          CREATE TRIGGER zz_romper BEFORE INSERT ON public.indicador_comision FOR EACH ROW EXECUTE FUNCTION public.zz_romper_calculo();`);
      },
    );
  });

  it('una carga repetida no vuelve a calcular', async () => {
    await conEscenario(async (c) => {
      const d = doc();
      expect(await ingestar(c, d)).toMatchObject({ ok: true, duplicado: false });
      await c.cambiarA('dueno');
      await c.exec('UPDATE public.indicador_comision SET matriculados = 77');
      await c.cambiarA(ids.usuario(EMAIL));
      expect(await ingestar(c, d)).toMatchObject({ ok: true, duplicado: true });
      await c.cambiarA('dueno');
      expect(await c.valor<number>('SELECT matriculados FROM public.indicador_comision')).toBe(77);
    });
  });
});
