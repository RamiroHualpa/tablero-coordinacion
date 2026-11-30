/**
 * Change 7: gestión humana de las alertas (`gestionar_alerta` y `gestionar_alertas`): permisos,
 * alcance, transiciones, responsable, bitácora automática y humana, atomicidad y lote.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, ids, SQLSTATE, uuidDeterminista, type Cliente, type Db } from './arnes';
import { crearBaseDePrueba } from './fixture';
import { usuarioDe, type RolDePrueba } from './matriz';
import { insertarUsuario } from './catalogo';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
}, 90_000);

afterAll(async () => {
  await db.close();
});

const COMISION_A = ids.comision('PROG3', 'sede-a', 1);
const COMISION_B = ids.comision('PROG3', 'sede-a', 2);
const DICTADO = ids.dictado('PROG3', 'sede-a');
const CARRERA = ids.carrera('TUP');
const CARRERA_AJENA = ids.carrera('OTR');
const TUTOR = ids.usuario('tutor.a3c1@example.edu');
const ADMIN = ids.usuario('admin@example.edu');

interface Respuesta {
  ok: boolean;
  codigo?: string;
  alerta?: Record<string, unknown> | string;
  alertas?: Record<string, unknown>[];
}

interface Semilla {
  id: string;
  clave: string;
  ambito: 'comision' | 'dictado' | 'carrera';
  ambitoId: string;
  estado: string;
  nivel?: string;
  responsable?: string | null;
  notas?: string | null;
}

/** Prepara (como dueño) alertas con identificadores deterministas por clave. */
function sembrar(...alertas: Semilla[]): (c: Cliente) => Promise<void> {
  return async (c) => {
    for (const a of alertas) {
      await c.query(
        `INSERT INTO public.alerta (id, clave, tipo, nivel, ambito, ambito_id, valor, umbral, estado, responsable_id, notas, cerrada_en, cerrada_automaticamente)
         VALUES ($1, $2, 'desercion', $3, $4, $5, 0.12, 0.1, $6, $7, $8, CASE WHEN $6 IN ('resuelta', 'descartada') THEN now() END, $6 = 'resuelta')`,
        [a.id, a.clave, a.nivel ?? 'aviso', a.ambito, a.ambitoId, a.estado, a.responsable ?? null, a.notas ?? null],
      );
    }
  };
}

const alerta = (clave: string, estado: string, extra: Partial<Semilla> = {}): Semilla => ({
  id: uuidDeterminista(`gestion/${clave}/${estado}`),
  clave,
  ambito: 'comision',
  ambitoId: COMISION_A,
  estado,
  ...extra,
});

const conRol = <T>(rol: RolDePrueba, fn: (c: Cliente) => Promise<T>, preparar?: (c: Cliente) => Promise<void>): Promise<T> =>
  como(db, usuarioDe(rol), fn, preparar);

function gestionar(c: Cliente, id: string, cambios: unknown, nota: string | null = null): Promise<Respuesta> {
  return c.valor<Respuesta>('SELECT public.gestionar_alerta($1::uuid, $2::jsonb, $3)', [id, JSON.stringify(cambios), nota]);
}

function gestionarLote(c: Cliente, idsAlertas: string[], cambios: unknown, nota: string | null = null): Promise<Respuesta> {
  return c.valor<Respuesta>('SELECT public.gestionar_alertas($1::uuid[], $2::jsonb, $3)', [idsAlertas, JSON.stringify(cambios), nota]);
}

interface FilaAlerta {
  estado: string;
  responsable_id: string | null;
  notas: string | null;
  cerrada_en: string | null;
  cerrada_automaticamente: boolean;
}

