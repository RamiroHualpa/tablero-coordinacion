/**
 * Change 7: permisos de las funciones de cálculo y lectura por alcance de las tablas de indicadores
 * (spec indicadores-de-comision, «Acceso de lectura por alcance», y umbrales-de-indicadores,
 * «Recalcular tras cambiar umbrales»).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, comoDueno, ids, SQLSTATE, type Cliente, type Db } from './arnes';
import { insertarUsuario } from './catalogo';
import { crearBaseDePrueba } from './fixture';
import { construirComision, CORTE, recalcular, type AlumnoSpec } from './indicadores';
import { usuarioDe, type RolDePrueba } from './matriz';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
}, 90_000);

afterAll(async () => {
  await db.close();
});

const conRol = <T>(rol: RolDePrueba, fn: (c: Cliente) => Promise<T>, preparar?: (c: Cliente) => Promise<void>): Promise<T> =>
  como(db, usuarioDe(rol), fn, preparar);

const DICTADO = ids.dictado('PROG3', 'sede-a');
const DICTADO_AJENO = ids.dictado('OTR1', 'sede-a');

describe('quién ejecuta el cálculo', () => {
  const LLAMADAS = [
    `SELECT public.recalcular_indicadores(gen_random_uuid(), now())`,
    `SELECT public.recalcular_indicadores(gen_random_uuid())`,
    `SELECT public.recalcular_indicadores_dictado(gen_random_uuid(), now())`,
    `SELECT public.evaluar_frescura(now())`,
    `SELECT public.evaluar_frescura()`,
  ];

  it.each(['admin', 'coordinacionCarrera', 'tutor', 'lectura'] as const)('%s autenticado no ejecuta las funciones de recálculo', async (rol) => {
    await conRol(rol, async (c) => {
      for (const sql of LLAMADAS) expect((await c.intentar(sql))?.codigo, `${rol}: ${sql}`).toBe(SQLSTATE.permisoDenegado);
    });
  });

  it('anon tampoco', async () => {
    await como(db, null, async (c) => {
      for (const sql of LLAMADAS) expect((await c.intentar(sql))?.codigo, sql).toBe(SQLSTATE.permisoDenegado);
    });
  });

  it('service_role puede ejecutarlas y authenticated no tiene EXECUTE en ninguna', async () => {
    await comoDueno(db, async (c) => {
      for (const firma of ['recalcular_indicadores(uuid, timestamptz)', 'recalcular_indicadores_dictado(uuid, timestamptz)', 'evaluar_frescura(timestamptz)']) {
        expect(await c.valor<boolean>(`SELECT has_function_privilege('service_role', 'public.${firma}', 'EXECUTE')`), firma).toBe(true);
        expect(await c.valor<boolean>(`SELECT has_function_privilege('authenticated', 'public.${firma}', 'EXECUTE')`), firma).toBe(false);
        expect(await c.valor<boolean>(`SELECT has_function_privilege('anon', 'public.${firma}', 'EXECUTE')`), firma).toBe(false);
      }
    });
  });

  it('el esquema calculo no se puede usar ni siquiera por quien tiene EXECUTE de las públicas', async () => {
    await conRol('admin', async (c) => {
      expect((await c.intentar(`SELECT calculo.clasificar(gen_random_uuid(), now())`))?.codigo).toBe(SQLSTATE.permisoDenegado);
      expect((await c.intentar(`SELECT calculo.sincronizar_alerta('x', 'x', 'comision', gen_random_uuid(), 'aviso', 1, 1, '{}'::jsonb, now())`))?.codigo).toBe(SQLSTATE.permisoDenegado);
      expect((await c.intentar(`SELECT calculo.umbrales(gen_random_uuid())`))?.codigo).toBe(SQLSTATE.permisoDenegado);
    });
  });

  it('la RPC de ingesta, que es security definer, sí puede invocarlas (corren como el dueño)', async () => {
    await comoDueno(db, async (c) => {
      expect(await c.valor<boolean>(`SELECT prosecdef FROM pg_proc WHERE proname = 'ingestar_snapshot'`)).toBe(true);
      for (const nombre of ['recalcular_indicadores', 'recalcular_indicadores_dictado', 'evaluar_frescura', 'recalcular_dictado', 'gestionar_alerta', 'gestionar_alertas']) {
        const [f] = await c.query<{ definer: boolean; config: string[] }>(
          `SELECT prosecdef AS definer, proconfig AS config FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = $1`,
          [nombre],
        );
        expect(f?.definer, nombre).toBe(true);
        expect(f?.config.some((x) => x.startsWith('search_path=public, calculo, pg_temp')), nombre).toBe(true);
      }
    });
  });
});

describe('lectura de indicador_dictado e indicador_carrera por alcance', () => {
  const cuenta = (c: Cliente, tabla: string): Promise<number> => c.cuenta(`public.${tabla}`);

  it('un tutor no lee agregados de dictado ni de carrera, pero sí los de su comisión', async () => {
    await conRol('tutor', async (c) => {
      expect(await cuenta(c, 'indicador_dictado')).toBe(0);
      expect(await cuenta(c, 'indicador_carrera')).toBe(0);
      expect(await cuenta(c, 'indicador_comision')).toBe(1);
    });
  });

  it('coordinación de materia lee el agregado de su dictado y ninguno de carrera', async () => {
    await conRol('coordinacionMateria', async (c) => {
      expect(await cuenta(c, 'indicador_dictado')).toBe(1);
      expect(await cuenta(c, 'indicador_carrera')).toBe(0);
    });
  });

  it('coordinación de carrera lee ambos, y solo los de su carrera', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(await cuenta(c, 'indicador_dictado')).toBe(1);
      expect(await cuenta(c, 'indicador_carrera')).toBe(1);
      expect(await c.valor<string>('SELECT carrera_id::text FROM public.indicador_carrera')).toBe(ids.carrera('TUP'));
    });
    await conRol('coordinacionAjena', async (c) => {
      expect(await cuenta(c, 'indicador_dictado')).toBe(0);
      expect(await c.valor<string>('SELECT carrera_id::text FROM public.indicador_carrera')).toBe(ids.carrera('OTR'));
    });
  });

  it('el administrador lee todo; sin perfil, perfil inactivo y lectura sin alcances no leen nada', async () => {
    await conRol('admin', async (c) => {
      expect(await cuenta(c, 'indicador_dictado')).toBe(1);
      expect(await cuenta(c, 'indicador_carrera')).toBe(2);
    });
    for (const rol of ['sinPerfil', 'inactivo', 'lecturaSinAlcances'] as const) {
      await conRol(rol, async (c) => {
        expect(await cuenta(c, 'indicador_dictado'), rol).toBe(0);
        expect(await cuenta(c, 'indicador_carrera'), rol).toBe(0);
      });
    }
  });

  it('anon no tiene acceso a ninguna de las dos', async () => {
    await como(db, null, async (c) => {
      for (const tabla of ['indicador_dictado', 'indicador_carrera']) {
        expect((await c.intentar(`SELECT count(*) FROM public.${tabla}`))?.codigo, tabla).toBe(SQLSTATE.permisoDenegado);
      }
    });
  });

  it.each(['admin', 'coordinacionCarrera', 'tutor'] as const)('%s no escribe en las tablas de agregados por la API', async (rol) => {
    await conRol(rol, async (c) => {
      for (const tabla of ['indicador_dictado', 'indicador_carrera', 'indicador_comision']) {
        expect((await c.intentar(`INSERT INTO public.${tabla} DEFAULT VALUES`))?.codigo, `${tabla} INSERT`).toBe(SQLSTATE.permisoDenegado);
        expect((await c.intentar(`UPDATE public.${tabla} SET matriculados = 99`))?.codigo, `${tabla} UPDATE`).toBe(SQLSTATE.permisoDenegado);
        expect((await c.intentar(`DELETE FROM public.${tabla}`))?.codigo, `${tabla} DELETE`).toBe(SQLSTATE.permisoDenegado);
      }
    });
  });
});

describe('umbrales_efectivos según la visibilidad del dictado', () => {
  it('un tutor ve los umbrales del dictado de su comisión y no los de otro', async () => {
    await conRol('tutor', async (c) => {
      expect(await c.valor<{ dias_activo: number }>('SELECT public.umbrales_efectivos($1)', [DICTADO])).toMatchObject({ dias_activo: 14 });
      expect(await c.valor('SELECT public.umbrales_efectivos($1)', [ids.dictado('PROG1', 'sede-a')])).toBeNull();
      expect(await c.valor('SELECT public.umbrales_efectivos($1)', [DICTADO_AJENO])).toBeNull();
    });
  });

  it('coordinación de otra carrera no ve los del dictado ajeno; sin perfil no ve ninguno', async () => {
    await conRol('coordinacionAjena', async (c) => {
      expect(await c.valor('SELECT public.umbrales_efectivos($1)', [DICTADO])).toBeNull();
      expect(await c.valor('SELECT public.umbrales_efectivos($1)', [DICTADO_AJENO])).not.toBeNull();
    });
    await conRol('sinPerfil', async (c) => {
      expect(await c.valor('SELECT public.umbrales_efectivos($1)', [DICTADO])).toBeNull();
    });
  });
});

describe('recalcular_dictado', () => {
  const conAlcanceT1 = (alumnos: AlumnoSpec[], umbrales: Record<string, unknown> = {}) =>
    async (c: Cliente): Promise<void> => {
      const com = await construirComision(c, { primerCorteHace: 50, alumnos, dictado: { clave: 't1', umbrales } });
      await recalcular(c, com.comisionId, CORTE);
      await insertarUsuario(c, { email: 'coord.t1@example.edu', nombre: 'Coordinación Ficticia', rol: 'coordinacion_carrera' }, [
        { tipo: 'carrera', ref_id: com.dictado.carreraId },
      ]);
      await insertarUsuario(c, { email: 'coord.materia.t1@example.edu', nombre: 'Materia Ficticia', rol: 'coordinacion_materia' }, [
        { tipo: 'dictado', ref_id: com.dictado.dictadoId },
      ]);
    };

  const dictadoT1 = (c: Cliente): Promise<string> => c.valor<string>(`SELECT id::text FROM public.dictado WHERE nombre_curso = 'Curso ficticio'`);

  it('un tutor, coordinación de materia, lectura y quien no tiene perfil reciben SIN_PERMISO y no cambia nada', async () => {
    for (const rol of ['tutor', 'coordinacionMateria', 'lectura', 'sinPerfil', 'inactivo'] as const) {
      await conRol(
        rol,
        async (c) => {
          expect(await c.valor('SELECT public.recalcular_dictado($1)', [DICTADO]), rol).toEqual({ ok: false, codigo: 'SIN_PERMISO' });
          await c.cambiarA('dueno');
          expect(await c.cuenta('public.indicador_comision'), rol).toBe(2);
        },
      );
    }
  });

  it('coordinación de carrera y el administrador lo recalculan en su alcance', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(await c.valor('SELECT public.recalcular_dictado($1)', [DICTADO])).toEqual({ ok: true, comisiones: 3 });
    });
    await conRol('admin', async (c) => {
      expect(await c.valor('SELECT public.recalcular_dictado($1)', [DICTADO])).toEqual({ ok: true, comisiones: 3 });
    });
  });

  it('un dictado fuera del alcance o inexistente responde DICTADO_NO_ENCONTRADO', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(await c.valor('SELECT public.recalcular_dictado($1)', [DICTADO_AJENO])).toEqual({ ok: false, codigo: 'DICTADO_NO_ENCONTRADO' });
      expect(await c.valor('SELECT public.recalcular_dictado(gen_random_uuid())')).toEqual({ ok: false, codigo: 'DICTADO_NO_ENCONTRADO' });
      expect(await c.valor('SELECT public.recalcular_dictado(NULL)')).toEqual({ ok: false, codigo: 'DICTADO_NO_ENCONTRADO' });
    });
  });

  it('coordinación cambia un umbral y recalcula: una comisión con 12 % de deserción pierde su alerta de aviso', async () => {
    const coordinador = ids.usuario('coord.t1@example.edu');
    await como(
      db,
      coordinador,
      async (c) => {
        const dictado = await dictadoT1(c);
        const antes = await c.query<{ estado: string }>(`SELECT estado FROM public.alerta WHERE tipo = 'desercion' AND ambito = 'comision'`);
        expect(antes).toEqual([{ estado: 'abierta' }]);
        // El tablero guarda los umbrales propios (la restricción CHECK los valida) y recalcula.
        expect(await c.intentar(`UPDATE public.dictado SET umbrales = '{"desercion_aviso": 0.2, "desercion_critica": 0.3}' WHERE id = $1`, [dictado])).toBeNull();
        expect(await c.valor('SELECT public.recalcular_dictado($1)', [dictado])).toEqual({ ok: true, comisiones: 1 });
        const despues = await c.query<{ estado: string; cerrada_automaticamente: boolean }>(
          `SELECT estado, cerrada_automaticamente FROM public.alerta WHERE tipo = 'desercion' AND ambito = 'comision'`,
        );
        expect(despues).toEqual([{ estado: 'resuelta', cerrada_automaticamente: true }]);
      },
      conAlcanceT1([...Array.from({ length: 22 }, (): AlumnoSpec => ({ abrio: 1, todoEntregado: true })), ...Array.from({ length: 3 }, (): AlumnoSpec => ({ baja: true }))]),
    );
  });

  it('los umbrales inválidos que intenta guardar coordinación los rechaza la base', async () => {
    await como(
      db,
      ids.usuario('coord.t1@example.edu'),
      async (c) => {
        const dictado = await dictadoT1(c);
        const error = await c.intentar(`UPDATE public.dictado SET umbrales = '{"desercion_avisso": 0.2}' WHERE id = $1`, [dictado]);
        expect(error?.codigo).toBe(SQLSTATE.restriccionCheck);
        const peor = await c.intentar(`UPDATE public.dictado SET umbrales = '{"desercion_aviso": 0.9}' WHERE id = $1`, [dictado]);
        expect(peor?.codigo).toBe(SQLSTATE.restriccionCheck);
      },
      conAlcanceT1([{ abrio: 1 }]),
    );
  });

  it('el recálculo respeta el alcance: coordinación de materia no puede recalcular y el tutor no cambia nada', async () => {
    await como(
      db,
      ids.usuario('coord.materia.t1@example.edu'),
      async (c) => {
        const dictado = await dictadoT1(c);
        expect(await c.valor('SELECT public.recalcular_dictado($1)', [dictado])).toEqual({ ok: false, codigo: 'SIN_PERMISO' });
      },
      conAlcanceT1([{ abrio: 1 }]),
    );
  });

  it('tras el recálculo coordinación solo ve las alertas de su propio alcance, no las de otras carreras', async () => {
    await como(
      db,
      ids.usuario('coord.t1@example.edu'),
      async (c) => {
        const dictado = await dictadoT1(c);
        await c.valor('SELECT public.recalcular_dictado($1)', [dictado]);
        const visibles = await c.query<{ ambito: string }>('SELECT ambito FROM public.alerta ORDER BY ambito');
        // Deserción de la comisión, del dictado y de la carrera T1; ninguna de las sembradas de TUP u OTR.
        // (con el reloj real puede sumarse la alerta de frescura de la comisión).
        expect([...new Set(visibles.map((f) => f.ambito))]).toEqual(['carrera', 'comision', 'dictado']);
        await c.cambiarA('dueno');
        expect(await c.cuenta('public.alerta')).toBeGreaterThan(visibles.length);
      },
      conAlcanceT1([...Array.from({ length: 8 }, (): AlumnoSpec => ({ abrio: 1, todoEntregado: true })), ...Array.from({ length: 2 }, (): AlumnoSpec => ({ baja: true }))]),
    );
  });
});
