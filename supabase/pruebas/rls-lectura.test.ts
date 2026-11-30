/**
 * Spec seguridad-por-fila (lectura) y arnes-de-pruebas-de-base (cobertura por rol): cuántas filas de
 * cada tabla ve cada rol, qué ve un tutor de su contexto y que `anon` no lee nada.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, ids, SQLSTATE, type Cliente, type Db } from './arnes';
import { crearBaseDePrueba } from './fixture';
import { MATERIA_HECHOS, CAMPUS_HECHOS } from './hechos-minimos';
import { MATRIZ_DE_LECTURA, ROLES_DE_PRUEBA, esperadas, usuarioDe, type RolDePrueba } from './matriz';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
});

afterAll(async () => {
  await db.close();
});

const conRol = <T>(rol: RolDePrueba, fn: (c: Cliente) => Promise<T>, preparar?: (c: Cliente) => Promise<void>): Promise<T> =>
  como(db, usuarioDe(rol), fn, preparar);

const TABLAS = Object.keys(MATRIZ_DE_LECTURA);
const comisionA = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 1);
const comisionB = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 2);
const dictado = ids.dictado(MATERIA_HECHOS, CAMPUS_HECHOS);

describe('conteo de filas visibles por rol y tabla', () => {
  it.each(TABLAS)('%s', async (tabla) => {
    const obtenido: Record<string, number> = {};
    for (const rol of ROLES_DE_PRUEBA) {
      obtenido[rol] = await conRol(rol, (c) => c.cuenta(`public.${tabla}`));
    }
    const esperado = Object.fromEntries(ROLES_DE_PRUEBA.map((rol) => [rol, esperadas(tabla, rol)]));
    expect(obtenido).toEqual(esperado);
  });

  it('la matriz cubre exactamente las tablas de public', async () => {
    const tablas = await conRol('admin', (c) =>
      c.query<{ tablename: string }>(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`),
    );
    expect(tablas.map((t) => t.tablename)).toEqual([...TABLAS].sort());
  });
});

describe('rol anónimo sin acceso', () => {
  it.each(TABLAS)('anon no puede leer %s', async (tabla) => {
    await como(db, null, async (c) => {
      const error = await c.intentar(`SELECT * FROM public.${tabla}`);
      expect(error?.codigo).toBe(SQLSTATE.permisoDenegado);
      expect(error?.mensaje).toMatch(/permission denied/);
    });
  });

  it('anon no tiene ningún privilegio sobre tablas, vistas ni funciones de public (salvo ping)', async () => {
    await como(db, null, async (c) => {
      expect(
        await c.cuenta(
          'information_schema.table_privileges',
          `grantee = 'anon' AND table_schema = 'public'`,
        ),
      ).toBe(0);
      expect(
        await c.cuenta(
          'information_schema.column_privileges',
          `grantee = 'anon' AND table_schema = 'public'`,
        ),
      ).toBe(0);
      const funciones = await c.cuenta(
        'pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace',
        // `ping()` (change 13) es la única excepción: la usa el keepalive y no lee tablas.
        `n.nspname = 'public' AND p.proname <> 'ping' AND has_function_privilege('anon', p.oid, 'EXECUTE')`,
      );
      expect(funciones).toBe(0);
      expect(await c.valor<boolean>(`SELECT has_function_privilege('anon', 'public.ping()', 'EXECUTE')`)).toBe(true);
    });
  });

  it('authenticated tampoco ejecuta nada de public salvo las funciones de alcance, la RPC de ingesta, las del change 7 y ping', async () => {
    await como(db, usuarioDe('admin'), async (c) => {
      const ejecutables = await c.query<{ proname: string }>(
        `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
          ORDER BY p.proname`,
      );
      expect(ejecutables.map((f) => f.proname)).toEqual([
        'alumnos_visibles',
        'carreras_alcanzadas',
        'carreras_visibles',
        'comisiones_alcanzadas',
        'dictados_alcanzados',
        'dictados_visibles',
        'es_admin',
        'gestionar_alerta',
        'gestionar_alertas',
        'id_usuario',
        'ingestar_snapshot',
        'perfil_activo',
        'perfiles_del_alcance',
        'ping',
        'recalcular_dictado',
        'rol_usuario',
        'tiene_alcance',
        'tiene_capacidad',
        'umbrales_efectivos',
        'umbrales_por_defecto',
        'usuarios_sin_perfil',
        'validar_umbrales',
      ]);
    });
  });
});

describe('aislamiento de hechos por comisión', () => {
  it('un tutor de A solo recibe resultados de A y cero de la comisión B del mismo dictado', async () => {
    await conRol('tutor', async (c) => {
      expect(await c.cuenta('public.resultado', `comision_id = '${comisionA}'`)).toBe(9);
      expect(await c.cuenta('public.resultado', `comision_id = '${comisionB}'`)).toBe(0);
      expect(await c.cuenta('public.resultado', `comision_id <> '${comisionA}'`)).toBe(0);
      expect(await c.cuenta('public.inscripcion', `comision_id = '${comisionB}'`)).toBe(0);
      expect(await c.cuenta('public.estado_alumno', `comision_id = '${comisionB}'`)).toBe(0);
      expect(await c.cuenta('public.snapshot', `comision_id = '${comisionB}'`)).toBe(0);
      expect(await c.cuenta('public.indicador_comision', `comision_id = '${comisionB}'`)).toBe(0);
    });
  });

  it('un alumno que cursa en A y en B se ve, pero solo con las inscripciones y resultados de A', async () => {
    const compartido = ids.alumno(CAMPUS_HECHOS, 800003);
    await conRol('tutor', async (c) => {
      expect(await c.cuenta('public.alumno', `id = '${compartido}'`)).toBe(1);
      expect(await c.cuenta('public.inscripcion', `alumno_id = '${compartido}'`)).toBe(1);
      expect(
        await c.cuenta('public.resultado', `inscripcion_id IN (SELECT id FROM public.inscripcion WHERE alumno_id = '${compartido}')`),
      ).toBe(3);
      // El alumno exclusivo de B no se ve.
      expect(await c.cuenta('public.alumno', `id = '${ids.alumno(CAMPUS_HECHOS, 800004)}'`)).toBe(0);
    });
    await conRol('admin', async (c) => {
      expect(await c.cuenta('public.inscripcion', `alumno_id = '${compartido}'`)).toBe(2);
    });
  });

  it('el tutor de B ve lo suyo y nada de A', async () => {
    await como(db, ids.usuario('tutor.a3c2@example.edu'), async (c) => {
      expect(await c.cuenta('public.resultado')).toBe(9);
      expect(await c.cuenta('public.resultado', `comision_id = '${comisionA}'`)).toBe(0);
      expect(await c.cuenta('public.alumno', `id = '${ids.alumno(CAMPUS_HECHOS, 800001)}'`)).toBe(0);
    });
  });

  it('coordinación de carrera recibe resultados de toda la carrera y ninguno de otra', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(await c.cuenta('public.resultado')).toBe(18);
      expect(await c.cuenta('public.comision', `id = '${ids.comision('OTR1', 'sede-a', 1)}'`)).toBe(0);
      expect(await c.cuenta('public.carrera', `codigo = 'OTR'`)).toBe(0);
    });
  });

  it('coordinación de materia recibe las comisiones de su dictado y ninguna de otro', async () => {
    await conRol('coordinacionMateria', async (c) => {
      expect(await c.cuenta('public.comision', `dictado_id = '${dictado}'`)).toBe(3);
      expect(await c.cuenta('public.comision', `dictado_id = '${ids.dictado('PROG3', 'sede-b')}'`)).toBe(2);
      expect(await c.cuenta('public.comision', `dictado_id NOT IN ('${dictado}', '${ids.dictado('PROG3', 'sede-b')}')`)).toBe(0);
    });
  });

  it('el autor de un snapshot ve el suyo aunque no tenga alcance sobre la comisión', async () => {
    const autor = ids.usuario('lectura.sin@example.edu');
    await como(
      db,
      autor,
      async (c) => {
        expect(await c.cuenta('public.snapshot')).toBe(1);
        expect(await c.cuenta('public.snapshot', `subido_por = '${autor}'`)).toBe(1);
        expect(await c.cuenta('public.resultado')).toBe(0);
      },
      async (c) => {
        await c.query(
          `INSERT INTO public.snapshot (dictado_id, comision_id, fecha_corte, modo, subido_por, version_contrato, herramienta, hash, estado)
           VALUES ($1, $2, now(), 'tutor', $3, '1.0.0', 'h', repeat('e', 64), 'rechazado')`,
          [dictado, comisionB, autor],
        );
      },
    );
  });

  it('un autor con el perfil inactivo ya no ve su snapshot', async () => {
    const autor = ids.usuario('inactivo@example.edu');
    await como(
      db,
      autor,
      async (c) => {
        expect(await c.cuenta('public.snapshot')).toBe(0);
      },
      async (c) => {
        await c.query(
          `INSERT INTO public.snapshot (dictado_id, comision_id, fecha_corte, modo, subido_por, version_contrato, herramienta, hash, estado)
           VALUES ($1, $2, now(), 'tutor', $3, '1.0.0', 'h', repeat('f', 64), 'rechazado')`,
          [dictado, comisionA, autor],
        );
      },
    );
  });
});

describe('lectura del catálogo por contexto', () => {
  it('un tutor ve el dictado de su comisión, con reglas y umbrales, y ningún otro', async () => {
    await conRol(
      'tutor',
      async (c) => {
        const filas = await c.query<{ id: string; reglas: { version: number }; umbrales: { riesgo_racha: number } }>(
          'SELECT id::text, reglas, umbrales FROM public.dictado',
        );
        expect(filas).toHaveLength(1);
        expect(filas[0]?.id).toBe(dictado);
        expect(filas[0]?.reglas.version).toBe(1);
        expect(filas[0]?.umbrales.riesgo_racha).toBe(7);
      },
      async (c) => {
        await c.query(`UPDATE public.dictado SET reglas = '{"version": 1}', umbrales = '{"riesgo_racha": 7}' WHERE id = $1`, [dictado]);
      },
    );
  });

  it('un tutor ve las actividades de su dictado y su carrera, sin ver comisiones hermanas', async () => {
    await conRol('tutor', async (c) => {
      expect(await c.cuenta('public.actividad', `dictado_id = '${dictado}'`)).toBe(14);
      expect(await c.cuenta('public.carrera', `codigo = 'TUP'`)).toBe(1);
      expect(await c.cuenta('public.comision', `id <> '${comisionA}'`)).toBe(0);
      expect(await c.cuenta('public.docente_comision', `comision_id <> '${comisionA}'`)).toBe(0);
    });
  });

  it('un usuario de lectura sin alcances ve todos los campus y cero filas de comisión, alumno y resultado', async () => {
    await conRol('lecturaSinAlcances', async (c) => {
      expect(await c.cuenta('public.campus')).toBe(2);
      expect(await c.cuenta('public.periodo')).toBe(1);
      expect(await c.cuenta('public.comision')).toBe(0);
      expect(await c.cuenta('public.alumno')).toBe(0);
      expect(await c.cuenta('public.resultado')).toBe(0);
    });
  });
});

describe('alertas y bitácora por alcance sobre su ámbito', () => {
  it('un tutor lee las alertas de ámbito comisión de su comisión y ninguna de dictado o carrera', async () => {
    await conRol('tutor', async (c) => {
      const filas = await c.query<{ ambito: string; ambito_id: string }>('SELECT ambito, ambito_id::text FROM public.alerta');
      expect(filas).toEqual([{ ambito: 'comision', ambito_id: comisionA }]);
    });
  });

  it('coordinación de materia ve las alertas de comisión y de su dictado, no las de carrera', async () => {
    await conRol('coordinacionMateria', async (c) => {
      const filas = await c.query<{ ambito: string }>('SELECT ambito FROM public.alerta ORDER BY ambito');
      expect(filas.map((f) => f.ambito)).toEqual(['comision', 'comision', 'dictado']);
    });
  });

  it('la bitácora se lee con la misma regla de alcance', async () => {
    await conRol('tutor', async (c) => {
      const filas = await c.query<{ ambito: string }>('SELECT ambito FROM public.bitacora');
      expect(filas.map((f) => f.ambito)).toEqual(['comision']);
    });
    await conRol('coordinacionAjena', async (c) => {
      expect(await c.cuenta('public.bitacora')).toBe(0);
    });
  });
});

describe('vistas guardadas', () => {
  it('un tutor ve las propias y las compartidas, no las privadas de otros', async () => {
    await conRol('tutor', async (c) => {
      const filas = await c.query<{ nombre: string }>('SELECT nombre FROM public.vista_guardada ORDER BY nombre');
      expect(filas.map((f) => f.nombre)).toEqual(['Vista compartida de coordinación', 'Vista privada de un tutor']);
    });
  });

  it('ni el administrador ve las vistas privadas de otro usuario', async () => {
    await conRol('admin', async (c) => {
      const filas = await c.query<{ nombre: string }>('SELECT nombre FROM public.vista_guardada');
      expect(filas.map((f) => f.nombre)).toEqual(['Vista compartida de coordinación']);
    });
  });
});