/** Lee una alerta con privilegios de dueño y vuelve a la identidad anterior. */
async function leer(c: Cliente, id: string, usuario: string): Promise<FilaAlerta> {
  await c.cambiarA('dueno');
  try {
    const [fila] = await c.query<FilaAlerta>(
      `SELECT estado, responsable_id::text, notas, cerrada_en::text, cerrada_automaticamente FROM public.alerta WHERE id = $1`,
      [id],
    );
    if (fila === undefined) throw new Error('alerta inexistente');
    return fila;
  } finally {
    await c.cambiarA(usuario);
  }
}

interface FilaBitacora {
  ambito: string;
  ambito_id: string;
  fecha: string;
  texto: string;
  autor_id: string;
  alerta_id: string | null;
  automatica: boolean;
}

async function bitacoraDe(c: Cliente, idAlerta: string, usuario: string): Promise<FilaBitacora[]> {
  await c.cambiarA('dueno');
  try {
    return await c.query<FilaBitacora>(
      `SELECT ambito, ambito_id::text, fecha::text, texto, autor_id::text, alerta_id::text, automatica
         FROM public.bitacora WHERE alerta_id = $1 ORDER BY automatica DESC, creado_en, texto`,
      [idAlerta],
    );
  } finally {
    await c.cambiarA(usuario);
  }
}

const COORDINADOR = usuarioDe('coordinacionCarrera');

describe('asignar y pasar a revisión', () => {
  it('deja la alerta en revisión con ese responsable y una entrada automática en la bitácora', async () => {
    const a = alerta('g:revision', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        const r = await gestionar(c, a.id, { estado: 'en_revision', responsable_id: TUTOR });
        expect(r.ok).toBe(true);
        expect(r.alerta).toMatchObject({ id: a.id, estado: 'en_revision', responsable_id: TUTOR });
        expect(await leer(c, a.id, COORDINADOR)).toMatchObject({ estado: 'en_revision', responsable_id: TUTOR, cerrada_en: null });
        const entradas = await bitacoraDe(c, a.id, COORDINADOR);
        expect(entradas).toHaveLength(1);
        expect(entradas[0]).toMatchObject({
          automatica: true, alerta_id: a.id, ambito: 'comision', ambito_id: COMISION_A, autor_id: COORDINADOR,
          texto: 'Estado: abierta → en_revision; Responsable asignado',
        });
      },
      sembrar(a),
    );
  });

  it('la fecha de la bitácora es la de Buenos Aires (UTC−3)', async () => {
    const a = alerta('g:fecha', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        await gestionar(c, a.id, { notas: 'x' });
        const [entrada] = await bitacoraDe(c, a.id, COORDINADOR);
        await c.cambiarA('dueno');
        const esperada = await c.valor<string>(`SELECT ((now() AT TIME ZONE 'UTC') - interval '3 hours')::date::text`);
        expect(entrada?.fecha).toBe(esperada);
      },
      sembrar(a),
    );
  });

  it('la entrada automática no incluye nombres ni el contenido de las notas', async () => {
    const a = alerta('g:privacidad', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        await gestionar(c, a.id, { responsable_id: TUTOR, notas: 'Contenido reservado de la nota' });
        const [entrada] = await bitacoraDe(c, a.id, COORDINADOR);
        expect(entrada?.texto).toBe('Responsable asignado; Notas actualizadas');
        expect(entrada?.texto).not.toMatch(/reservado|Tutor|Ficticio/);
      },
      sembrar(a),
    );
  });
});

