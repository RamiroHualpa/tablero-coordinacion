/**
 * Spec roles-y-alcances: capacidades por rol, cobertura descendente, visibilidad de contexto,
 * perfil inactivo o ausente, las 14 funciones de alcance, su seguridad y las consultas de perfiles.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, ids, SQLSTATE, type Cliente, type Db } from './arnes';
import { crearBaseDePrueba } from './fixture';
import { leerCatalogo, USUARIOS_EXTRA, CARRERA_AJENA } from './catalogo';
import { ROLES_DE_PRUEBA, usuarioDe, type RolDePrueba } from './matriz';

let db: Db;

/** Todos los usuarios de la base de pruebas, para traducir user_id a correo sin leer auth.users. */
const CORREOS = [
  ...leerCatalogo().usuarios.map((u) => u.email),
  ...Object.values(USUARIOS_EXTRA),
  CARRERA_AJENA.coordinador,
  CARRERA_AJENA.tutor,
];

beforeAll(async () => {
  db = await crearBaseDePrueba();
});

afterAll(async () => {
  await db.close();
});

const conRol = <T>(rol: RolDePrueba, fn: (c: Cliente) => Promise<T>): Promise<T> => como(db, usuarioDe(rol), fn);

const CAPACIDADES = ['ingestar', 'catalogo_escribir', 'gestion_escribir', 'usuarios_administrar'] as const;

/** Rol de aplicación y capacidades que debe tener cada usuario de la matriz. */
const ESPERADO: Record<RolDePrueba, { rol: string | null; capacidades: readonly string[] }> = {
  admin: { rol: 'admin', capacidades: CAPACIDADES },
  coordinacionCarrera: { rol: 'coordinacion_carrera', capacidades: ['ingestar', 'catalogo_escribir', 'gestion_escribir'] },
  coordinacionMateria: { rol: 'coordinacion_materia', capacidades: ['ingestar', 'gestion_escribir'] },
  tutor: { rol: 'tutor', capacidades: ['ingestar'] },
  lectura: { rol: 'lectura', capacidades: [] },
  lecturaSinAlcances: { rol: 'lectura', capacidades: [] },
  sinPerfil: { rol: null, capacidades: [] },
  inactivo: { rol: null, capacidades: [] },
  coordinacionAjena: { rol: 'coordinacion_carrera', capacidades: ['ingestar', 'catalogo_escribir', 'gestion_escribir'] },
};

/** Cantidad de elementos de cada función de conjunto, por rol. */
const CONJUNTOS: Record<RolDePrueba, Record<string, number>> = {
  admin: { carreras_alcanzadas: 2, dictados_alcanzados: 9, comisiones_alcanzadas: 20, dictados_visibles: 9, carreras_visibles: 2, alumnos_visibles: 5 },
  coordinacionCarrera: { carreras_alcanzadas: 1, dictados_alcanzados: 8, comisiones_alcanzadas: 19, dictados_visibles: 8, carreras_visibles: 1, alumnos_visibles: 5 },
  coordinacionMateria: { carreras_alcanzadas: 0, dictados_alcanzados: 2, comisiones_alcanzadas: 5, dictados_visibles: 2, carreras_visibles: 1, alumnos_visibles: 5 },
  tutor: { carreras_alcanzadas: 0, dictados_alcanzados: 0, comisiones_alcanzadas: 1, dictados_visibles: 1, carreras_visibles: 1, alumnos_visibles: 3 },
  lectura: { carreras_alcanzadas: 1, dictados_alcanzados: 8, comisiones_alcanzadas: 19, dictados_visibles: 8, carreras_visibles: 1, alumnos_visibles: 5 },
  lecturaSinAlcances: { carreras_alcanzadas: 0, dictados_alcanzados: 0, comisiones_alcanzadas: 0, dictados_visibles: 0, carreras_visibles: 0, alumnos_visibles: 0 },
  sinPerfil: { carreras_alcanzadas: 0, dictados_alcanzados: 0, comisiones_alcanzadas: 0, dictados_visibles: 0, carreras_visibles: 0, alumnos_visibles: 0 },
  inactivo: { carreras_alcanzadas: 0, dictados_alcanzados: 0, comisiones_alcanzadas: 0, dictados_visibles: 0, carreras_visibles: 0, alumnos_visibles: 0 },
  coordinacionAjena: { carreras_alcanzadas: 1, dictados_alcanzados: 1, comisiones_alcanzadas: 1, dictados_visibles: 1, carreras_visibles: 1, alumnos_visibles: 0 },
};

