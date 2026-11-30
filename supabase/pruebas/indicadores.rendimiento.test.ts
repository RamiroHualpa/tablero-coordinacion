/**
 * Change 7: rendimiento del cálculo. Recalcular una comisión de 40 alumnos y 40 actividades debe
 * tardar menos de 1 segundo en PGlite (el cálculo es por conjuntos, sin bucles por alumno). Los
 * tiempos medidos se informan en la salida. Corre en el proyecto de rendimiento (serie, sin otras
 * bases compitiendo por la CPU).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { comoDueno, crearBase, type Cliente, type Db } from './arnes';
import {
  alertasDe,
  construirComision,
  indicadorDe,
  recalcular,
  type ActividadSpec,
  type AlumnoSpec,
  type Entrega,
  type ResultadoSpec,
} from './indicadores';

let db: Db;

beforeAll(async () => {
  db = await crearBase();
}, 60_000);

afterAll(async () => {
  await db.close();
});

function informar(etiqueta: string, ms: number): void {
  process.stdout.write(`[rendimiento] ${etiqueta}: ${ms.toFixed(0)} ms\n`);
}

async function medir(fn: () => Promise<void>): Promise<number> {
  const inicio = performance.now();
  await fn();
  return performance.now() - inicio;
}

/** 40 actividades: 30 vencidas (escalonadas en los últimos 60 días), 6 próximas y 4 sin fecha. */
function actividades(n: number): ActividadSpec[] {
  return Array.from({ length: n }, (_, i): ActividadSpec => {
    if (i % 10 === 9) return { vence: null };
    if (i % 7 === 6) return { vence: 1 + (i % 3) };
    return { vence: -60 + Math.floor((i * 60) / n) };
  });
}

/** 40 alumnos de todos los tipos: al día, atrasados, con borradores, inactivos, sin dato y bajas. */
function alumnos(n: number, m: number): AlumnoSpec[] {
  return Array.from({ length: n }, (_, k): AlumnoSpec => {
    const resultados: Record<number, Entrega | ResultadoSpec> = {};
    for (let i = 0; i < m; i += 1) {
      const sorteo = (k * 31 + i * 17) % 10;
      if (k % 5 === 0 && sorteo < 8) continue;
      if (sorteo < 6) resultados[i] = { entrega: 'entregada', hace: 3 + ((k + i) % 50), correccion: sorteo === 0 ? 'pendiente' : 'corregida' };
      else if (sorteo === 6) resultados[i] = 'borrador';
    }
    return {
      resultados,
      abrio: k % 7 === 0 ? 30 : k % 3,
      campusHace: k % 4,
      materia: k % 13 === 12 ? 'sin_dato' : k % 17 === 16 ? 'nunca' : 'registrado',
      baja: k % 19 === 18,
    };
  });
}

describe('rendimiento del cálculo de indicadores', () => {
  it('recalcular una comisión de 40 alumnos y 40 actividades tarda menos de 1 segundo', async () => {
    await comoDueno(db, async (c: Cliente) => {
      const com = await construirComision(c, { primerCorteHace: 50, alumnos: alumnos(40, 40), dictado: { actividades: actividades(40) } });
      expect(await c.cuenta('public.resultado')).toBe(1600);

      const primera = await medir(() => recalcular(c, com.comisionId));
      informar('40 alumnos x 40 actividades, primer recálculo', primera);
      expect(primera).toBeLessThan(1000);
      const filas = await indicadorDe(c, com.comisionId);
      expect(filas.matriculados + filas.bajas).toBe(40);
      expect((await alertasDe(c, '')).length).toBeGreaterThan(0);

      const tiempos: number[] = [];
      for (let k = 0; k < 3; k += 1) tiempos.push(await medir(() => recalcular(c, com.comisionId)));
      informar('40 x 40, recálculos siguientes (mejor de 3)', Math.min(...tiempos));
      for (const t of tiempos) expect(t).toBeLessThan(1000);
    });
  });

  it('el recálculo completo de un dictado de 20 comisiones de 25 alumnos por 30 actividades tarda menos de 10 s', async () => {
    await comoDueno(db, async (c: Cliente) => {
      const primera = await construirComision(c, { clave: 'k0', alumnos: alumnos(25, 30), dictado: { actividades: actividades(30) } });
      for (let k = 1; k < 20; k += 1) {
        await construirComision(c, { clave: `k${String(k)}`, contexto: primera.dictado, alumnos: alumnos(25, 30) });
      }
      const ms = await medir(async () => {
        await c.query('SELECT public.recalcular_indicadores_dictado($1)', [primera.dictado.dictadoId]);
      });
      informar('recalcular_indicadores_dictado, 20 comisiones de 25 x 30', ms);
      expect(ms).toBeLessThan(10_000);
      expect(await c.cuenta('public.indicador_comision')).toBe(20);
    });
  }, 120_000);

  it('evaluar_frescura con 20 comisiones cargadas tarda menos de 1 segundo', async () => {
    await comoDueno(db, async (c: Cliente) => {
      const primera = await construirComision(c, { clave: 'f0', alumnos: alumnos(5, 4), dictado: { actividades: actividades(4) } });
      for (let k = 1; k < 20; k += 1) await construirComision(c, { clave: `f${String(k)}`, contexto: primera.dictado, alumnos: alumnos(5, 4) });
      await c.query('SELECT public.recalcular_indicadores_dictado($1)', [primera.dictado.dictadoId]);
      const ms = await medir(async () => {
        await c.query(`SELECT public.evaluar_frescura(now() + interval '30 days')`);
      });
      informar('evaluar_frescura, 20 comisiones', ms);
      expect(ms).toBeLessThan(1000);
    });
  }, 120_000);
});