describe('transiciones manuales de estado', () => {
  const ESTADOS = ['abierta', 'en_revision', 'resuelta', 'descartada'] as const;
  const VALIDAS = new Set([
    'abierta>en_revision', 'abierta>resuelta', 'abierta>descartada',
    'en_revision>abierta', 'en_revision>resuelta', 'en_revision>descartada',
    'descartada>abierta',
  ]);
  const pares = ESTADOS.flatMap((de) => ESTADOS.map((a) => [de, a] as const));

  it.each(pares)('de %s a %s', async (de, a) => {
    const semilla = alerta(`g:t:${de}:${a}`, de);
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        const r = await gestionar(c, semilla.id, { estado: a });
        const valida = VALIDAS.has(`${de}>${a}`);
        const despues = await leer(c, semilla.id, COORDINADOR);
        if (!valida) {
          expect(r).toEqual({ ok: false, codigo: 'TRANSICION_INVALIDA' });
          expect(despues.estado).toBe(de);
          expect(await bitacoraDe(c, semilla.id, COORDINADOR)).toEqual([]);
          return;
        }
        expect(r.ok).toBe(true);
        expect(despues.estado).toBe(a);
        if (a === 'resuelta' || a === 'descartada') {
          expect(despues.cerrada_en).not.toBeNull();
          expect(despues.cerrada_automaticamente).toBe(false);
        } else {
          expect(despues.cerrada_en).toBeNull();
        }
        expect(await bitacoraDe(c, semilla.id, COORDINADOR)).toHaveLength(1);
      },
      sembrar(semilla),
    );
  });

  it('reabrir una descartada limpia cerrada_en y cerrada_automaticamente', async () => {
    const a = alerta('g:reabrir', 'descartada');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        await c.cambiarA('dueno');
        await c.query(`UPDATE public.alerta SET cerrada_automaticamente = true WHERE id = $1`, [a.id]);
        await c.cambiarA(COORDINADOR);
        expect((await gestionar(c, a.id, { estado: 'abierta' })).ok).toBe(true);
        expect(await leer(c, a.id, COORDINADOR)).toMatchObject({ estado: 'abierta', cerrada_en: null, cerrada_automaticamente: false });
      },
      sembrar(a),
    );
  });

  it('reabrir una descartada cuando hay otra viva con la misma clave responde ALERTA_VIGENTE_DUPLICADA', async () => {
    const vieja = alerta('g:dup', 'descartada');
    const viva = alerta('g:dup', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        expect(await gestionar(c, vieja.id, { estado: 'abierta' })).toEqual({ ok: false, codigo: 'ALERTA_VIGENTE_DUPLICADA' });
        expect((await leer(c, vieja.id, COORDINADOR)).estado).toBe('descartada');
        expect(await bitacoraDe(c, vieja.id, COORDINADOR)).toEqual([]);
      },
      sembrar(vieja, viva),
    );
  });

  it('un estado desconocido responde ESTADO_INVALIDO', async () => {
    const a = alerta('g:estado', 'abierta');
    await conRol('coordinacionCarrera', async (c) => {
      expect(await gestionar(c, a.id, { estado: 'cerrada' })).toEqual({ ok: false, codigo: 'ESTADO_INVALIDO' });
      expect(await gestionar(c, a.id, { estado: 3 })).toEqual({ ok: false, codigo: 'ESTADO_INVALIDO' });
    }, sembrar(a));
  });
});

