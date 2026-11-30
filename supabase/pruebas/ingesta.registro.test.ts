/**
 * Ingesta (change 4): registro de cargas (`snapshot`) y enganche con el cálculo de indicadores
 * (change 7) mediante funciones falsas que instala la propia prueba.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, comoDueno, crearBase, ids, type Cliente, type Db } from './arnes';
import {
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
  preparar?: (c: Cliente) => Promise<void>,
): Promise<T> {
  let usuario = '';
  return como(
    db,
    ids.usuario(opciones.email ?? `${opciones.rol ?? 'tutor'}.prueba@example.edu`),
    (c) => fn(c, usuario),
    async (c) => {
      usuario = (await escenario(c, doc, opciones)).usuario;
      if (preparar !== undefined) await preparar(c);
    },
  );
}

const conFecha = (doc: Documento, fecha: string): Promise<Documento> =>
  variante(doc, (d) => {
    d.fecha_corte = fecha;
    d.generado.en = fecha;
  });

describe('fila de snapshot por comisión aplicada', () => {
  it('guarda quién subió, cuándo, el hash, la fecha de corte y el resumen completo', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c, u) => {
      const r = await ingestar(c, completo);
      const elemento = r.snapshots?.[0];
      const fila = await c.query(
        `SELECT id::text, comision_id::text, dictado_id::text, fecha_corte::text, modo, subido_por::text, version_contrato,
                herramienta, hash, estado, resumen, errores, subido_en IS NOT NULL AS con_fecha
           FROM public.snapshot`,
      );
      expect(fila).toHaveLength(1);
      expect(fila[0]).toMatchObject({
        id: elemento?.snapshot_id,
        comision_id: elemento?.comision_id,
        modo: completo.generado.modo,
        subido_por: u,
        version_contrato: completo.version,
        herramienta: completo.generado.herramienta,
        hash: completo.generado.hash,
        estado: 'aplicado',
        errores: null,
        con_fecha: true,
      });
      expect(new Date(String(fila[0]?.fecha_corte)).toISOString()).toBe(new Date(completo.fecha_corte).toISOString());
      expect(fila[0]?.resumen).toEqual(elemento?.resumen);
    });
  });

  it('el resumen tiene exactamente los campos del contrato de la RPC', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, completo);
      const resumen = r.snapshots?.[0]?.resumen;
      expect(Object.keys(resumen ?? {}).sort()).toEqual(
        ['actividades', 'alumnos', 'avisos', 'comision_nueva', 'docentes', 'duracion_ms', 'resultados'],
      );
      expect(Object.keys(resumen?.alumnos ?? {}).sort()).toEqual(['bajas_nuevas', 'nuevos', 'reincorporados', 'total']);
      expect(Object.keys(resumen?.resultados ?? {}).sort()).toEqual(['cambiados', 'nuevos', 'sin_cambios', 'total']);
      expect(Object.keys(resumen?.actividades ?? {}).sort()).toEqual(['actualizadas', 'nuevas', 'sin_clasificar', 'total']);
      expect(typeof resumen?.duracion_ms).toBe('number');
    });
  });

  it('la respuesta correcta tiene la forma publicada', async () => {
    await ejecutar(varias, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, varias);
      expect(Object.keys(r).sort()).toEqual(['avisos', 'duplicado', 'ok', 'snapshots', 'version_rpc']);
      expect(r.ok).toBe(true);
      expect(r.version_rpc).toBe(1);
      expect(r.duplicado).toBe(false);
      expect(r.snapshots).toHaveLength(3);
      for (const s of r.snapshots ?? []) {
        expect(Object.keys(s).sort()).toEqual(['comision_id', 'duplicado', 'moodle_group_id', 'resumen', 'snapshot_id']);
      }
      expect(r.snapshots?.map((s) => s.moodle_group_id)).toEqual([9101, 9102, 9103]);
    });
  });
});

describe('registro de rechazos', () => {
  it('un rechazo posterior al alcance deja una fila «rechazado» por comisión, con códigos, rutas y cantidades', async () => {
    const dia12 = await conFecha(varias, '2026-11-12T10:00:00-03:00');
    await ejecutar(varias, { alcance: 'comision' }, async (c) => {
      await ingestar(c, varias);
      const r = await ingestar(c, dia12);
      expect(r).toMatchObject({ ok: false, codigo: 'SNAPSHOT_OBSOLETO' });
      const rechazados = await c.query<{ errores: { codigo: string; ruta: string }[]; hash: string }>(
        `SELECT errores, hash FROM public.snapshot WHERE estado = 'rechazado' ORDER BY comision_id`,
      );
      expect(rechazados).toHaveLength(3);
      for (const f of rechazados) {
        expect(f.hash).toBe(dia12.generado.hash);
        expect(f.errores.map((e) => e.codigo)).toEqual(['SNAPSHOT_OBSOLETO', 'SNAPSHOT_OBSOLETO', 'SNAPSHOT_OBSOLETO']);
        expect(f.errores.map((e) => e.ruta)).toEqual(['/comisiones/0', '/comisiones/1', '/comisiones/2']);
      }
    });
  });

  it('los errores guardados no tienen apellidos, nombres ni identificadores de usuario de Moodle', async () => {
    const grande = await escalarSnapshot(completo, 25);
    const base = await variante(grande, (d) => {
      for (const a of d.comisiones[0].alumnos) {
        a.activo_en_moodle = true;
        a.apellido = 'ApellidoReservado';
      }
    });
    const reducido = await variante(grande, (d) => {
      d.fecha_corte = '2026-11-27T10:00:00-03:00';
      d.comisiones[0].alumnos = d.comisiones[0].alumnos.slice(0, 3);
      for (const a of d.comisiones[0].alumnos) a.apellido = 'ApellidoReservado';
    });
    await ejecutar(base, { alcance: 'comision' }, async (c) => {
      await ingestar(c, base);
      const r = await ingestar(c, reducido);
      expect(r).toMatchObject({ ok: false, codigo: 'PADRON_REDUCIDO' });
      const texto = JSON.stringify([r, await c.query('SELECT errores, resumen FROM public.snapshot')]);
      expect(texto).not.toContain('ApellidoReservado');
      expect(texto).not.toMatch(/70000\d/);
    });
  });

  it.each([
    ['DICTADO_NO_REGISTRADO', (d: Documento) => { d.dictado.moodle_course_id = 4242; }],
    ['CAMPUS_NO_REGISTRADO', (d: Documento) => { d.campus.alias = 'otro-campus'; }],
  ])('%s no deja ninguna fila de snapshot: no hay comisión a la que asociarla', async (_codigo, cambiar) => {
    const doc = await variante(completo, cambiar);
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, doc);
      expect(r.ok).toBe(false);
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.snapshot')).toBe(0);
    });
  });

  it('SIN_ALCANCE no deja ninguna fila, para no revelar comisiones ajenas', async () => {
    await ejecutar(varias, { alcance: 'comision', grupos: [9101] }, async (c) => {
      expect(await ingestar(c, varias)).toMatchObject({ ok: false, codigo: 'SIN_ALCANCE' });
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.snapshot')).toBe(0);
    });
  });
});

describe('visibilidad del registro', () => {
  it('un tutor ve las cargas aplicadas y rechazadas de su comisión y ninguna de otra', async () => {
    const soloB = structuredClone(varias);
    soloB.comisiones = [req(soloB.comisiones[1])] as Documento['comisiones'];
    const soloBViejo = await conFecha(soloB, '2026-11-01T10:00:00-03:00');
    await como(
      db,
      ids.usuario('tutor.a@example.edu'),
      async (c) => {
        const idA = ids.usuario('tutor.a@example.edu');
        const idB = ids.usuario('tutor.b@example.edu');
        const dueno = async (sql: string): Promise<number> => {
          await c.cambiarA('dueno');
          const n = await c.valor<number>(sql);
          return n;
        };
        // Cargas: A sube la comisión 9101 (aplicada) y B la 9102 (aplicada y luego una rechazada).
        await c.cambiarA(idA);
        const soloA = await variante(varias, (d) => { d.comisiones = [req(d.comisiones[0])] as Documento['comisiones']; });
        expect(await ingestar(c, soloA)).toMatchObject({ ok: true });
        await c.cambiarA(idB);
        expect(await ingestar(c, soloB)).toMatchObject({ ok: true });
        // B vuelve a subir un corte anterior de su misma comisión: queda una fila «rechazado» de B.
        expect(await ingestar(c, soloBViejo)).toMatchObject({ ok: false, codigo: 'SNAPSHOT_OBSOLETO' });
        expect(await dueno(`SELECT count(*)::int FROM public.snapshot`)).toBe(3);
        await c.cambiarA(idA);
        expect(await c.cuenta('public.snapshot')).toBe(1);
        expect(await c.cuenta('public.snapshot', `estado = 'rechazado'`)).toBe(0);
        await c.cambiarA(idB);
        expect(await c.cuenta('public.snapshot')).toBe(2);
        expect(await c.cuenta('public.snapshot', `estado = 'rechazado'`)).toBe(1);
      },
      async (c) => {
        await escenario(c, varias, { alcance: 'comision', grupos: [9101], email: 'tutor.a@example.edu' });
        await escenario(c, varias, { alcance: 'comision', grupos: [9102], email: 'tutor.b@example.edu' });
      },
    );
  });

  it('coordinación de la carrera ve todas las cargas; un usuario sin alcance no ve ninguna', async () => {
    await ejecutar(
      varias,
      { rol: 'coordinacion_carrera', alcance: 'carrera', comisiones: true, email: 'coord.prueba@example.edu' },
      async (c, u) => {
        await ingestar(c, varias);
        expect(await c.cuenta('public.snapshot')).toBe(3);
        await c.cambiarA('dueno');
        const ajeno = ids.usuario('lectura.sin@example.edu');
        await c.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [ajeno, 'lectura.sin@example.edu']);
        await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Lectura Ficticia', 'lectura')`, [ajeno]);
        await c.cambiarA(ajeno);
        expect(await c.cuenta('public.snapshot')).toBe(0);
        await c.cambiarA(u);
      },
    );
  });
});

describe('último snapshot aplicado por comisión', () => {
  it('la consulta usa el índice por comisión y fecha de corte', async () => {
    await comoDueno(db, async (c) => {
      await escenario(c, completo, { rol: 'admin', alcance: 'ninguno', email: 'admin.prueba@example.edu' });
      const dictado = await c.valor<string>('SELECT id::text FROM public.dictado');
      await c.query(
        `INSERT INTO public.comision (dictado_id, moodle_group_id, nombre)
         SELECT $1, 600000 + g, 'Volumen ' || g FROM generate_series(1, 100) g`,
        [dictado],
      );
      await c.exec(
        `INSERT INTO public.snapshot (dictado_id, comision_id, fecha_corte, modo, version_contrato, herramienta, hash, estado)
         SELECT c.dictado_id, c.id, '2026-09-01T00:00:00Z'::timestamptz + (n || ' days')::interval, 'tutor', '1.0.0', 'volumen',
                md5(c.id::text || n) || md5(n::text || c.id::text), 'aplicado'
           FROM public.comision c CROSS JOIN generate_series(1, 30) n`,
      );
      await c.exec('ANALYZE public.snapshot');
      const comision = await c.valor<string>(`SELECT id::text FROM public.comision WHERE moodle_group_id = 600050`);
      const plan = (
        await c.query<Record<string, string>>(
          `EXPLAIN SELECT fecha_corte, subido_en FROM public.snapshot
            WHERE comision_id = $1 AND estado = 'aplicado' ORDER BY fecha_corte DESC LIMIT 1`,
          [comision],
        )
      )
        .map((f) => Object.values(f)[0])
        .join('\n');
      expect(plan).toContain('snapshot_comision_corte_idx');
      expect(plan).not.toMatch(/Seq Scan on snapshot/);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Enganche con el cálculo de indicadores (change 7). Funciones falsas con las firmas del change 7.

/** Quita las funciones reales del cálculo para probar el enganche con falsas o sin ellas. */
async function quitarFuncionesDelCalculo(c: Cliente): Promise<void> {
  await c.exec(`
    DROP FUNCTION IF EXISTS public.recalcular_indicadores(uuid, timestamptz);
    DROP FUNCTION IF EXISTS public.evaluar_frescura(timestamptz);`);
}

