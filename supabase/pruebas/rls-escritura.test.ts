/**
 * Spec seguridad-por-fila (escritura): catálogo, permisos de columna, hechos solo por funciones
 * definidoras, alertas sin escritura directa, bitácora de solo agregado y vistas guardadas.
 *
 * SQLSTATE 42501 cubre tanto «permission denied» (falta el privilegio) como «new row violates
 * row-level security policy» (la política rechaza la fila nueva). Un UPDATE o DELETE que la política
 * deja sin filas no falla: afecta cero filas.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, ids, SQLSTATE, type Cliente, type Db } from './arnes';
import { crearBaseDePrueba } from './fixture';
import { CAMPUS_HECHOS, MATERIA_HECHOS } from './hechos-minimos';
import { usuarioDe, type RolDePrueba } from './matriz';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
});

afterAll(async () => {
  await db.close();
});

const conRol = <T>(rol: RolDePrueba, fn: (c: Cliente) => Promise<T>, preparar?: (c: Cliente) => Promise<void>): Promise<T> =>
  como(db, usuarioDe(rol), fn, preparar);

const dictadoA = ids.dictado(MATERIA_HECHOS, CAMPUS_HECHOS);
const comisionA = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 1);
const comisionB = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 2);
const carreraTup = ids.carrera('TUP');
const carreraOtr = ids.carrera('OTR');
const dictadoOtr = ids.dictado('OTR1', 'sede-a');
const comisionOtr = ids.comision('OTR1', 'sede-a', 1);
const periodo = ids.periodo('2026-2C');
const campusB = ids.campus('sede-b');

const ROLES_DEL_TABLERO: RolDePrueba[] = ['admin', 'coordinacionCarrera', 'coordinacionMateria', 'tutor', 'lectura'];

async function permisoDenegado(c: Cliente, sql: string, params: unknown[] = []): Promise<void> {
  const error = await c.intentar(sql, params);
  expect(error, sql).not.toBeNull();
  expect(error?.codigo, sql).toBe(SQLSTATE.permisoDenegado);
}

describe('escritura de carrera, campus y periodo: solo el administrador', () => {
  const inserciones = [
    `INSERT INTO public.carrera (codigo, nombre) VALUES ('NUEVA', 'Carrera nueva')`,
    `INSERT INTO public.campus (alias, url, sede) VALUES ('sede-c', 'https://campus-c.example.edu', 'Sede C')`,
    `INSERT INTO public.periodo (codigo, nombre, inicio, fin) VALUES ('2027-1C', 'Periodo nuevo', '2027-03-01', '2027-07-01')`,
  ];

  it('el administrador inserta y actualiza', async () => {
    await conRol('admin', async (c) => {
      for (const sql of inserciones) expect(await c.intentar(sql), sql).toBeNull();
      expect(await c.afectadas(`UPDATE public.carrera SET nombre = 'Nuevo nombre' WHERE id = $1`, [carreraTup])).toBe(1);
      expect(await c.afectadas(`UPDATE public.campus SET sede = 'Nueva sede' WHERE alias = 'sede-a'`)).toBe(1);
      expect(await c.afectadas(`UPDATE public.periodo SET nombre = 'Otro nombre' WHERE codigo = '2026-2C'`)).toBe(1);
    });
  });

  it.each(['coordinacionCarrera', 'coordinacionMateria', 'tutor', 'lectura'] as const)(
    '%s no inserta ni actualiza',
    async (rol) => {
      await conRol(rol, async (c) => {
        for (const sql of inserciones) await permisoDenegado(c, sql);
        expect(await c.afectadas(`UPDATE public.carrera SET nombre = 'x'`)).toBe(0);
        expect(await c.afectadas(`UPDATE public.campus SET sede = 'x'`)).toBe(0);
        expect(await c.afectadas(`UPDATE public.periodo SET nombre = 'x'`)).toBe(0);
      });
    },
  );

  it('un usuario sin perfil o inactivo tampoco', async () => {
    for (const rol of ['sinPerfil', 'inactivo'] as const) {
      await conRol(rol, async (c) => {
        for (const sql of inserciones) await permisoDenegado(c, sql);
      });
    }
  });
});

describe('borrado denegado en todo el catálogo', () => {
  const TABLAS = ['carrera', 'campus', 'periodo', 'materia', 'dictado', 'comision', 'docente_comision', 'actividad'];

  it.each(ROLES_DEL_TABLERO)('%s no puede borrar', async (rol) => {
    await conRol(rol, async (c) => {
      for (const tabla of TABLAS) await permisoDenegado(c, `DELETE FROM public.${tabla}`);
    });
  });
});

describe('materia', () => {
  const insertar = (carrera: string, codigo: string): [string, unknown[]] => [
    `INSERT INTO public.materia (carrera_id, codigo, nombre, anio_plan) VALUES ($1, $2, 'Materia nueva', 2)`,
    [carrera, codigo],
  ];

  it('coordinación de carrera crea materias en su carrera y no en otra', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(await c.intentar(...insertar(carreraTup, 'PROG5'))).toBeNull();
      await permisoDenegado(c, ...insertar(carreraOtr, 'PROG5'));
    });
  });

  it('coordinación de materia, tutor y lectura no escriben catálogo', async () => {
    for (const rol of ['coordinacionMateria', 'tutor', 'lectura'] as const) {
      await conRol(rol, async (c) => {
        await permisoDenegado(c, ...insertar(carreraTup, 'PROG5'));
        expect(await c.afectadas(`UPDATE public.materia SET nombre = 'x'`), rol).toBe(0);
      });
    }
  });

  it('el administrador escribe en cualquier carrera', async () => {
    await conRol('admin', async (c) => {
      expect(await c.intentar(...insertar(carreraOtr, 'PROG5'))).toBeNull();
    });
  });

  it('coordinación de carrera actualiza el nombre de sus materias y no las de otra carrera', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(await c.afectadas(`UPDATE public.materia SET nombre = 'Nombre nuevo' WHERE carrera_id = $1`, [carreraTup])).toBe(4);
      expect(await c.afectadas(`UPDATE public.materia SET nombre = 'x' WHERE carrera_id = $1`, [carreraOtr])).toBe(0);
      // No puede mover una materia a otra carrera.
      await permisoDenegado(c, `UPDATE public.materia SET carrera_id = $1 WHERE carrera_id = $2`, [carreraOtr, carreraTup]);
    });
  });
});

describe('dictado', () => {
  const nuevo = (materia: string, curso: number): [string, unknown[]] => [
    `INSERT INTO public.dictado (materia_id, periodo_id, campus_id, moodle_course_id, nombre_curso)
     VALUES ($1, $2, $3, $4, 'Dictado nuevo')`,
    [materia, periodo, campusB, curso],
  ];

  it('coordinación de carrera crea un dictado de una materia de su carrera', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(await c.intentar(...nuevo(ids.materia('PROG3'), 9999))).toBeNull();
    });
  });

  it('el mismo usuario no puede crear un dictado de una materia de otra carrera', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const error = await c.intentar(...nuevo(ids.materia('OTR1', 'OTR'), 9998));
      expect(error?.codigo).toBe(SQLSTATE.permisoDenegado);
      expect(error?.mensaje).toMatch(/row-level security/);
    });
  });

  it('coordinación de materia y tutor no crean dictados', async () => {
    for (const rol of ['coordinacionMateria', 'tutor', 'lectura'] as const) {
      await conRol(rol, async (c) => {
        await permisoDenegado(c, ...nuevo(ids.materia('PROG3'), 9997));
      });
    }
  });

  it('solo reglas, umbrales y estado son actualizables; las demás columnas dan permiso denegado', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(
        await c.afectadas(
          `UPDATE public.dictado SET reglas = '{"version": 1}', umbrales = '{"riesgo_racha": 7}', estado = 'cerrado' WHERE id = $1`,
          [dictadoA],
        ),
      ).toBe(1);
      await permisoDenegado(c, `UPDATE public.dictado SET nombre_curso = 'Otro' WHERE id = $1`, [dictadoA]);
      await permisoDenegado(c, `UPDATE public.dictado SET moodle_course_id = 1 WHERE id = $1`, [dictadoA]);
      await permisoDenegado(c, `UPDATE public.dictado SET materia_id = $2 WHERE id = $1`, [dictadoA, ids.materia('PROG1')]);
      await permisoDenegado(c, `UPDATE public.dictado SET campus_id = $2 WHERE id = $1`, [dictadoA, campusB]);
    });
  });

  it('coordinación de materia, tutor y lectura no actualizan; coordinación de carrera no toca otra carrera', async () => {
    for (const rol of ['coordinacionMateria', 'tutor', 'lectura'] as const) {
      await conRol(rol, async (c) => {
        expect(await c.afectadas(`UPDATE public.dictado SET estado = 'cerrado'`), rol).toBe(0);
      });
    }
    await conRol('coordinacionCarrera', async (c) => {
      expect(await c.afectadas(`UPDATE public.dictado SET estado = 'cerrado' WHERE id = $1`, [dictadoOtr])).toBe(0);
    });
  });
});

describe('comisión', () => {
  it('coordinación de carrera crea y renombra comisiones de su carrera, no de otra', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(
        await c.intentar(`INSERT INTO public.comision (dictado_id, moodle_group_id, nombre) VALUES ($1, 99001, 'Comisión nueva')`, [dictadoA]),
      ).toBeNull();
      await permisoDenegado(c, `INSERT INTO public.comision (dictado_id, moodle_group_id, nombre) VALUES ($1, 99002, 'Ajena')`, [dictadoOtr]);
      expect(await c.afectadas(`UPDATE public.comision SET nombre = 'Renombrada', estado = 'cerrada' WHERE id = $1`, [comisionA])).toBe(1);
      expect(await c.afectadas(`UPDATE public.comision SET nombre = 'x' WHERE id = $1`, [comisionOtr])).toBe(0);
      await permisoDenegado(c, `UPDATE public.comision SET moodle_group_id = 1 WHERE id = $1`, [comisionA]);
      await permisoDenegado(c, `UPDATE public.comision SET dictado_id = $2 WHERE id = $1`, [comisionA, dictadoOtr]);
    });
  });

  it('un tutor no modifica comision.nombre: no se actualiza ninguna fila', async () => {
    await conRol('tutor', async (c) => {
      expect(await c.afectadas(`UPDATE public.comision SET nombre = 'Hackeada' WHERE id = $1`, [comisionA])).toBe(0);
      expect(await c.cuenta('public.comision', `nombre = 'Hackeada'`)).toBe(0);
    });
  });

  it('coordinación de materia no crea comisiones', async () => {
    await conRol('coordinacionMateria', async (c) => {
      await permisoDenegado(c, `INSERT INTO public.comision (dictado_id, moodle_group_id, nombre) VALUES ($1, 99003, 'x')`, [dictadoA]);
    });
  });
});

describe('actividad: coordinación solo clasifica', () => {
  const cmid = async (c: Cliente, dictado: string): Promise<string> =>
    c.valor<string>(`SELECT id::text FROM public.actividad WHERE dictado_id = $1 ORDER BY cmid LIMIT 1`, [dictado]);

  it('coordinación actualiza tipo e incluida de una actividad de su carrera', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const id = await cmid(c, dictadoA);
      expect(await c.afectadas(`UPDATE public.actividad SET tipo = 'tpi', incluida = true WHERE id = $1`, [id])).toBe(1);
      expect(
        await c.afectadas(
          `UPDATE public.actividad SET clave = 'tpi', obligatoria = true, aprobacion_min = 60, clasificada = true WHERE id = $1`,
          [id],
        ),
      ).toBe(1);
    });
  });

  it('aprobacion_etiquetas es editable', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const id = await cmid(c, dictadoA);
      expect(await c.afectadas(`UPDATE public.actividad SET aprobacion_etiquetas = '{Aprobado}' WHERE id = $1`, [id])).toBe(1);
      expect(await c.valor<string[]>(`SELECT aprobacion_etiquetas FROM public.actividad WHERE id = $1`, [id])).toEqual(['Aprobado']);
    });
  });

  it.each(['titulo', 'cmid', 'modulo', 'vence', 'nota_max', 'escala', 'visible', 'seccion'])(
    'la columna de origen %s da permiso denegado',
    async (columna) => {
      await conRol('coordinacionCarrera', async (c) => {
        const id = await cmid(c, dictadoA);
        const valor: Record<string, string> = {
          titulo: `'Otro título'`,
          cmid: '1',
          modulo: `'quiz'`,
          vence: 'now()',
          nota_max: '10',
          escala: `'{}'::jsonb`,
          visible: 'false',
          seccion: `'Otra'`,
        };
        await permisoDenegado(c, `UPDATE public.actividad SET ${columna} = ${valor[columna] ?? 'NULL'} WHERE id = $1`, [id]);
      });
    },
  );

  it('no puede mover la actividad a otro dictado', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const id = await cmid(c, dictadoA);
      await permisoDenegado(c, `UPDATE public.actividad SET dictado_id = $2 WHERE id = $1`, [id, dictadoOtr]);
    });
  });

  it('nadie inserta actividades desde el tablero, ni el administrador', async () => {
    for (const rol of ROLES_DEL_TABLERO) {
      await conRol(rol, async (c) => {
        await permisoDenegado(c, `INSERT INTO public.actividad (dictado_id, cmid, modulo, titulo) VALUES ($1, 990001, 'assign', 'x')`, [dictadoA]);
      });
    }
  });

  it('coordinación de materia, tutor y lectura no clasifican; tampoco la carrera ajena', async () => {
    for (const rol of ['coordinacionMateria', 'tutor', 'lectura'] as const) {
      await conRol(rol, async (c) => {
        expect(await c.afectadas(`UPDATE public.actividad SET tipo = 'tp' WHERE dictado_id = $1`, [dictadoA]), rol).toBe(0);
      });
    }
    await conRol('coordinacionCarrera', async (c) => {
      expect(await c.afectadas(`UPDATE public.actividad SET tipo = 'tp' WHERE dictado_id = $1`, [dictadoOtr])).toBe(0);
    });
  });

  it('la clave sigue siendo única por dictado al clasificar', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      await c.query(`UPDATE public.actividad SET clave = 'tp_u1' WHERE dictado_id = $1 AND cmid = (SELECT min(cmid) FROM public.actividad WHERE dictado_id = $1)`, [dictadoA]);
      const error = await c.intentar(
        `UPDATE public.actividad SET clave = 'tp_u1' WHERE dictado_id = $1 AND cmid = (SELECT max(cmid) FROM public.actividad WHERE dictado_id = $1)`,
        [dictadoA],
      );
      expect(error?.codigo).toBe(SQLSTATE.unicidad);
    });
  });
});

describe('hechos escritos solo por funciones definidoras', () => {
  const TABLAS_DE_HECHOS = [
    'alumno',
    'inscripcion',
    'resultado',
    'resultado_historial',
    'estado_alumno',
    'snapshot',
    'docente_comision',
    'indicador_comision',
    'indicador_dictado',
    'indicador_carrera',
  ];

  it.each(TABLAS_DE_HECHOS)('%s: ningún rol del tablero, ni admin, inserta, actualiza o borra', async (tabla) => {
    for (const rol of ROLES_DEL_TABLERO) {
      await conRol(rol, async (c) => {
        await permisoDenegado(c, `INSERT INTO public.${tabla} DEFAULT VALUES`);
        await permisoDenegado(c, `UPDATE public.${tabla} SET creado_en = now()`);
        await permisoDenegado(c, `DELETE FROM public.${tabla}`);
      });
    }
  });

  it('un administrador que inserta un resultado recibe permiso denegado', async () => {
    await conRol('admin', async (c) => {
      const error = await c.intentar(
        `INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, correccion, snapshot_id)
         SELECT i.id, a.id, i.comision_id, 'entregada', 'pendiente', s.id
           FROM public.inscripcion i, public.actividad a, public.snapshot s LIMIT 1`,
      );
      expect(error?.codigo).toBe(SQLSTATE.permisoDenegado);
      expect(error?.mensaje).toMatch(/permission denied for table resultado/);
    });
  });

  it('una función security definer propiedad del dueño sí escribe, aunque quien la invoca no pueda', async () => {
    await conRol(
      'tutor',
      async (c) => {
        await permisoDenegado(c, `INSERT INTO public.alumno (campus_id, moodle_user_id, apellido, nombres) VALUES ($1, 810001, 'x', 'x')`, [
          ids.campus(CAMPUS_HECHOS),
        ]);
        const antes = await c.cuenta('public.resultado');
        expect(await c.valor<number>('SELECT public.prueba_insertar_resultado()')).toBe(1);
        // El tutor ve la fila nueva de su comisión a través de la política de lectura.
        expect(await c.cuenta('public.resultado')).toBe(antes + 1);
        await c.cambiarA('dueno');
        expect(await c.cuenta('public.resultado', `entrega = 'sin_entrega'`)).toBe(1);
      },
      async (c) => {
        await c.exec(`
          CREATE FUNCTION public.prueba_insertar_resultado() RETURNS integer
          LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
            WITH nueva AS (
              INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, correccion, snapshot_id)
              SELECT i.id, a.id, i.comision_id, 'sin_entrega', 'pendiente', s.id
                FROM public.inscripcion i
                JOIN public.snapshot s ON s.comision_id = i.comision_id
                JOIN public.actividad a ON a.dictado_id = s.dictado_id
               WHERE i.comision_id = '${comisionA}'
                 AND NOT EXISTS (SELECT 1 FROM public.resultado r WHERE r.inscripcion_id = i.id AND r.actividad_id = a.id)
               LIMIT 1
              RETURNING 1)
            SELECT count(*)::int FROM nueva
          $$;
          GRANT EXECUTE ON FUNCTION public.prueba_insertar_resultado() TO authenticated;
        `);
      },
    );
  });

  it('una función nueva no queda ejecutable por anon ni authenticated sin un GRANT explícito', async () => {
    await conRol(
      'tutor',
      async (c) => {
        await permisoDenegado(c, 'SELECT public.prueba_sin_permiso()');
        await c.cambiarA(null);
        await permisoDenegado(c, 'SELECT public.prueba_sin_permiso()');
      },
      async (c) => {
        await c.exec(`CREATE FUNCTION public.prueba_sin_permiso() RETURNS integer LANGUAGE sql AS $$ SELECT 1 $$`);
      },
    );
  });

  it('una tabla nueva nace sin privilegios para anon y authenticated', async () => {
    await conRol(
      'admin',
      async (c) => {
        await permisoDenegado(c, 'SELECT * FROM public.prueba_tabla_nueva');
        await c.cambiarA(null);
        await permisoDenegado(c, 'SELECT * FROM public.prueba_tabla_nueva');
      },
      async (c) => {
        await c.exec(`CREATE TABLE public.prueba_tabla_nueva (x int)`);
      },
    );
  });

  it('una tabla nueva con RLS y sin políticas no devuelve filas aunque tenga GRANT', async () => {
    await conRol(
      'admin',
      async (c) => {
        expect(await c.cuenta('public.prueba_sin_politica')).toBe(0);
        await permisoDenegado(c, `INSERT INTO public.prueba_sin_politica VALUES (2)`);
      },
      async (c) => {
        await c.exec(`
          CREATE TABLE public.prueba_sin_politica (x int);
          INSERT INTO public.prueba_sin_politica VALUES (1);
          ALTER TABLE public.prueba_sin_politica ENABLE ROW LEVEL SECURITY;
          GRANT SELECT, INSERT ON public.prueba_sin_politica TO authenticated;
        `);
      },
    );
  });
});

describe('alerta: sin escritura directa de authenticated', () => {
  it('un coordinador con gestion_escribir no puede resolver una alerta con UPDATE y la alerta queda igual', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const error = await c.intentar(`UPDATE public.alerta SET estado = 'resuelta' WHERE ambito = 'comision'`);
      expect(error?.codigo).toBe(SQLSTATE.permisoDenegado);
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.alerta', `estado = 'abierta'`)).toBe(5);
    });
  });

  it.each(ROLES_DEL_TABLERO)('%s no inserta, actualiza ni borra alertas', async (rol) => {
    await conRol(rol, async (c) => {
      await permisoDenegado(
        c,
        `INSERT INTO public.alerta (clave, tipo, nivel, ambito, ambito_id) VALUES ('k', 'desercion', 'aviso', 'comision', $1)`,
        [comisionA],
      );
      await permisoDenegado(c, `UPDATE public.alerta SET responsable_id = NULL`);
      await permisoDenegado(c, `UPDATE public.alerta SET notas = 'x'`);
      await permisoDenegado(c, `UPDATE public.alerta SET estado = 'descartada'`);
      await permisoDenegado(c, `DELETE FROM public.alerta`);
    });
  });

  it('ningún privilegio de tabla ni de columna de escritura sobre alerta para los roles del tablero', async () => {
    await conRol('admin', async (c) => {
      for (const privilegio of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) {
        for (const rol of ['anon', 'authenticated']) {
          expect(
            await c.valor<boolean>(`SELECT has_table_privilege($1, 'public.alerta', $2)`, [rol, privilegio]),
            `${rol} ${privilegio}`,
          ).toBe(false);
        }
      }
      const columnas = await c.valor<number>(
        `SELECT count(*)::int FROM information_schema.columns c
          WHERE c.table_schema = 'public' AND c.table_name = 'alerta'
            AND (has_column_privilege('authenticated', 'public.alerta', c.column_name, 'INSERT')
              OR has_column_privilege('authenticated', 'public.alerta', c.column_name, 'UPDATE'))`,
      );
      expect(columnas).toBe(0);
    });
  });

  it('una función definidora sí puede gestionar alertas (como la del change 10)', async () => {
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        expect(await c.valor<number>(`SELECT public.prueba_gestionar_alerta($1::uuid)`, [comisionA])).toBe(1);
        expect(await c.valor<string>(`SELECT estado FROM public.alerta WHERE ambito_id = $1`, [comisionA])).toBe('en_revision');
      },
      async (c) => {
        await c.exec(`
          CREATE FUNCTION public.prueba_gestionar_alerta(p_ambito uuid) RETURNS integer
          LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
            WITH u AS (UPDATE public.alerta SET estado = 'en_revision' WHERE ambito_id = p_ambito
                       AND public.tiene_alcance(ambito, ambito_id) RETURNING 1)
            SELECT count(*)::int FROM u
          $$;
          GRANT EXECUTE ON FUNCTION public.prueba_gestionar_alerta(uuid) TO authenticated;
        `);
      },
    );
  });
});

describe('bitácora: de solo agregado', () => {
  const nota = (ambito: string, ambitoId: string, autor: string, extra = ''): [string, unknown[]] => [
    `INSERT INTO public.bitacora (ambito, ambito_id, texto, autor_id${extra === '' ? '' : ', automatica'})
     VALUES ($1, $2, 'Nota de prueba', $3${extra === '' ? '' : `, ${extra}`})`,
    [ambito, ambitoId, autor],
  ];

  it('coordinación de carrera inserta una nota sobre su comisión como autor propio; automatica queda falsa', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const autor = usuarioDe('coordinacionCarrera');
      expect(await c.intentar(...nota('comision', comisionA, autor))).toBeNull();
      expect(await c.cuenta('public.bitacora', `texto = 'Nota de prueba' AND NOT automatica`)).toBe(1);
    });
  });

  it('una entrada automática propia con alcance se acepta', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const autor = usuarioDe('coordinacionCarrera');
      expect(await c.intentar(...nota('carrera', carreraTup, autor, 'true'))).toBeNull();
      expect(await c.cuenta('public.bitacora', `automatica AND texto = 'Nota de prueba'`)).toBe(1);
    });
  });

  it('un tutor no inserta ni siquiera dentro de su alcance: no tiene gestion_escribir', async () => {
    await conRol('tutor', async (c) => {
      await permisoDenegado(c, ...nota('comision', comisionA, usuarioDe('tutor')));
      await permisoDenegado(c, ...nota('comision', comisionB, usuarioDe('tutor'), 'true'));
    });
  });

  it('lectura, sin perfil e inactivo no insertan', async () => {
    for (const rol of ['lectura', 'lecturaSinAlcances', 'sinPerfil', 'inactivo'] as const) {
      await conRol(rol, async (c) => {
        await permisoDenegado(c, ...nota('comision', comisionA, usuarioDe(rol)));
      });
    }
  });

  it('el autor falsificado se rechaza', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      await permisoDenegado(c, ...nota('comision', comisionA, usuarioDe('admin')));
    });
  });

  it('un ámbito fuera del alcance o inexistente se rechaza', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const autor = usuarioDe('coordinacionCarrera');
      await permisoDenegado(c, ...nota('comision', comisionOtr, autor));
      await permisoDenegado(c, ...nota('carrera', carreraOtr, autor));
      await permisoDenegado(c, ...nota('dictado', ids.comision('PROG3', 'sede-a', 1), autor));
    });
    await conRol('admin', async (c) => {
      await permisoDenegado(c, ...nota('comision', ids.dictado('PROG1', 'sede-a'), usuarioDe('admin')));
    });
  });

  it('coordinación de materia escribe en su dictado y no en la carrera', async () => {
    await conRol('coordinacionMateria', async (c) => {
      const autor = usuarioDe('coordinacionMateria');
      expect(await c.intentar(...nota('dictado', dictadoA, autor))).toBeNull();
      await permisoDenegado(c, ...nota('carrera', carreraTup, autor));
    });
  });

  it('el administrador escribe en cualquier ámbito', async () => {
    await conRol('admin', async (c) => {
      const autor = usuarioDe('admin');
      expect(await c.intentar(...nota('comision', comisionOtr, autor))).toBeNull();
      expect(await c.intentar(...nota('carrera', carreraOtr, autor, 'true'))).toBeNull();
    });
  });

  it('una nota puede citar una alerta que el autor ve, pero no una que no ve', async () => {
    await conRol('coordinacionMateria', async (c) => {
      const autor = usuarioDe('coordinacionMateria');
      const visible = await c.valor<string>(`SELECT id::text FROM public.alerta WHERE ambito = 'dictado'`);
      expect(
        await c.intentar(`INSERT INTO public.bitacora (ambito, ambito_id, texto, autor_id, alerta_id) VALUES ('dictado', $1, 'Sobre la alerta', $2, $3)`, [
          dictadoA,
          autor,
          visible,
        ]),
      ).toBeNull();
      await c.cambiarA('dueno');
      const ajena = await c.valor<string>(`SELECT id::text FROM public.alerta WHERE ambito = 'carrera' AND ambito_id = $1`, [carreraTup]);
      await c.cambiarA(usuarioDe('coordinacionMateria'));
      await permisoDenegado(
        c,
        `INSERT INTO public.bitacora (ambito, ambito_id, texto, autor_id, alerta_id) VALUES ('dictado', $1, 'Cita ajena', $2, $3)`,
        [dictadoA, autor, ajena],
      );
    });
  });

  it('las columnas de control (id, creado_en) no se pueden fijar al insertar', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      await permisoDenegado(
        c,
        `INSERT INTO public.bitacora (id, ambito, ambito_id, texto, autor_id) VALUES (gen_random_uuid(), 'comision', $1, 'x', $2)`,
        [comisionA, usuarioDe('coordinacionCarrera')],
      );
    });
  });

  it.each(ROLES_DEL_TABLERO)('%s no actualiza ni borra notas', async (rol) => {
    await conRol(rol, async (c) => {
      await permisoDenegado(c, `UPDATE public.bitacora SET texto = 'Reescrita'`);
      await permisoDenegado(c, `DELETE FROM public.bitacora`);
    });
  });
});

describe('vistas guardadas', () => {
  const nueva = (usuario: string, compartida = false): [string, unknown[]] => [
    `INSERT INTO public.vista_guardada (usuario_id, nombre, definicion, compartida) VALUES ($1, 'Mi vista', '{"filtros": {}}', $2)`,
    [usuario, compartida],
  ];

  it('cualquier perfil activo crea, modifica y borra las propias', async () => {
    for (const rol of ['admin', 'coordinacionCarrera', 'tutor', 'lecturaSinAlcances'] as const) {
      await conRol(rol, async (c) => {
        expect(await c.intentar(...nueva(usuarioDe(rol))), rol).toBeNull();
        expect(await c.afectadas(`UPDATE public.vista_guardada SET nombre = 'Renombrada' WHERE nombre = 'Mi vista'`), rol).toBe(1);
        expect(await c.afectadas(`DELETE FROM public.vista_guardada WHERE nombre = 'Renombrada'`), rol).toBe(1);
      });
    }
  });

  it('una vista que el coordinador marca como compartida aparece en el listado de un tutor', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      expect(await c.afectadas(`UPDATE public.vista_guardada SET compartida = true WHERE nombre = 'Vista privada de coordinación'`)).toBe(1);
      await c.cambiarA(usuarioDe('tutor'));
      const nombres = (await c.query<{ nombre: string }>('SELECT nombre FROM public.vista_guardada ORDER BY nombre')).map((f) => f.nombre);
      expect(nombres).toContain('Vista privada de coordinación');
    });
  });

  it('un tutor no modifica ni borra la vista compartida de otro usuario', async () => {
    await conRol('tutor', async (c) => {
      expect(await c.cuenta('public.vista_guardada', `nombre = 'Vista compartida de coordinación'`)).toBe(1);
      expect(await c.afectadas(`UPDATE public.vista_guardada SET nombre = 'Hackeada' WHERE nombre = 'Vista compartida de coordinación'`)).toBe(0);
      expect(await c.afectadas(`DELETE FROM public.vista_guardada WHERE nombre = 'Vista compartida de coordinación'`)).toBe(0);
      expect(await c.afectadas(`UPDATE public.vista_guardada SET compartida = false WHERE nombre = 'Vista compartida de coordinación'`)).toBe(0);
    });
  });

  it('no se puede crear una vista a nombre de otro ni traspasar una propia', async () => {
    await conRol('tutor', async (c) => {
      await permisoDenegado(c, ...nueva(usuarioDe('coordinacionCarrera')));
      await permisoDenegado(c, `UPDATE public.vista_guardada SET usuario_id = $1 WHERE nombre = 'Vista privada de un tutor'`, [usuarioDe('admin')]);
    });
  });

  it('sin perfil o con perfil inactivo no se crean vistas', async () => {
    for (const rol of ['sinPerfil', 'inactivo'] as const) {
      await conRol(rol, async (c) => {
        await permisoDenegado(c, ...nueva(usuarioDe(rol)));
      });
    }
  });
});