describe('responsable, notas y cambios vacíos', () => {
  it('un responsable que no es un perfil activo visible responde RESPONSABLE_INVALIDO y no escribe nada', async () => {
    const a = alerta('g:resp', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        const invalidos: unknown[] = [
          uuidDeterminista('no existe'),
          usuarioDe('coordinacionAjena'),
          usuarioDe('inactivo'),
          ids.usuario('otro.inactivo@example.edu'),
          'no-es-un-uuid',
          7,
          { id: TUTOR },
        ];
        for (const invalido of invalidos) {
          expect(await gestionar(c, a.id, { estado: 'en_revision', responsable_id: invalido })).toEqual({ ok: false, codigo: 'RESPONSABLE_INVALIDO' });
        }
        expect((await leer(c, a.id, COORDINADOR)).estado).toBe('abierta');
        expect(await bitacoraDe(c, a.id, COORDINADOR)).toEqual([]);
      },
      async (c) => {
        await sembrar(a)(c);
        // Perfil inactivo con alcance en la misma comisión: es visible pero no activo.
        await insertarUsuario(c, { email: 'otro.inactivo@example.edu', nombre: 'Inactivo Ficticio', rol: 'tutor', activo: false }, [
          { tipo: 'comision', ref_id: COMISION_A },
        ]);
      },
    );
  });

  it('se puede asignar al administrador y a quien comparte la comisión, y quitar el responsable con null', async () => {
    const a = alerta('g:quitar', 'abierta', { responsable: TUTOR });
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        expect((await gestionar(c, a.id, { responsable_id: ADMIN })).ok).toBe(true);
        expect((await leer(c, a.id, COORDINADOR)).responsable_id).toBe(ADMIN);
        expect((await gestionar(c, a.id, { responsable_id: null })).ok).toBe(true);
        expect((await leer(c, a.id, COORDINADOR)).responsable_id).toBeNull();
        const textos = (await bitacoraDe(c, a.id, COORDINADOR)).map((e) => e.texto);
        expect(textos).toEqual(['Responsable cambiado', 'Responsable quitado']);
      },
      sembrar(a),
    );
  });

  it('las notas se guardan, se pueden borrar con null y las vacías se guardan como nulas', async () => {
    const a = alerta('g:notas', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        expect((await gestionar(c, a.id, { notas: '  Llamar al tutor  ' })).ok).toBe(true);
        expect((await leer(c, a.id, COORDINADOR)).notas).toBe('Llamar al tutor');
        expect((await gestionar(c, a.id, { notas: '   ' })).ok).toBe(true);
        expect((await leer(c, a.id, COORDINADOR)).notas).toBeNull();
        expect(await gestionar(c, a.id, { notas: 5 })).toEqual({ ok: false, codigo: 'NOTAS_INVALIDAS' });
      },
      sembrar(a),
    );
  });

  it.each([{}, { otra_clave: 1 }, null, [], 'texto', { estado: undefined }])('un p_cambios sin claves reconocidas (%j) responde CAMBIO_VACIO', async (cambios) => {
    const a = alerta('g:vacio', 'abierta');
    await conRol('coordinacionCarrera', async (c) => {
      expect(await gestionar(c, a.id, cambios)).toEqual({ ok: false, codigo: 'CAMBIO_VACIO' });
      expect(await bitacoraDe(c, a.id, COORDINADOR)).toEqual([]);
    }, sembrar(a));
  });

  it('un cambio que no modifica nada (mismo responsable, mismas notas) también responde CAMBIO_VACIO', async () => {
    const a = alerta('g:igual', 'abierta', { responsable: TUTOR, notas: 'igual' });
    await conRol('coordinacionCarrera', async (c) => {
      expect(await gestionar(c, a.id, { responsable_id: TUTOR, notas: 'igual' })).toEqual({ ok: false, codigo: 'CAMBIO_VACIO' });
    }, sembrar(a));
  });

  it('una alerta resuelta admite cambiar notas y responsable pero no el estado', async () => {
    const a = alerta('g:resuelta', 'resuelta');
    await conRol('coordinacionCarrera', async (c) => {
      expect((await gestionar(c, a.id, { notas: 'Cierre revisado' })).ok).toBe(true);
      expect(await gestionar(c, a.id, { estado: 'abierta' })).toEqual({ ok: false, codigo: 'TRANSICION_INVALIDA' });
    }, sembrar(a));
  });
});