const TABLA_REGISTRO = `
  CREATE TABLE public.zz_registro (id serial PRIMARY KEY, funcion text NOT NULL, comision uuid, estado_alumno integer);
`;

function instalarFalsas(opciones: { falla?: 'recalcular' | 'frescura' | 'recalcular_tras_escribir' | null; sinFrescura?: boolean } = {}): (c: Cliente) => Promise<void> {
  return async (c) => {
    await c.exec(TABLA_REGISTRO);
    // Las funciones reales del change 7 existen en la base: se reemplazan (dentro de la transacción de la
    // prueba, que se revierte) por falsas que registran la llamada o fallan a pedido.
    await quitarFuncionesDelCalculo(c);
    const falla = opciones.falla ?? null;
    await c.exec(`
      CREATE FUNCTION public.recalcular_indicadores(p_comision uuid, p_ahora timestamptz DEFAULT now())
      RETURNS void LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO public.zz_registro (funcion, comision, estado_alumno)
        VALUES ('recalcular', p_comision,
                (SELECT count(*) FROM public.estado_alumno e
                   JOIN public.snapshot s ON s.id = e.snapshot_id
                  WHERE s.comision_id = p_comision AND s.estado = 'aplicado'));
        ${falla === 'recalcular' || falla === 'recalcular_tras_escribir' ? `RAISE EXCEPTION 'mensaje-reservado-del-calculo' USING ERRCODE = 'XX002';` : ''}
      END $$;`);
    if (opciones.sinFrescura !== true) {
      await c.exec(`
        CREATE FUNCTION public.evaluar_frescura(p_ahora timestamptz DEFAULT now())
        RETURNS void LANGUAGE plpgsql AS $$
        BEGIN
          INSERT INTO public.zz_registro (funcion) VALUES ('frescura');
          ${falla === 'frescura' ? `RAISE EXCEPTION 'mensaje-reservado-de-frescura' USING ERRCODE = 'XX003';` : ''}
        END $$;`);
    }
  };
}

