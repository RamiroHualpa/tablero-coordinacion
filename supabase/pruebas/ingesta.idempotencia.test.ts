/**
 * Ingesta (change 4): idempotencia, orden de las cargas, padrones truncados y serialización por
 * comisión.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { clienteDeCarga, como, crearBase, ids, type Cliente, type Db } from './arnes';
import {
  contarHechos,
  escalarSnapshot,
  escenario,
  ingestar,
  leerEjemplo,
  variante,
  type Documento,
  type OpcionesEscenario,
  req,
} from './ingesta';

let db: Db;
let completo: Documento;
let varias: Documento;

beforeAll(async () => {
  db = await crearBase();
  completo = leerEjemplo('validos/completo.json');
  varias = leerEjemplo('validos/varias_comisiones.json');
}, 60_000);

afterAll(async () => {
  await db.close();
});

async function ejecutar<T>(
  doc: Documento,
  opciones: OpcionesEscenario,
  fn: (c: Cliente, usuario: string) => Promise<T>,
): Promise<T> {
  let usuario = '';
  return como(
    db,
    ids.usuario(opciones.email ?? `${opciones.rol ?? 'tutor'}.prueba@example.edu`),
    (c) => fn(c, usuario),
    async (c) => {
      usuario = (await escenario(c, doc, opciones)).usuario;
    },
  );
}

async function hechos(c: Cliente, usuario: string): Promise<Record<string, number>> {
  await c.cambiarA('dueno');
  const cuentas = await contarHechos(c);
  await c.cambiarA(usuario);
  return cuentas;
}

const conFecha = (doc: Documento, fecha: string): Promise<Documento> =>
  variante(doc, (d) => {
    d.fecha_corte = fecha;
    d.generado.en = fecha;
  });

/** Padrón de `n` alumnos activos (ids 700000+), con la matriz completa y una fecha de corte. */
async function padron(n: number, fecha: string): Promise<Documento> {
  const grande = await escalarSnapshot(completo, n);
  return variante(grande, (d) => {
    d.fecha_corte = fecha;
    d.generado.en = fecha;
    for (const a of d.comisiones[0].alumnos) a.activo_en_moodle = true;
  });
}

describe('una carga repetida es una operación nula', () => {
  it('el reintento devuelve el mismo snapshot_id y no cambia el conteo de ninguna tabla', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c, u) => {
      const primera = await ingestar(c, completo);
      expect(primera).toMatchObject({ ok: true, duplicado: false });
      const antes = await hechos(c, u);
      await c.cambiarA('dueno');
      const sello = await c.valor<string>(
        `SELECT coalesce(max(actualizado_en)::text, '') || count(*) FROM public.resultado`,
      );
      await c.cambiarA(u);
      const segunda = await ingestar(c, completo);
      expect(segunda).toMatchObject({ ok: true, duplicado: true, avisos: [] });
      expect(segunda.snapshots?.[0]?.snapshot_id).toBe(primera.snapshots?.[0]?.snapshot_id);
      expect(segunda.snapshots?.[0]?.duplicado).toBe(true);
      expect(await hechos(c, u)).toEqual(antes);
      await c.cambiarA('dueno');
      const despues = await c.valor<string>(
        `SELECT coalesce(max(actualizado_en)::text, '') || count(*) FROM public.resultado`,
      );
      expect(despues).toBe(sello);
    });
  });

  it('el reintento devuelve el resumen original', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const primera = await ingestar(c, completo);
      const segunda = await ingestar(c, completo);
      expect(segunda.snapshots?.[0]?.resumen).toEqual(primera.snapshots?.[0]?.resumen);
    });
  });

  it('mismo hash, otra comisión: se aplica la que falta y la ya aplicada vuelve duplicada', async () => {
    // Se aplica solo la comisión 9101 declarando el hash del documento completo.
    const soloA = structuredClone(varias);
    soloA.comisiones = [soloA.comisiones[0]];
    await ejecutar(varias, { rol: 'admin', alcance: 'ninguno', comisiones: true }, async (c) => {
      expect(await ingestar(c, soloA)).toMatchObject({ ok: true });
      const r = await ingestar(c, varias);
      expect(r).toMatchObject({ ok: true, duplicado: false });
      expect(r.snapshots?.map((s) => [s.moodle_group_id, s.duplicado])).toEqual([
        [9101, true],
        [9102, false],
        [9103, false],
      ]);
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.snapshot', `estado = 'aplicado'`)).toBe(3);
    });
  });

  it('tras un rechazo, el reenvío del mismo contenido se procesa y no es duplicado', async () => {
    const base = await padron(25, '2026-11-12T10:00:00-03:00');
    const reducido = await padron(6, '2026-11-19T10:00:00-03:00');
    await ejecutar(base, { alcance: 'comision' }, async (c) => {
      await ingestar(c, base);
      const rechazado = await ingestar(c, reducido);
      expect(rechazado).toMatchObject({ ok: false, codigo: 'PADRON_REDUCIDO' });
      const de_nuevo = await ingestar(c, reducido, { permitir_padron_reducido: true });
      expect(de_nuevo).toMatchObject({ ok: true, duplicado: false });
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.snapshot', `estado = 'rechazado'`)).toBe(1);
      expect(await c.cuenta('public.snapshot', `estado = 'aplicado'`)).toBe(2);
    });
  });
});