describe('nota humana y atomicidad', () => {
  it('p_nota con texto agrega una entrada con automatica falsa y ese texto, del usuario', async () => {
    const a = alerta('g:nota', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        expect((await gestionar(c, a.id, { estado: 'en_revision' }, '  Hablé con la comisión  ')).ok).toBe(true);
        const entradas = await bitacoraDe(c, a.id, COORDINADOR);
        expect(entradas.map((e) => [e.automatica, e.texto, e.autor_id])).toEqual([
          [true, 'Estado: abierta → en_revision', COORDINADOR],
          [false, 'Hablé con la comisión', COORDINADOR],
        ]);
      },
      sembrar(a),
    );
  });

  it('una nota vacía no agrega entrada humana', async () => {
    const a = alerta('g:nota-vacia', 'abierta');
    await conRol('coordinacionCarrera', async (c) => {
      await gestionar(c, a.id, { estado: 'en_revision' }, '   ');
      expect(await bitacoraDe(c, a.id, COORDINADOR)).toHaveLength(1);
    }, sembrar(a));
  });

  it('si la inserción en la bitácora falla, el cambio de la alerta se revierte', async () => {
    const a = alerta('g:rollback', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        const error = await c.intentar('SELECT public.gestionar_alerta($1::uuid, $2::jsonb, $3)', [a.id, JSON.stringify({ estado: 'en_revision', responsable_id: TUTOR }), 'nota']);
        expect(error?.mensaje).toMatch(/bitácora rota a propósito/);
        expect(await leer(c, a.id, COORDINADOR)).toMatchObject({ estado: 'abierta', responsable_id: null, cerrada_en: null });
        expect(await bitacoraDe(c, a.id, COORDINADOR)).toEqual([]);
      },
      async (c) => {
        await sembrar(a)(c);
        await c.exec(`
          CREATE FUNCTION public.zz_romper_bitacora() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'bitácora rota a propósito'; END $$;
          CREATE TRIGGER zz_romper BEFORE INSERT ON public.bitacora FOR EACH ROW EXECUTE FUNCTION public.zz_romper_bitacora();`);
      },
    );
  });
});