const FUNCIONES = [
  'id_usuario()',
  'perfil_activo()',
  'rol_usuario()',
  'es_admin()',
  'tiene_capacidad(text)',
  'carreras_alcanzadas()',
  'dictados_alcanzados()',
  'comisiones_alcanzadas()',
  'dictados_visibles()',
  'carreras_visibles()',
  'alumnos_visibles()',
  'tiene_alcance(text, uuid)',
  'perfiles_del_alcance()',
  'usuarios_sin_perfil()',
];

describe('funciones de escalar por rol', () => {
  it.each(ROLES_DE_PRUEBA)('%s: rol, perfil activo y capacidades', async (rol) => {
    const esperado = ESPERADO[rol];
    await conRol(rol, async (c) => {
      expect(await c.valor<string | null>('SELECT public.rol_usuario()')).toBe(esperado.rol);
      expect(await c.valor<boolean>('SELECT public.perfil_activo()')).toBe(esperado.rol !== null);
      expect(await c.valor<boolean>('SELECT public.es_admin()')).toBe(rol === 'admin');
      expect(await c.valor<string>('SELECT public.id_usuario()::text')).toBe(usuarioDe(rol));
      for (const capacidad of CAPACIDADES) {
        expect(
          await c.valor<boolean>('SELECT public.tiene_capacidad($1)', [capacidad]),
          `${rol} / ${capacidad}`,
        ).toBe(esperado.capacidades.includes(capacidad));
      }
    });
  });

  it('tiene_capacidad con una capacidad inexistente es falso', async () => {
    await conRol('admin', async (c) => {
      expect(await c.valor<boolean>(`SELECT public.tiene_capacidad('volar')`)).toBe(false);
    });
  });

  it('coordinación de materia no puede escribir catálogo', async () => {
    await conRol('coordinacionMateria', async (c) => {
      expect(await c.valor<boolean>(`SELECT public.tiene_capacidad('catalogo_escribir')`)).toBe(false);
    });
  });
});