describe('cargas obsoletas', () => {
  it('orden invertido: el corte del día 12 después del 19 se rechaza y solo deja la fila rechazada', async () => {
    const dia12 = await conFecha(completo, '2026-11-12T10:00:00-03:00');
    const dia19 = await conFecha(completo, '2026-11-19T10:00:00-03:00');
    await ejecutar(completo, { alcance: 'comision' }, async (c, u) => {
      await ingestar(c, dia19);
      const antes = await hechos(c, u);
      const r = await ingestar(c, dia12);
      expect(r).toMatchObject({ ok: false, codigo: 'SNAPSHOT_OBSOLETO' });
      expect((r.detalles as { ultima_fecha_corte: string }).ultima_fecha_corte).toBe('2026-11-19T13:00:00Z');
      const despues = await hechos(c, u);
      expect(despues).toEqual({ ...antes, snapshot: (antes.snapshot ?? 0) + 1 });
      await c.cambiarA('dueno');
      const errores = await c.valor<{ codigo: string; ruta: string }[]>(
        `SELECT errores FROM public.snapshot WHERE estado = 'rechazado'`,
      );
      expect(errores).toEqual([
        { codigo: 'SNAPSHOT_OBSOLETO', ruta: '/comisiones/0', detalles: { ultima_fecha_corte: '2026-11-19T13:00:00Z' } },
      ]);
    });
  });

  it('misma fecha de corte con contenido distinto: SNAPSHOT_OBSOLETO', async () => {
    const otro = await variante(completo, (d) => {
      req(req(d.comisiones[0].alumnos[0]).resultados[0]).nota = 55;
    });
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      await ingestar(c, completo);
      expect(await ingestar(c, otro)).toMatchObject({ ok: false, codigo: 'SNAPSHOT_OBSOLETO' });
    });
  });

  it('reenviar un corte viejo que sí se había aplicado es un duplicado, no un obsoleto', async () => {
    const dia12 = await conFecha(completo, '2026-11-12T10:00:00-03:00');
    const dia19 = await conFecha(completo, '2026-11-19T10:00:00-03:00');
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      await ingestar(c, dia12);
      await ingestar(c, dia19);
      expect(await ingestar(c, dia12)).toMatchObject({ ok: true, duplicado: true });
    });
  });
});

describe('protección contra padrones truncados', () => {
  it('25 inscripciones activas y 6 en el snapshot: PADRON_REDUCIDO y no se da de baja a nadie', async () => {
    const base = await padron(25, '2026-11-12T10:00:00-03:00');
    const reducido = await padron(6, '2026-11-19T10:00:00-03:00');
    await ejecutar(base, { alcance: 'comision' }, async (c, u) => {
      await ingestar(c, base);
      const antes = await hechos(c, u);
      const r = await ingestar(c, reducido);
      expect(r).toMatchObject({
        ok: false,
        codigo: 'PADRON_REDUCIDO',
        detalles: { activos_antes: 25, activos_ahora: 6 },
      });
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.inscripcion', `estado = 'activa'`)).toBe(25);
      expect(await c.cuenta('public.snapshot', `estado = 'rechazado'`)).toBe(1);
      expect((await hechos(c, 'dueno')).resultado).toBe(antes.resultado);
    });
  });

  it('con permitir_padron_reducido la carga se aplica y los ausentes quedan de baja', async () => {
    const base = await padron(25, '2026-11-12T10:00:00-03:00');
    const reducido = await padron(6, '2026-11-19T10:00:00-03:00');
    await ejecutar(base, { alcance: 'comision' }, async (c) => {
      await ingestar(c, base);
      const r = await ingestar(c, reducido, { permitir_padron_reducido: true });
      expect(r).toMatchObject({ ok: true });
      expect(r.snapshots?.[0]?.resumen.alumnos).toMatchObject({ total: 6, bajas_nuevas: 19 });
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.inscripcion', `estado = 'baja' AND motivo_baja = 'ausente_del_snapshot'`)).toBe(19);
    });
  });

  it('una comisión chica (8 inscripciones y 2 en el snapshot) se carga sin la opción', async () => {
    const base = await padron(8, '2026-11-12T10:00:00-03:00');
    const reducido = await padron(2, '2026-11-19T10:00:00-03:00');
    await ejecutar(base, { alcance: 'comision' }, async (c) => {
      await ingestar(c, base);
      expect(await ingestar(c, reducido)).toMatchObject({ ok: true });
    });
  });

  it('exactamente la mitad (10 y 5) no es menos que la mitad', async () => {
    const base = await padron(10, '2026-11-12T10:00:00-03:00');
    const mitad = await padron(5, '2026-11-19T10:00:00-03:00');
    await ejecutar(base, { alcance: 'comision' }, async (c) => {
      await ingestar(c, base);
      expect(await ingestar(c, mitad)).toMatchObject({ ok: true });
    });
  });

  it('una opción distinta de true no habilita el padrón reducido', async () => {
    const base = await padron(12, '2026-11-12T10:00:00-03:00');
    const reducido = await padron(3, '2026-11-19T10:00:00-03:00');
    await ejecutar(base, { alcance: 'comision' }, async (c) => {
      await ingestar(c, base);
      expect(await ingestar(c, reducido, { permitir_padron_reducido: 'true' })).toMatchObject({
        ok: false,
        codigo: 'PADRON_REDUCIDO',
      });
    });
  });
});