describe('permisos y alcance', () => {
  it.each(['tutor', 'lectura'] as const)('%s no tiene la capacidad: SIN_PERMISO y nada cambia', async (rol) => {
    const a = alerta(`g:perm:${rol}`, 'abierta');
    await conRol(
      rol,
      async (c) => {
        expect(await gestionar(c, a.id, { estado: 'resuelta' })).toEqual({ ok: false, codigo: 'SIN_PERMISO' });
        expect(await gestionarLote(c, [a.id], { estado: 'resuelta' })).toEqual({ ok: false, codigo: 'SIN_PERMISO' });
        expect((await leer(c, a.id, usuarioDe(rol))).estado).toBe('abierta');
      },
      sembrar(a),
    );
  });

  it('un usuario sin perfil activo recibe SIN_PERFIL y uno sin identidad NO_AUTENTICADO', async () => {
    const a = alerta('g:perfil', 'abierta');
    for (const rol of ['sinPerfil', 'inactivo'] as const) {
      await conRol(rol, async (c) => {
        expect(await gestionar(c, a.id, { estado: 'resuelta' })).toEqual({ ok: false, codigo: 'SIN_PERFIL' });
      }, sembrar(a));
    }
    await conRol('coordinacionCarrera', async (c) => {
      await c.exec(`SELECT set_config('request.jwt.claim.sub', '', true)`);
      expect(await gestionar(c, a.id, { estado: 'resuelta' })).toEqual({ ok: false, codigo: 'NO_AUTENTICADO' });
    }, sembrar(a));
  });

  it('anon no puede ejecutar las funciones de gestión', async () => {
    const a = alerta('g:anon', 'abierta');
    await como(
      db,
      null,
      async (c) => {
        for (const sql of [
          `SELECT public.gestionar_alerta('${a.id}'::uuid, '{"estado":"resuelta"}'::jsonb, null)`,
          `SELECT public.gestionar_alertas(ARRAY['${a.id}']::uuid[], '{"estado":"resuelta"}'::jsonb, null)`,
        ]) {
          expect((await c.intentar(sql))?.codigo).toBe(SQLSTATE.permisoDenegado);
        }
      },
      sembrar(a),
    );
  });

  it('una alerta fuera del alcance responde ALERTA_NO_ENCONTRADA, igual que una inexistente', async () => {
    const ajena = alerta('g:ajena', 'abierta', { ambito: 'carrera', ambitoId: CARRERA_AJENA });
    const de = alerta('g:de-otra-comision', 'abierta', { ambitoId: COMISION_B });
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        expect(await gestionar(c, ajena.id, { estado: 'resuelta' })).toEqual({ ok: false, codigo: 'ALERTA_NO_ENCONTRADA' });
        expect(await gestionar(c, uuidDeterminista('inexistente'), { estado: 'resuelta' })).toEqual({ ok: false, codigo: 'ALERTA_NO_ENCONTRADA' });
        expect((await leer(c, ajena.id, COORDINADOR)).estado).toBe('abierta');
        // En el propio alcance sí.
        expect((await gestionar(c, de.id, { estado: 'resuelta' })).ok).toBe(true);
      },
      sembrar(ajena, de),
    );
    // Coordinación de otra carrera tampoco ve la alerta de TUP.
    const propia = alerta('g:propia', 'abierta');
    await conRol('coordinacionAjena', async (c) => {
      expect(await gestionar(c, propia.id, { estado: 'resuelta' })).toEqual({ ok: false, codigo: 'ALERTA_NO_ENCONTRADA' });
    }, sembrar(propia));
  });

  it('coordinación de materia gestiona alertas de su dictado y de sus comisiones, pero no las de la carrera', async () => {
    const delDictado = alerta('g:mat-dictado', 'abierta', { ambito: 'dictado', ambitoId: DICTADO });
    const deCarrera = alerta('g:mat-carrera', 'abierta', { ambito: 'carrera', ambitoId: CARRERA });
    const deComision = alerta('g:mat-comision', 'abierta');
    await conRol(
      'coordinacionMateria',
      async (c) => {
        expect((await gestionar(c, delDictado.id, { estado: 'en_revision' })).ok).toBe(true);
        expect((await gestionar(c, deComision.id, { estado: 'en_revision' })).ok).toBe(true);
        expect(await gestionar(c, deCarrera.id, { estado: 'en_revision' })).toEqual({ ok: false, codigo: 'ALERTA_NO_ENCONTRADA' });
      },
      sembrar(delDictado, deCarrera, deComision),
    );
  });

  it('el UPDATE directo sobre alerta sigue rechazado (también el INSERT y el DELETE)', async () => {
    const a = alerta('g:directo', 'abierta');
    for (const rol of ['admin', 'coordinacionCarrera', 'coordinacionMateria', 'tutor'] as const) {
      await conRol(
        rol,
        async (c) => {
          expect((await c.intentar(`UPDATE public.alerta SET estado = 'resuelta' WHERE id = $1`, [a.id]))?.codigo, rol).toBe(SQLSTATE.permisoDenegado);
          expect((await c.intentar(`UPDATE public.alerta SET notas = 'x' WHERE id = $1`, [a.id]))?.codigo, rol).toBe(SQLSTATE.permisoDenegado);
          expect((await c.intentar(`DELETE FROM public.alerta WHERE id = $1`, [a.id]))?.codigo, rol).toBe(SQLSTATE.permisoDenegado);
          expect((await leer(c, a.id, usuarioDe(rol))).estado).toBe('abierta');
        },
        sembrar(a),
      );
    }
  });
});