describe('funciones de conjunto por rol', () => {
  for (const rol of ROLES_DE_PRUEBA) {
    it(`${rol}: cobertura y visibilidad`, async () => {
      await conRol(rol, async (c) => {
        const obtenido: Record<string, number> = {};
        for (const funcion of Object.keys(CONJUNTOS[rol])) {
          obtenido[funcion] = await c.valor<number>(`SELECT count(*)::int FROM public.${funcion}()`);
        }
        expect(obtenido).toEqual(CONJUNTOS[rol]);
      });
    });
  }

  it('un administrador sin alcances cubre todas las comisiones del catálogo', async () => {
    await conRol('admin', async (c) => {
      expect(await c.cuenta('public.alcance', `user_id = '${usuarioDe('admin')}'`)).toBe(0);
      const todas = await c.valor<number>(`SELECT count(*)::int FROM public.comisiones_alcanzadas()`);
      expect(todas).toBe(20);
    });
  });

  it('la cobertura de una comisión no sube: el tutor no alcanza su dictado pero sí lo ve', async () => {
    await conRol('tutor', async (c) => {
      const dictado = ids.dictado('PROG3', 'sede-a');
      const comision = ids.comision('PROG3', 'sede-a', 1);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('dictado', $1)`, [dictado])).toBe(false);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('carrera', $1)`, [ids.carrera('TUP')])).toBe(false);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('comision', $1)`, [comision])).toBe(true);
      expect(await c.valor<boolean>(`SELECT $1::uuid IN (SELECT public.dictados_visibles())`, [dictado])).toBe(true);
      expect(await c.valor<boolean>(`SELECT $1::uuid IN (SELECT public.dictados_alcanzados())`, [dictado])).toBe(false);
    });
  });
});

describe('tiene_alcance', () => {
  it('una carrera cubre todas sus comisiones y ninguna de otra carrera', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const tup = await c.valor<number>(
        `SELECT count(*)::int FROM public.comision WHERE public.tiene_alcance('comision', id) AND id <> $1`,
        [ids.comision('OTR1', 'sede-a', 1)],
      );
      expect(tup).toBe(19);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('comision', $1)`, [ids.comision('OTR1', 'sede-a', 1)])).toBe(false);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('dictado', $1)`, [ids.dictado('PROG1', 'sede-b')])).toBe(true);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('carrera', $1)`, [ids.carrera('TUP')])).toBe(true);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('carrera', $1)`, [ids.carrera('OTR')])).toBe(false);
    });
  });

  it('un dictado cubre sus comisiones y no sube a la carrera', async () => {
    await conRol('coordinacionMateria', async (c) => {
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('comision', $1)`, [ids.comision('PROG3', 'sede-b', 2)])).toBe(true);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('comision', $1)`, [ids.comision('PROG1', 'sede-a', 1)])).toBe(false);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('carrera', $1)`, [ids.carrera('TUP')])).toBe(false);
    });
  });

  it('tipo desconocido, referencia nula o inexistente dan falso', async () => {
    await conRol('admin', async (c) => {
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('materia', $1)`, [ids.carrera('TUP')])).toBe(false);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('comision', NULL)`)).toBe(false);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance(NULL, $1)`, [ids.carrera('TUP')])).toBe(false);
      expect(await c.valor<boolean>(`SELECT public.tiene_alcance('comision', gen_random_uuid())`)).toBe(false);
    });
  });

  it('varios alcances conviven: dos comisiones del tutor se ven ambas', async () => {
    const usuario = ids.usuario('tutor.dos@example.edu');
    await como(
      db,
      usuario,
      async (c) => {
        expect(await c.valor<number>('SELECT count(*)::int FROM public.comisiones_alcanzadas()')).toBe(2);
        expect(await c.cuenta('public.comision')).toBe(2);
      },
      async (c) => {
        await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'tutor.dos@example.edu')`, [usuario]);
        await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Tutor de dos Ficticio', 'tutor')`, [usuario]);
        for (const n of [1, 2]) {
          await c.query(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'comision', $2)`, [
            usuario,
            ids.comision('PROG4', 'sede-a', n),
          ]);
        }
      },
    );
  });
});

describe('perfil inactivo o ausente', () => {
  it('desactivar el perfil de un tutor lo deja sin rol, capacidades ni alcance', async () => {
    await como(
      db,
      usuarioDe('tutor'),
      async (c) => {
        expect(await c.valor<string | null>('SELECT public.rol_usuario()')).toBeNull();
        expect(await c.valor<boolean>(`SELECT public.tiene_capacidad('ingestar')`)).toBe(false);
        expect(await c.valor<number>('SELECT count(*)::int FROM public.comisiones_alcanzadas()')).toBe(0);
        expect(await c.cuenta('public.comision')).toBe(0);
        expect(await c.cuenta('public.resultado')).toBe(0);
      },
      async (c) => {
        await c.query(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [usuarioDe('tutor')]);
      },
    );
  });

  it('un usuario sin fila en perfil tiene rol nulo', async () => {
    await conRol('sinPerfil', async (c) => {
      expect(await c.valor<string | null>('SELECT public.rol_usuario()')).toBeNull();
      expect(await c.valor<boolean>('SELECT public.perfil_activo()')).toBe(false);
    });
  });
});

describe('seguridad de las funciones', () => {
  it.each(FUNCIONES)('%s es security definer, con search_path fijo y sin permiso para anon', async (firma) => {
    await como(db, usuarioDe('admin'), async (c) => {
      const [f] = await c.query<{ definer: boolean; config: string[] | null; anon: boolean; authenticated: boolean; publico: boolean }>(
        `SELECT p.prosecdef AS definer,
                p.proconfig AS config,
                has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
                has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated,
                coalesce((SELECT bool_or(a.grantee = 0) FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a), false) AS publico
           FROM pg_proc p WHERE p.oid = $1::regprocedure`,
        [`public.${firma}`],
      );
      expect(f?.definer).toBe(true);
      expect(f?.config).toContain('search_path=public, pg_temp');
      expect(f?.anon).toBe(false);
      expect(f?.authenticated).toBe(true);
      expect(f?.publico).toBe(false);
    });
  });

  it('el rol anon no puede ejecutar ninguna función de alcance', async () => {
    await como(db, null, async (c) => {
      const llamadas = [
        'SELECT public.id_usuario()',
        'SELECT public.perfil_activo()',
        'SELECT public.rol_usuario()',
        'SELECT public.es_admin()',
        `SELECT public.tiene_capacidad('ingestar')`,
        'SELECT * FROM public.carreras_alcanzadas()',
        'SELECT * FROM public.dictados_alcanzados()',
        'SELECT * FROM public.comisiones_alcanzadas()',
        'SELECT * FROM public.dictados_visibles()',
        'SELECT * FROM public.carreras_visibles()',
        'SELECT * FROM public.alumnos_visibles()',
        `SELECT public.tiene_alcance('comision', gen_random_uuid())`,
        'SELECT * FROM public.perfiles_del_alcance()',
        'SELECT * FROM public.usuarios_sin_perfil()',
      ];
      expect(llamadas).toHaveLength(FUNCIONES.length);
      for (const sql of llamadas) {
        const error = await c.intentar(sql);
        expect(error?.codigo, sql).toBe(SQLSTATE.permisoDenegado);
      }
    });
  });

  it('las funciones de disparadores no son ejecutables por los roles del tablero', async () => {
    await como(db, usuarioDe('admin'), async (c) => {
      for (const firma of ['validar_alcance_ref()', 'proteger_ultimo_administrador()']) {
        expect(await c.valor<boolean>(`SELECT has_function_privilege('authenticated', $1::regprocedure, 'EXECUTE')`, [`public.${firma}`])).toBe(false);
        expect(await c.valor<boolean>(`SELECT has_function_privilege('anon', $1::regprocedure, 'EXECUTE')`, [`public.${firma}`])).toBe(false);
      }
    });
  });
});

describe('perfiles_del_alcance()', () => {
  const emails = async (c: Cliente): Promise<string[]> => {
    const filas = await c.query<{ user_id: string }>('SELECT user_id::text FROM public.perfiles_del_alcance()');
    const porId = new Map(CORREOS.map((email) => [ids.usuario(email), email]));
    return filas.map((f) => porId.get(f.user_id) ?? f.user_id).sort();
  };

  it('devuelve solo user_id, nombre y rol, nunca un email', async () => {
    await conRol('tutor', async (c) => {
      const columnas = await c.query<{ column_name: string }>(
        `SELECT a.attname AS column_name
           FROM pg_proc p CROSS JOIN LATERAL unnest(p.proargnames) WITH ORDINALITY AS a(attname, n)
          WHERE p.oid = 'public.perfiles_del_alcance()'::regprocedure AND p.proargmodes[a.n] = 't'
          ORDER BY a.n`,
      );
      expect(columnas.map((f) => f.column_name)).toEqual(['user_id', 'nombre', 'rol']);
    });
  });

  it('un tutor ve su perfil, el de administración y el de quienes comparten su comisión', async () => {
    // Autores posibles de su bitácora: nunca otro tutor, ni otra carrera, ni otro dictado.
    await conRol('tutor', async (c) => {
      expect(await emails(c)).toEqual(
        [
          'admin@example.edu',
          'coord.materia.prog3@example.edu',
          'coord.tup@example.edu',
          'inactivo@example.edu',
          'lectura@example.edu',
          'tutor.a3c1@example.edu',
        ].sort(),
      );
    });
  });

  it('un tutor no ve perfiles de otras carreras ni de otras comisiones', async () => {
    await conRol('tutor', async (c) => {
      const visibles = await emails(c);
      expect(visibles).not.toContain('tutor.a3c2@example.edu');
      expect(visibles).not.toContain('coord.otra@example.edu');
      expect(visibles).not.toContain('tutor.otra@example.edu');
      expect(visibles).not.toContain('coord.materia.prog1@example.edu');
    });
  });

  it('coordinación de carrera ve a los de su carrera y no a los de otra', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const visibles = await emails(c);
      expect(visibles).toHaveLength(27);
      expect(visibles).toContain('tutor.b4c3@example.edu');
      expect(visibles).not.toContain('coord.otra@example.edu');
      expect(visibles).not.toContain('tutor.otra@example.edu');
      expect(visibles).not.toContain('lectura.sin@example.edu');
    });
  });

  it('un administrador ve todos los perfiles, activos o no', async () => {
    await conRol('admin', async (c) => {
      expect(await c.valor<number>('SELECT count(*)::int FROM public.perfiles_del_alcance()')).toBe(30);
    });
  });

  it('un usuario de lectura sin alcances ve su propio perfil y el de administración', async () => {
    await conRol('lecturaSinAlcances', async (c) => {
      expect(await emails(c)).toEqual(['admin@example.edu', 'lectura.sin@example.edu']);
    });
  });

  it('sin perfil o con perfil inactivo no devuelve nada', async () => {
    for (const rol of ['sinPerfil', 'inactivo'] as const) {
      await conRol(rol, async (c) => {
        expect(await c.valor<number>('SELECT count(*)::int FROM public.perfiles_del_alcance()'), rol).toBe(0);
      });
    }
  });

  it('conserva el nombre de un autor que ya no está activo', async () => {
    await como(
      db,
      usuarioDe('tutor'),
      async (c) => {
        expect(await emails(c)).toContain('coord.tup@example.edu');
      },
      async (c) => {
        await c.query(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [usuarioDe('coordinacionCarrera')]);
      },
    );
  });

  it('el rol anon no puede ejecutarla', async () => {
    await como(db, null, async (c) => {
      expect((await c.intentar('SELECT * FROM public.perfiles_del_alcance()'))?.codigo).toBe(SQLSTATE.permisoDenegado);
    });
  });
});

describe('usuarios_sin_perfil()', () => {
  const invitar = async (c: Cliente): Promise<void> => {
    await c.query(
      `INSERT INTO auth.users (id, email, last_sign_in_at) VALUES ($1, 'invitada@example.edu', '2026-11-28T09:00:00Z')`,
      [ids.usuario('invitada@example.edu')],
    );
  };

  it('el administrador ve a los invitados sin perfil con su email y su último ingreso', async () => {
    await como(
      db,
      usuarioDe('admin'),
      async (c) => {
        const filas = await c.query<{ user_id: string; email: string; ultimo_ingreso: Date | null }>(
          'SELECT user_id::text, email, ultimo_ingreso FROM public.usuarios_sin_perfil() ORDER BY email',
        );
        expect(filas.map((f) => f.email)).toEqual(['invitada@example.edu', 'sin.perfil@example.edu']);
        const invitada = filas[0];
        expect(invitada?.user_id).toBe(ids.usuario('invitada@example.edu'));
        expect(invitada?.ultimo_ingreso?.toISOString()).toBe('2026-11-28T09:00:00.000Z');
        expect(filas[1]?.ultimo_ingreso).toBeNull();
      },
      invitar,
    );
  });

  it('un tutor, coordinación, lectura, sin perfil e inactivo reciben cero filas', async () => {
    for (const rol of ROLES_DE_PRUEBA.filter((r) => r !== 'admin')) {
      await como(db, usuarioDe(rol), async (c) => {
        expect(await c.valor<number>('SELECT count(*)::int FROM public.usuarios_sin_perfil()'), rol).toBe(0);
      }, invitar);
    }
  });

  it('un usuario con perfil deja de figurar en la lista', async () => {
    await como(
      db,
      usuarioDe('admin'),
      async (c) => {
        await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Invitada Ficticia', 'tutor')`, [ids.usuario('invitada@example.edu')]);
        const filas = await c.query<{ email: string }>('SELECT email FROM public.usuarios_sin_perfil()');
        expect(filas.map((f) => f.email)).toEqual(['sin.perfil@example.edu']);
      },
      invitar,
    );
  });

  it('el rol anon no puede ejecutarla', async () => {
    await como(db, null, async (c) => {
      expect((await c.intentar('SELECT * FROM public.usuarios_sin_perfil()'))?.codigo).toBe(SQLSTATE.permisoDenegado);
    });
  });
});