describe('serialización por comisión', () => {
  /** Claves de bloqueo asesor tomadas por la transacción actual. */
  async function bloqueos(c: Cliente): Promise<string[]> {
    const filas = await c.query<{ clave: string }>(
      `SELECT (((classid::bigint << 32) | objid::bigint))::text AS clave
         FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid() ORDER BY 1`,
    );
    return filas.map((f) => f.clave);
  }

  async function claveEsperada(c: Cliente, dictadoId: string, grupo: number): Promise<string> {
    return c.valor<string>(`SELECT hashtextextended($1 || ':' || $2, 4)::text`, [dictadoId, String(grupo)]);
  }

  it('la carga toma un bloqueo asesor por comisión del documento', async () => {
    await ejecutar(varias, { rol: 'admin', alcance: 'ninguno', comisiones: true }, async (c) => {
      await ingestar(c, varias);
      await c.cambiarA('dueno');
      const dictado = await c.valor<string>('SELECT id::text FROM public.dictado');
      const esperadas = await Promise.all([9101, 9102, 9103].map((g) => claveEsperada(c, dictado, g)));
      expect((await bloqueos(c)).sort()).toEqual([...esperadas].sort());
    });
  });

  it('comisiones distintas toman claves distintas: no se bloquean entre sí', async () => {
    await ejecutar(varias, { rol: 'admin', alcance: 'ninguno', comisiones: true }, async (c) => {
      await c.cambiarA('dueno');
      const dictado = await c.valor<string>('SELECT id::text FROM public.dictado');
      const claves = new Set(await Promise.all([9101, 9102, 9103].map((g) => claveEsperada(c, dictado, g))));
      expect(claves.size).toBe(3);
    });
  });

  it('doble envío desde dos sesiones: una aplica y la otra responde duplicado sin escribir', async () => {
    // Dos usuarios y dos transacciones consecutivas con commit (PGlite es de una sola conexión: la
    // simultaneidad real se verifica en el chequeo manual; aquí se prueba el efecto de la serialización).
    const base = await crearBase();
    try {
      const cliente = clienteDeCarga(base);
      const { usuario: a } = await escenario(cliente, completo, { rol: 'admin', alcance: 'ninguno', email: 'admin.a@example.edu' });
      const { usuario: b } = await escenario(cliente, completo, { rol: 'admin', alcance: 'ninguno', email: 'admin.b@example.edu' });
      const sesion = async (usuario: string): Promise<Awaited<ReturnType<typeof ingestar>>> => {
        await base.exec('BEGIN');
        try {
          await base.query(`SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)`, [usuario]);
          await base.exec('SET LOCAL ROLE authenticated');
          const r = await ingestar(clienteDeCarga(base), completo);
          await base.exec('RESET ROLE');
          await base.exec('COMMIT');
          return r;
        } catch (e) {
          await base.exec('ROLLBACK');
          throw e;
        }
      };
      const [r1, r2] = [await sesion(a), await sesion(b)];
      expect([r1.duplicado, r2.duplicado]).toEqual([false, true]);
      expect(r1.snapshots?.[0]?.snapshot_id).toBe(r2.snapshots?.[0]?.snapshot_id);
      expect(await cliente.cuenta('public.snapshot', `estado = 'aplicado'`)).toBe(1);
      expect(await cliente.cuenta('public.resultado')).toBe(15);
    } finally {
      await base.close();
    }
  });
});