describe('gestión en lote', () => {
  it('aplica el mismo cambio a todas las alertas y registra la bitácora de cada una', async () => {
    const a = alerta('g:lote:1', 'abierta');
    const b = alerta('g:lote:2', 'en_revision', { ambito: 'dictado', ambitoId: DICTADO });
    const d = alerta('g:lote:3', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        const r = await gestionarLote(c, [a.id, b.id, d.id, a.id], { estado: 'resuelta' }, 'Cierre del lote');
        expect(r.ok).toBe(true);
        expect(r.alertas).toHaveLength(3);
        for (const x of [a, b, d]) {
          expect((await leer(c, x.id, COORDINADOR)).estado).toBe('resuelta');
          expect((await bitacoraDe(c, x.id, COORDINADOR)).map((e) => e.automatica)).toEqual([true, false]);
        }
      },
      sembrar(a, b, d),
    );
  });

  it('con una alerta fuera de alcance responde ALERTA_NO_ENCONTRADA con esa alerta y no cambia ninguna', async () => {
    const a = alerta('g:lote-f:1', 'abierta');
    const ajena = alerta('g:lote-f:2', 'abierta', { ambito: 'carrera', ambitoId: CARRERA });
    const d = alerta('g:lote-f:3', 'abierta');
    await conRol(
      'coordinacionMateria',
      async (c) => {
        const r = await gestionarLote(c, [a.id, ajena.id, d.id], { estado: 'en_revision', responsable_id: TUTOR }, 'nota');
        expect(r).toEqual({ ok: false, codigo: 'ALERTA_NO_ENCONTRADA', alerta: ajena.id });
        for (const x of [a, ajena, d]) {
          expect(await leer(c, x.id, usuarioDe('coordinacionMateria'))).toMatchObject({ estado: 'abierta', responsable_id: null });
          expect(await bitacoraDe(c, x.id, usuarioDe('coordinacionMateria'))).toEqual([]);
        }
      },
      sembrar(a, ajena, d),
    );
  });

  it('una transición inválida en la segunda alerta revierte la primera', async () => {
    const a = alerta('g:lote-t:1', 'abierta');
    const resuelta = alerta('g:lote-t:2', 'resuelta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        const r = await gestionarLote(c, [a.id, resuelta.id], { estado: 'descartada' }, 'nota');
        expect(r).toEqual({ ok: false, codigo: 'TRANSICION_INVALIDA', alerta: resuelta.id });
        expect((await leer(c, a.id, COORDINADOR)).estado).toBe('abierta');
        expect(await bitacoraDe(c, a.id, COORDINADOR)).toEqual([]);
      },
      sembrar(a, resuelta),
    );
  });

  it('más de 200 alertas responde LOTE_DEMASIADO_GRANDE sin cambios; vacío responde LOTE_VACIO', async () => {
    const a = alerta('g:lote-g', 'abierta');
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        const muchas = Array.from({ length: 201 }, (_, i) => (i === 0 ? a.id : uuidDeterminista(`lote/${String(i)}`)));
        expect(await gestionarLote(c, muchas, { estado: 'resuelta' })).toEqual({ ok: false, codigo: 'LOTE_DEMASIADO_GRANDE' });
        expect((await leer(c, a.id, COORDINADOR)).estado).toBe('abierta');
        expect(await gestionarLote(c, [], { estado: 'resuelta' })).toEqual({ ok: false, codigo: 'LOTE_VACIO' });
      },
      sembrar(a),
    );
  });

  it('exactamente 200 alertas se aplican todas', async () => {
    await conRol(
      'coordinacionCarrera',
      async (c) => {
        await c.cambiarA('dueno');
        const idsLote = await c.query<{ id: string }>(`SELECT id::text FROM public.alerta WHERE clave LIKE 'g:masivo:%' ORDER BY clave`);
        await c.cambiarA(COORDINADOR);
        expect(idsLote).toHaveLength(200);
        const r = await gestionarLote(c, idsLote.map((f) => f.id), { estado: 'en_revision' });
        expect(r.ok).toBe(true);
        expect(r.alertas).toHaveLength(200);
        await c.cambiarA('dueno');
        expect(await c.cuenta('public.alerta', `clave LIKE 'g:masivo:%' AND estado = 'en_revision'`)).toBe(200);
        expect(await c.cuenta('public.bitacora', `automatica AND texto = 'Estado: abierta → en_revision'`)).toBe(200);
      },
      async (c) => {
        await c.query(
          `INSERT INTO public.alerta (clave, tipo, nivel, ambito, ambito_id)
           SELECT 'g:masivo:' || lpad(n::text, 3, '0'), 'desercion', 'aviso', 'comision', $1 FROM generate_series(1, 200) n`,
          [COMISION_A],
        );
      },
    );
  });
});
