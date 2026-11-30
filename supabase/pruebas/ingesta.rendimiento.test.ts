/**
 * Ingesta (change 4): rendimiento. Objetivos del servidor: 25 alumnos por 30 actividades en menos de
 * 300 ms y 500 por 100 en menos de 5 s; en PGlite (PostgreSQL en WebAssembly, mucho más lento) se
 * usa holgura: 2 s y 10 s. Los tiempos medidos se informan en la salida de la prueba.
 *
 * Un snapshot de 500 alumnos por 100 actividades con la matriz completa pesa más de 5 MiB y la RPC
 * pública lo rechazaría por tamaño (el contrato lo declara inválido por lo mismo), así que ese caso
 * ejecuta la función de procesamiento interna con privilegios de dueño; la RPC pública se mide con
 * el documento más grande que entra en 5 MiB.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, comoDueno, crearBase, ids, type Cliente, type Db } from './arnes';
import { escalarSnapshot, escenario, ingestar, leerEjemplo, variante, type Documento, type RespuestaIngesta } from './ingesta';

let db: Db;
let completo: Documento;
const ADMIN = 'admin.prueba@example.edu';

beforeAll(async () => {
  db = await crearBase();
  completo = leerEjemplo('validos/completo.json');
}, 60_000);

afterAll(async () => {
  await db.close();
});

function informar(etiqueta: string, ms: number): void {
  process.stdout.write(`[rendimiento] ${etiqueta}: ${ms.toFixed(0)} ms\n`);
}

async function medir<T>(fn: () => Promise<T>): Promise<{ valor: T; ms: number }> {
  const inicio = performance.now();
  const valor = await fn();
  return { valor, ms: performance.now() - inicio };
}

function comoAdmin<T>(doc: Documento, fn: (c: Cliente) => Promise<T>): Promise<T> {
  return como(db, ids.usuario(ADMIN), fn, async (c) => {
    await escenario(c, doc, { rol: 'admin', alcance: 'ninguno', email: ADMIN });
  });
}

/** Segundo corte: cambia un 10 % de los resultados y avanza la fecha. */
function siguienteCorte(doc: Documento): Promise<Documento> {
  return variante(doc, (d) => {
    d.fecha_corte = '2026-11-27T10:00:00-03:00';
    d.generado.en = '2026-11-27T10:00:05-03:00';
    d.comisiones[0].alumnos.forEach((a, i) => {
      if (i % 10 !== 0) return;
      for (const r of a.resultados) {
        Object.assign(r, { entrega: 'entregada', entregada_en: '2026-11-25T10:00:00-03:00', correccion: 'corregida', nota: 70, nota_texto: '70', calificada_en: '2026-11-26T10:00:00-03:00' });
      }
    });
  });
}

describe('rendimiento de la ingesta', () => {
  it('comisión típica (25 alumnos por 30 actividades): menos de 2 s en PGlite', async () => {
    const doc = await escalarSnapshot(completo, 25, { actividades: 30 });
    const corte2 = await siguienteCorte(doc);
    await comoAdmin(doc, async (c) => {
      const primera = await medir(() => ingestar(c, doc));
      informar('25x30, primera carga', primera.ms);
      expect(primera.valor).toMatchObject({ ok: true });
      expect(primera.valor.snapshots?.[0]?.resumen.resultados.total).toBe(750);
      expect(primera.ms).toBeLessThan(2000);
      const segunda = await medir(() => ingestar(c, corte2));
      informar('25x30, segundo corte con cambios', segunda.ms);
      expect(segunda.valor.snapshots?.[0]?.resumen.resultados.cambiados).toBeGreaterThan(0);
      expect(segunda.ms).toBeLessThan(2000);
      const repetida = await medir(() => ingestar(c, corte2));
      informar('25x30, carga repetida', repetida.ms);
      expect(repetida.valor.duplicado).toBe(true);
    });
  });

  it('el documento más grande que entra en 5 MiB por la RPC pública: menos de 10 s', async () => {
    // Con ~190 bytes por resultado, 250 alumnos por 100 actividades (25 000 resultados) entran.
    const doc = await escalarSnapshot(completo, 250, { actividades: 100 });
    const bytes = Buffer.byteLength(JSON.stringify(doc));
    expect(bytes).toBeLessThan(5 * 1024 * 1024);
    await comoAdmin(doc, async (c) => {
      const { valor, ms } = await medir(() => ingestar(c, doc));
      informar(`250x100 (${(bytes / 1048576).toFixed(1)} MiB), primera carga por la RPC`, ms);
      expect(valor).toMatchObject({ ok: true });
      expect(valor.snapshots?.[0]?.resumen.resultados.total).toBe(25_000);
      expect(ms).toBeLessThan(10_000);
    });
  }, 60_000);

  it('comisión grande (500 alumnos por 100 actividades): menos de 10 s en PGlite', async () => {
    const doc = await escalarSnapshot(completo, 500, { actividades: 100 });
    const corte2 = await siguienteCorte(doc);
    expect(Buffer.byteLength(JSON.stringify(doc))).toBeGreaterThan(5 * 1024 * 1024);
    const interna = async (c: Cliente, documento: Documento): Promise<RespuestaIngesta> =>
      c.valor<RespuestaIngesta>(`SELECT public._ingesta_procesar($1::jsonb, '{}'::jsonb)`, [JSON.stringify(documento)]);
    await comoDueno(db, async (c) => {
      await escenario(c, doc, { rol: 'admin', alcance: 'ninguno', email: ADMIN });
      await c.exec(`SELECT set_config('request.jwt.claim.sub', '${ids.usuario(ADMIN)}', true)`);
      const primera = await medir(() => interna(c, doc));
      informar('500x100, primera carga (50 000 resultados)', primera.ms);
      expect(primera.valor).toMatchObject({ ok: true });
      expect(primera.valor.snapshots?.[0]?.resumen.resultados.total).toBe(50_000);
      expect(primera.ms).toBeLessThan(10_000);
      const segunda = await medir(() => interna(c, corte2));
      informar('500x100, segundo corte con 10 % de cambios', segunda.ms);
      expect(segunda.valor).toMatchObject({ ok: true });
      expect(segunda.valor.snapshots?.[0]?.resumen.resultados.cambiados).toBe(5000);
      expect(segunda.ms).toBeLessThan(10_000);
      expect(await c.cuenta('public.resultado')).toBe(50_000);
      expect(await c.cuenta('public.resultado_historial')).toBe(5000);
    });
  }, 120_000);
});