async function registroFalsas(c: Cliente): Promise<{ funcion: string; estado_alumno: number | null }[]> {
  await c.cambiarA('dueno');
  return c.query(`SELECT funcion, estado_alumno FROM public.zz_registro ORDER BY id`);
}

describe('enganche de indicadores', () => {
  it('sin las funciones del change 7 la carga se aplica y no informa error ni aviso', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, completo);
      expect(r).toMatchObject({ ok: true, avisos: [] });
      expect(r.snapshots?.[0]?.resumen.avisos).toEqual([]);
    }, quitarFuncionesDelCalculo);
  });

  it('con las funciones reales del change 7 la carga se aplica sin avisos y deja la fila de indicadores', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, completo);
      expect(r).toMatchObject({ ok: true, avisos: [] });
      expect(r.snapshots?.[0]?.resumen.avisos).toEqual([]);
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.indicador_comision')).toBe(1);
    });
  });

  it('con las funciones: recalcular una vez por comisión, después de existir estado_alumno, y luego la frescura', async () => {
    await ejecutar(varias, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, varias);
      expect(r).toMatchObject({ ok: true, avisos: [] });
      const registro = await registroFalsas(c);
      expect(registro.filter((f) => f.funcion === 'recalcular')).toHaveLength(3);
      expect(registro.filter((f) => f.funcion === 'frescura').length).toBeGreaterThanOrEqual(1);
      expect(registro.map((f) => f.funcion)).toEqual(['recalcular', 'frescura', 'recalcular', 'frescura', 'recalcular', 'frescura']);
      // Cada recálculo ve las filas de estado_alumno de su propio snapshot.
      expect(registro.filter((f) => f.funcion === 'recalcular').map((f) => f.estado_alumno)).toEqual([3, 3, 2]);
    }, instalarFalsas());
  });

  it('una carga repetida (duplicado) no invoca el recálculo', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      await ingestar(c, completo);
      const antes = (await registroFalsas(c)).length;
      await c.cambiarA(ids.usuario('tutor.prueba@example.edu'));
      expect(await ingestar(c, completo)).toMatchObject({ ok: true, duplicado: true });
      expect((await registroFalsas(c)).length).toBe(antes);
      expect(antes).toBe(2);
    }, instalarFalsas());
  });

  it('un rechazo tampoco invoca el recálculo', async () => {
    const viejo = await conFecha(completo, '2026-11-01T10:00:00-03:00');
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      await ingestar(c, completo);
      await c.cambiarA(ids.usuario('tutor.prueba@example.edu'));
      expect(await ingestar(c, viejo)).toMatchObject({ ok: false, codigo: 'SNAPSHOT_OBSOLETO' });
      expect(await registroFalsas(c)).toHaveLength(2);
    }, instalarFalsas());
  });

  it('si recalcular_indicadores falla, la carga queda aplicada y el aviso lleva el SQLSTATE sin el mensaje', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c, u) => {
      const r = await ingestar(c, completo);
      expect(r.ok).toBe(true);
      expect(r.avisos).toEqual([
        expect.objectContaining({ codigo: 'INDICADORES_NO_ACTUALIZADOS', sqlstate: 'XX002', funcion: 'recalcular_indicadores' }),
      ]);
      expect(JSON.stringify(r)).not.toContain('mensaje-reservado');
      expect(r.snapshots?.[0]?.resumen.avisos).toEqual([
        expect.objectContaining({ codigo: 'INDICADORES_NO_ACTUALIZADOS', sqlstate: 'XX002' }),
      ]);
      await c.cambiarA(u);
      expect(await c.cuenta('public.snapshot', `estado = 'aplicado'`)).toBe(1);
      expect(await c.cuenta('public.resultado')).toBe(15);
      expect(await c.cuenta('public.estado_alumno')).toBe(5);
      const guardado = await c.valor<{ avisos: { sqlstate: string }[] }>('SELECT resumen FROM public.snapshot');
      expect(guardado.avisos).toEqual([expect.objectContaining({ sqlstate: 'XX002' })]);
      // La frescura se evalúa igual: es independiente del recálculo.
      expect((await registroFalsas(c)).map((f) => f.funcion)).toContain('frescura');
    }, instalarFalsas({ falla: 'recalcular' }));
  });

  it('si evaluar_frescura falla tras un recálculo correcto, el recálculo queda y el aviso queda en el resumen', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, completo);
      expect(r).toMatchObject({ ok: true });
      expect(r.avisos).toEqual([expect.objectContaining({ codigo: 'INDICADORES_NO_ACTUALIZADOS', sqlstate: 'XX003', funcion: 'evaluar_frescura' })]);
      const registro = await registroFalsas(c);
      expect(registro.filter((f) => f.funcion === 'recalcular')).toHaveLength(1);
      expect(await c.cuenta('public.snapshot', `estado = 'aplicado'`)).toBe(1);
    }, instalarFalsas({ falla: 'frescura' }));
  });

  it('con solo recalcular_indicadores instalada, la carga se aplica y se invoca únicamente esa', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, completo);
      expect(r).toMatchObject({ ok: true, avisos: [] });
      expect((await registroFalsas(c)).map((f) => f.funcion)).toEqual(['recalcular']);
    }, instalarFalsas({ sinFrescura: true }));
  });

  it('lo que hizo el recálculo antes de fallar se revierte, pero los hechos se conservan', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, completo);
      expect(r.ok).toBe(true);
      expect((await registroFalsas(c)).filter((f) => f.funcion === 'recalcular')).toHaveLength(0);
      expect(await c.cuenta('public.resultado')).toBe(15);
    }, instalarFalsas({ falla: 'recalcular_tras_escribir' }));
  });
});
