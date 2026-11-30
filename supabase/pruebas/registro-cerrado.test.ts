/**
 * Specs registro-cerrado y roles-y-alcances (perfil, alcance y matriz de capacidades): sin
 * autoservicio de perfiles, sin perfil no se ve nada, administración de usuarios, último
 * administrador, cascadas y `config.toml`.
 */

import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, comoDueno, ids, SQLSTATE, type Cliente, type Db } from './arnes';
import { crearBaseDePrueba } from './fixture';
import { MATERIA_HECHOS, CAMPUS_HECHOS } from './hechos-minimos';
import { MATRIZ_DE_LECTURA, usuarioDe, type RolDePrueba } from './matriz';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
});

afterAll(async () => {
  await db.close();
});

const conRol = <T>(rol: RolDePrueba, fn: (c: Cliente) => Promise<T>, preparar?: (c: Cliente) => Promise<void>): Promise<T> =>
  como(db, usuarioDe(rol), fn, preparar);

const comisionA = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 1);
const TABLAS = Object.keys(MATRIZ_DE_LECTURA);

describe('sin autoservicio de perfiles', () => {
  it('un usuario nuevo en auth.users no genera perfil ni alcance', async () => {
    await comoDueno(db, async (c) => {
      const perfiles = await c.cuenta('public.perfil');
      const alcances = await c.cuenta('public.alcance');
      await c.query(`INSERT INTO auth.users (id, email) VALUES (gen_random_uuid(), 'nuevo@example.edu')`);
      expect(await c.cuenta('public.perfil')).toBe(perfiles);
      expect(await c.cuenta('public.alcance')).toBe(alcances);
    });
  });

  it('no hay disparadores sobre auth.users', async () => {
    const disparadores = await comoDueno(db, (c) =>
      c.cuenta(
        'pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace',
        `n.nspname = 'auth' AND c.relname = 'users' AND NOT t.tgisinternal`,
      ),
    );
    expect(disparadores).toBe(0);
  });

  it('un tutor no puede insertarse un perfil de administrador', async () => {
    await conRol('tutor', async (c) => {
      const error = await c.intentar(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Yo', 'admin')`, [usuarioDe('tutor')]);
      expect(error?.codigo).toBe(SQLSTATE.permisoDenegado);
    });
  });

  it('un usuario sin perfil no puede crearse uno ni asignarse alcances', async () => {
    await conRol('sinPerfil', async (c) => {
      const miId = usuarioDe('sinPerfil');
      expect((await c.intentar(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Yo', 'admin')`, [miId]))?.codigo).toBe(
        SQLSTATE.permisoDenegado,
      );
      expect(
        (await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'carrera', $2)`, [miId, ids.carrera('TUP')]))?.codigo,
      ).toBe(SQLSTATE.permisoDenegado);
    });
  });

  it('un tutor no puede asignarse un alcance ni ampliar el de otro', async () => {
    await conRol('tutor', async (c) => {
      const error = await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'carrera', $2)`, [
        usuarioDe('tutor'),
        ids.carrera('TUP'),
      ]);
      expect(error?.codigo).toBe(SQLSTATE.permisoDenegado);
      expect(await c.afectadas(`UPDATE public.alcance SET tipo = 'carrera', ref_id = $1`, [ids.carrera('TUP')])).toBe(0);
      expect(await c.afectadas(`DELETE FROM public.alcance`)).toBe(0);
    });
  });

  it('las demás capacidades de coordinación no incluyen administrar usuarios', async () => {
    for (const rol of ['coordinacionCarrera', 'coordinacionMateria', 'lectura'] as const) {
      await conRol(rol, async (c) => {
        const error = await c.intentar(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Otro', 'tutor')`, [usuarioDe('sinPerfil')]);
        expect(error?.codigo, rol).toBe(SQLSTATE.permisoDenegado);
      });
    }
  });
});

describe('un usuario sin perfil activo no ve nada', () => {
  it('cuenta cero filas en todas las tablas del modelo, incluidas campus, periodo y rol_capacidad', async () => {
    await conRol('sinPerfil', async (c) => {
      for (const tabla of TABLAS) expect(await c.cuenta(`public.${tabla}`), tabla).toBe(0);
    });
  });

  it('un perfil inactivo ve solo su fila de perfil y sus alcances', async () => {
    await conRol('inactivo', async (c) => {
      for (const tabla of TABLAS.filter((t) => t !== 'perfil' && t !== 'alcance')) {
        expect(await c.cuenta(`public.${tabla}`), tabla).toBe(0);
      }
      const perfiles = await c.query<{ user_id: string; activo: boolean }>('SELECT user_id::text, activo FROM public.perfil');
      expect(perfiles).toEqual([{ user_id: usuarioDe('inactivo'), activo: false }]);
      const alcances = await c.query<{ tipo: string; ref_id: string }>('SELECT tipo, ref_id::text FROM public.alcance');
      expect(alcances).toEqual([{ tipo: 'comision', ref_id: comisionA }]);
    });
  });

  it('un usuario con perfil lee su propia fila y ninguna otra', async () => {
    for (const rol of ['tutor', 'coordinacionCarrera', 'coordinacionMateria', 'lectura', 'lecturaSinAlcances'] as const) {
      await conRol(rol, async (c) => {
        const perfiles = await c.query<{ user_id: string }>('SELECT user_id::text FROM public.perfil');
        expect(perfiles, rol).toEqual([{ user_id: usuarioDe(rol) }]);
        expect(await c.cuenta('public.alcance', `user_id <> '${usuarioDe(rol)}'`), rol).toBe(0);
      });
    }
  });

  it('desactivar el perfil de un tutor lo deja sin ver ninguna fila de datos', async () => {
    await como(
      db,
      usuarioDe('tutor'),
      async (c) => {
        for (const tabla of TABLAS.filter((t) => t !== 'perfil' && t !== 'alcance')) {
          expect(await c.cuenta(`public.${tabla}`), tabla).toBe(0);
        }
      },
      async (c) => {
        await c.query(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [usuarioDe('tutor')]);
      },
    );
  });

  it('el registro abierto por error no da acceso: una cuenta recién creada no ve datos', async () => {
    const nuevo = ids.usuario('registro.abierto@example.edu');
    await como(
      db,
      nuevo,
      async (c) => {
        for (const tabla of TABLAS) expect(await c.cuenta(`public.${tabla}`), tabla).toBe(0);
      },
      async (c) => {
        await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'registro.abierto@example.edu')`, [nuevo]);
      },
    );
  });
});

describe('escalada por actualización de perfil', () => {
  it('un tutor no puede cambiar su propio rol ni reactivarse: no se modifica ninguna fila', async () => {
    await conRol('tutor', async (c) => {
      expect(await c.afectadas(`UPDATE public.perfil SET rol = 'admin' WHERE user_id = $1`, [usuarioDe('tutor')])).toBe(0);
      expect(await c.afectadas(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [usuarioDe('tutor')])).toBe(0);
      expect(await c.afectadas(`UPDATE public.perfil SET nombre = 'Otro' WHERE user_id = $1`, [usuarioDe('tutor')])).toBe(0);
      expect(await c.afectadas(`DELETE FROM public.perfil WHERE user_id = $1`, [usuarioDe('tutor')])).toBe(0);
      expect(await c.valor<string>(`SELECT rol FROM public.perfil WHERE user_id = $1`, [usuarioDe('tutor')])).toBe('tutor');
    });
  });

  it('un perfil inactivo no puede reactivarse', async () => {
    await conRol('inactivo', async (c) => {
      expect(await c.afectadas(`UPDATE public.perfil SET activo = true WHERE user_id = $1`, [usuarioDe('inactivo')])).toBe(0);
      expect(await c.valor<boolean>(`SELECT activo FROM public.perfil WHERE user_id = $1`, [usuarioDe('inactivo')])).toBe(false);
    });
  });

  it('no se puede cambiar la identidad de un perfil: user_id no es actualizable', async () => {
    await conRol('admin', async (c) => {
      const error = await c.intentar(`UPDATE public.perfil SET user_id = $2 WHERE user_id = $1`, [usuarioDe('tutor'), usuarioDe('sinPerfil')]);
      expect(error?.codigo).toBe(SQLSTATE.permisoDenegado);
    });
  });
});

describe('administración de usuarios', () => {
  it('el administrador lee todos los perfiles y alcances', async () => {
    await conRol('admin', async (c) => {
      expect(await c.cuenta('public.perfil')).toBe(30);
      expect(await c.cuenta('public.alcance')).toBe(32);
    });
  });

  it('el administrador crea un perfil, le asigna un alcance de comisión y el tutor lo ve en su siguiente consulta', async () => {
    const invitado = ids.usuario('sin.perfil@example.edu');
    await conRol('admin', async (c) => {
      expect(
        await c.intentar(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Tutor nuevo Ficticio', 'tutor')`, [invitado]),
      ).toBeNull();
      await c.cambiarA(invitado);
      expect(await c.cuenta('public.comision')).toBe(0);
      await c.cambiarA(usuarioDe('admin'));
      expect(await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'comision', $2)`, [invitado, comisionA])).toBeNull();
      await c.cambiarA(invitado);
      expect(await c.cuenta('public.comision')).toBe(1);
      expect(await c.cuenta('public.resultado')).toBe(9);
    });
  });

  it('el administrador cambia el rol, desactiva y borra perfiles y alcances de otros', async () => {
    await conRol('admin', async (c) => {
      expect(await c.afectadas(`UPDATE public.perfil SET rol = 'lectura' WHERE user_id = $1`, [usuarioDe('tutor')])).toBe(1);
      expect(await c.afectadas(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [usuarioDe('coordinacionMateria')])).toBe(1);
      expect(await c.afectadas(`DELETE FROM public.alcance WHERE user_id = $1`, [usuarioDe('coordinacionMateria')])).toBe(2);
      expect(await c.afectadas(`UPDATE public.alcance SET ref_id = $2 WHERE user_id = $1`, [usuarioDe('tutor'), ids.comision('PROG3', 'sede-a', 2)])).toBe(1);
      expect(await c.afectadas(`DELETE FROM public.perfil WHERE user_id = $1`, [ids.usuario('lectura.sin@example.edu')])).toBe(1);
    });
  });

  it('con perfil de lectura o coordinación nadie más administra usuarios', async () => {
    for (const rol of ['coordinacionCarrera', 'coordinacionMateria', 'tutor', 'lectura'] as const) {
      await conRol(rol, async (c) => {
        expect(await c.afectadas(`UPDATE public.perfil SET activo = false WHERE user_id <> $1`, [usuarioDe(rol)]), rol).toBe(0);
        expect(await c.afectadas(`DELETE FROM public.alcance WHERE user_id <> $1`, [usuarioDe(rol)]), rol).toBe(0);
      });
    }
  });
});

describe('último administrador', () => {
  const MENSAJE = /Debe quedar al menos un administrador activo/;

  it('el único administrador activo no puede desactivarse', async () => {
    await conRol('admin', async (c) => {
      const error = await c.intentar(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [usuarioDe('admin')]);
      expect(error?.mensaje).toMatch(MENSAJE);
      expect(await c.valor<boolean>(`SELECT activo FROM public.perfil WHERE user_id = $1`, [usuarioDe('admin')])).toBe(true);
    });
  });

  it('ni cambiarse el rol, ni borrar su perfil, ni borrar su usuario de autenticación', async () => {
    await conRol('admin', async (c) => {
      expect((await c.intentar(`UPDATE public.perfil SET rol = 'lectura' WHERE user_id = $1`, [usuarioDe('admin')]))?.mensaje).toMatch(MENSAJE);
      expect((await c.intentar(`DELETE FROM public.perfil WHERE user_id = $1`, [usuarioDe('admin')]))?.mensaje).toMatch(MENSAJE);
      await c.cambiarA('dueno');
      expect((await c.intentar(`DELETE FROM auth.users WHERE id = $1`, [usuarioDe('admin')]))?.mensaje).toMatch(MENSAJE);
    });
  });

  it('un administrador inactivo no cuenta como respaldo', async () => {
    await conRol(
      'admin',
      async (c) => {
        expect((await c.intentar(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [usuarioDe('admin')]))?.mensaje).toMatch(MENSAJE);
      },
      async (c) => {
        await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'admin.dos@example.edu')`, [ids.usuario('admin.dos@example.edu')]);
        await c.query(`INSERT INTO public.perfil (user_id, nombre, rol, activo) VALUES ($1, 'Admin dos Ficticio', 'admin', false)`, [
          ids.usuario('admin.dos@example.edu'),
        ]);
      },
    );
  });

  it('con otro administrador activo puede desactivarse, bajar de rol o borrarse', async () => {
    const segundo = ids.usuario('admin.dos@example.edu');
    const preparar = async (c: Cliente): Promise<void> => {
      await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'admin.dos@example.edu')`, [segundo]);
      await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Admin dos Ficticio', 'admin')`, [segundo]);
    };
    await conRol('admin', async (c) => {
      expect(await c.afectadas(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [usuarioDe('admin')])).toBe(1);
    }, preparar);
    await conRol('admin', async (c) => {
      expect(await c.afectadas(`UPDATE public.perfil SET rol = 'lectura' WHERE user_id = $1`, [usuarioDe('admin')])).toBe(1);
    }, preparar);
    await conRol('admin', async (c) => {
      expect(await c.afectadas(`DELETE FROM public.perfil WHERE user_id = $1`, [usuarioDe('admin')])).toBe(1);
    }, preparar);
  });

  it('el segundo administrador queda protegido cuando el primero ya no está', async () => {
    const segundo = ids.usuario('admin.dos@example.edu');
    await conRol(
      'admin',
      async (c) => {
        await c.query(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [usuarioDe('admin')]);
        await c.cambiarA(segundo);
        expect((await c.intentar(`UPDATE public.perfil SET activo = false WHERE user_id = $1`, [segundo]))?.mensaje).toMatch(MENSAJE);
      },
      async (c) => {
        await c.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'admin.dos@example.edu')`, [segundo]);
        await c.query(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Admin dos Ficticio', 'admin')`, [segundo]);
      },
    );
  });
});

describe('perfil y alcance: dominios y cascadas', () => {
  it('un rol inexistente se rechaza por restricción de dominio', async () => {
    await comoDueno(db, async (c) => {
      const error = await c.intentar(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES ($1, 'Director', 'director')`, [usuarioDe('sinPerfil')]);
      expect(error?.codigo).toBe(SQLSTATE.restriccionCheck);
    });
  });

  it('un perfil necesita un usuario de auth.users', async () => {
    await comoDueno(db, async (c) => {
      const error = await c.intentar(`INSERT INTO public.perfil (user_id, nombre, rol) VALUES (gen_random_uuid(), 'Fantasma', 'tutor')`);
      expect(error?.codigo).toBe(SQLSTATE.claveForanea);
    });
  });

  it('un alcance con tipo inexistente o referencia inexistente se rechaza', async () => {
    await comoDueno(db, async (c) => {
      const usuario = usuarioDe('lecturaSinAlcances');
      for (const tipo of ['carrera', 'dictado', 'comision']) {
        const error = await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, $2, gen_random_uuid())`, [usuario, tipo]);
        expect(error?.codigo, tipo).toBe(SQLSTATE.claveForanea);
      }
      // El disparador de referencia corre antes que el CHECK de dominio: cualquiera de los dos rechaza.
      const tipoInvalido = await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'materia', $2)`, [usuario, ids.materia('PROG1')]);
      expect([SQLSTATE.restriccionCheck, SQLSTATE.claveForanea]).toContain(tipoInvalido?.codigo);
    });
  });

  it('un alcance de tipo comisión cuyo ref_id es un dictado se rechaza', async () => {
    await comoDueno(db, async (c) => {
      const error = await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'comision', $2)`, [
        usuarioDe('lecturaSinAlcances'),
        ids.dictado('PROG1', 'sede-a'),
      ]);
      expect(error?.codigo).toBe(SQLSTATE.claveForanea);
    });
  });

  it('el alcance de cada tipo con una referencia existente se acepta; actualizarlo a una inexistente no', async () => {
    await comoDueno(db, async (c) => {
      const usuario = usuarioDe('lecturaSinAlcances');
      expect(await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'carrera', $2)`, [usuario, ids.carrera('TUP')])).toBeNull();
      expect(await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'dictado', $2)`, [usuario, ids.dictado('PROG1', 'sede-a')])).toBeNull();
      expect(await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'comision', $2)`, [usuario, comisionA])).toBeNull();
      const error = await c.intentar(`UPDATE public.alcance SET ref_id = gen_random_uuid() WHERE user_id = $1 AND tipo = 'dictado'`, [usuario]);
      expect(error?.codigo).toBe(SQLSTATE.claveForanea);
    });
  });

  it('la terna usuario, tipo y referencia es única', async () => {
    await comoDueno(db, async (c) => {
      const error = await c.intentar(`INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, 'comision', $2)`, [usuarioDe('tutor'), comisionA]);
      expect(error?.codigo).toBe(SQLSTATE.unicidad);
    });
  });

  it('al borrar el usuario de autenticación se eliminan en cascada su perfil y sus alcances', async () => {
    await comoDueno(db, async (c) => {
      const usuario = usuarioDe('tutor');
      expect(await c.cuenta('public.perfil', `user_id = '${usuario}'`)).toBe(1);
      expect(await c.cuenta('public.alcance', `user_id = '${usuario}'`)).toBe(1);
      await c.query(`DELETE FROM auth.users WHERE id = $1`, [usuario]);
      expect(await c.cuenta('public.perfil', `user_id = '${usuario}'`)).toBe(0);
      expect(await c.cuenta('public.alcance', `user_id = '${usuario}'`)).toBe(0);
      // Las vistas guardadas del usuario también se van; los hechos y el catálogo no.
      expect(await c.cuenta('public.vista_guardada', `usuario_id = '${usuario}'`)).toBe(0);
      expect(await c.cuenta('public.resultado')).toBe(18);
    });
  });

  it('borrar un usuario que escribió en la bitácora se rechaza: el perfil se desactiva, no se borra', async () => {
    await comoDueno(db, async (c) => {
      const error = await c.intentar(`DELETE FROM auth.users WHERE id = $1`, [usuarioDe('coordinacionCarrera')]);
      expect(error?.codigo).toBe(SQLSTATE.restriccionBorrado);
    });
  });

  it('borrar el usuario que subió un snapshot deja el snapshot con subido_por nulo', async () => {
    await comoDueno(db, async (c) => {
      await c.query(`DELETE FROM auth.users WHERE id = $1`, [ids.usuario('tutor.a3c2@example.edu')]);
      expect(await c.cuenta('public.snapshot', `comision_id = '${ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 2)}' AND subido_por IS NULL`)).toBe(1);
    });
  });
});

describe('matriz de capacidades inmodificable desde el tablero', () => {
  it('rol_capacidad tiene la matriz de la spec', async () => {
    const filas = await comoDueno(db, (c) => c.query<{ rol: string; capacidad: string }>('SELECT rol, capacidad FROM public.rol_capacidad ORDER BY rol, capacidad'));
    expect(filas.map((f) => `${f.rol}:${f.capacidad}`)).toEqual([
      'admin:catalogo_escribir',
      'admin:gestion_escribir',
      'admin:ingestar',
      'admin:usuarios_administrar',
      'coordinacion_carrera:catalogo_escribir',
      'coordinacion_carrera:gestion_escribir',
      'coordinacion_carrera:ingestar',
      'coordinacion_materia:gestion_escribir',
      'coordinacion_materia:ingestar',
      'tutor:ingestar',
    ]);
  });

  it.each(['admin', 'coordinacionCarrera', 'tutor', 'lectura'] as const)('%s no puede modificarla', async (rol) => {
    await conRol(rol, async (c) => {
      const error = await c.intentar(`INSERT INTO public.rol_capacidad (rol, capacidad) VALUES ('tutor', 'usuarios_administrar')`);
      expect(error?.codigo).toBe(SQLSTATE.permisoDenegado);
      expect((await c.intentar(`UPDATE public.rol_capacidad SET capacidad = 'ingestar'`))?.codigo).toBe(SQLSTATE.permisoDenegado);
      expect((await c.intentar(`DELETE FROM public.rol_capacidad`))?.codigo).toBe(SQLSTATE.permisoDenegado);
    });
  });

  it('solo las filas de la matriz son válidas: un rol o capacidad inventados se rechazan', async () => {
    await comoDueno(db, async (c) => {
      expect((await c.intentar(`INSERT INTO public.rol_capacidad (rol, capacidad) VALUES ('director', 'ingestar')`))?.codigo).toBe(SQLSTATE.restriccionCheck);
      expect((await c.intentar(`INSERT INTO public.rol_capacidad (rol, capacidad) VALUES ('tutor', 'volar')`))?.codigo).toBe(SQLSTATE.restriccionCheck);
    });
  });
});

describe('registro deshabilitado en el proyecto', () => {
  it('supabase/config.toml declara enable_signup = false en [auth]', () => {
    const texto = readFileSync(new URL('../config.toml', import.meta.url), 'utf8');
    const lineas = texto.split('\n').map((l) => l.trim());
    const inicio = lineas.indexOf('[auth]');
    expect(inicio).toBeGreaterThanOrEqual(0);
    const siguiente = lineas.findIndex((l, i) => i > inicio && l.startsWith('['));
    const seccion = lineas.slice(inicio + 1, siguiente === -1 ? undefined : siguiente);
    expect(seccion).toContain('enable_signup = false');
  });

  it('config.toml no contiene secretos ni direcciones reales', () => {
    const texto = readFileSync(new URL('../config.toml', import.meta.url), 'utf8');
    expect(texto).not.toMatch(/service_role|anon_key|secret|password|https?:\/\//i);
  });
});
