// @vitest-environment node
/**
 * Seguridad y paridad de la gestión de alertas contra la base real (PGlite con las migraciones de
 * `supabase/migrations/`):
 *
 * - dependencias de base que la vista exige (columnas y funciones de los changes 3 y 7);
 * - RLS: un tutor no actualiza alertas, una coordinación de materia solo las de su dictado y la bitácora
 *   rechaza `update` y `delete`;
 * - paridad: los mismos casos contra `gestionar_alerta`/`gestionar_alertas` de PGlite y contra el equivalente en
 *   memoria del modo demo (`datos/rpcDemo.ts`) dan el mismo código, el mismo estado final y las mismas entradas
 *   de bitácora.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, comoDueno, ids, SQLSTATE, uuidDeterminista } from '../../../../../supabase/pruebas/arnes';
import type { Cliente, Db } from '../../../../../supabase/pruebas/arnes';
import { crearBaseDePrueba } from '../../../../../supabase/pruebas/fixture';
import { ROLES_DE_PRUEBA, usuarioDe } from '../../../../../supabase/pruebas/matriz';
import type { RolDePrueba } from '../../../../../supabase/pruebas/matriz';
import { crearClienteDemo } from '../../../datos/cliente-demo';
import type { ClienteDemo, SeedDemo } from '../../../datos/cliente-demo';
import { NOMBRES_DE_TABLA } from '../../../datos/tipos';
import { gestionarAlerta, gestionarLote, agregarEntrada } from '../datos/mutaciones';
import '../datos/rpcDemo';

let db: Db;
const base: Record<string, unknown[]> = {};

beforeAll(async () => {
  db = await crearBaseDePrueba();
  await comoDueno(db, async (c) => {
    for (const tabla of NOMBRES_DE_TABLA) {
      const filas = await c.query<{ fila: unknown }>(`SELECT to_jsonb(t) AS fila FROM public.${tabla} t`);
      base[tabla] = filas.map((f) => f.fila);
    }
  });
}, 180_000);

afterAll(async () => {
  await db.close();
});

const COMISION = ids.comision('PROG3', 'sede-a', 1);
const CARRERA = ids.carrera('TUP');
const TUTOR = ids.usuario('tutor.a3c1@example.edu');
const ADMIN = usuarioDe('admin');
const COORDINADOR = usuarioDe('coordinacionCarrera');

interface Semilla {
  id: string;
  clave: string;
  ambito?: 'comision' | 'dictado' | 'carrera';
  ambitoId?: string;
  estado: string;
  nivel?: string;
  responsable?: string | null;
  notas?: string | null;
}

const alerta = (nombre: string, estado: string, extra: Partial<Semilla> = {}): Semilla => ({
  id: uuidDeterminista(`vista-alertas/${nombre}`),
  clave: `desercion:comision:${nombre}`,
  estado,
  ...extra,
});

function sembrar(...alertas: Semilla[]): (c: Cliente) => Promise<void> {
  return async (c) => {
    for (const a of alertas) {
      await c.query(
        `INSERT INTO public.alerta (id, clave, tipo, nivel, ambito, ambito_id, valor, umbral, estado, responsable_id, notas, cerrada_en, cerrada_automaticamente)
         VALUES ($1, $2, 'desercion', $3, $4, $5, 0.12, 0.1, $6, $7, $8, CASE WHEN $6 IN ('resuelta', 'descartada') THEN now() END, $6 = 'resuelta')`,
        [a.id, a.clave, a.nivel ?? 'aviso', a.ambito ?? 'comision', a.ambitoId ?? COMISION, a.estado, a.responsable ?? null, a.notas ?? null],
      );
    }
  };
}

describe('dependencias de base de la vista (changes 3 y 7)', () => {
  it('existen las columnas y funciones que usa la vista', async () => {
    await comoDueno(db, async (c) => {
      const columnas = await c.query<{ tabla: string; columna: string }>(
        `SELECT table_name AS tabla, column_name AS columna FROM information_schema.columns WHERE table_schema = 'public'
          AND ((table_name = 'bitacora' AND column_name IN ('automatica', 'alerta_id', 'creado_en'))
            OR (table_name = 'alerta' AND column_name IN ('responsable_id', 'cerrada_automaticamente', 'condicion_vigente', 'cerrada_en', 'notas')))`,
      );
      expect(columnas.map((f) => `${f.tabla}.${f.columna}`).sort()).toEqual([
        'alerta.cerrada_automaticamente',
        'alerta.cerrada_en',
        'alerta.condicion_vigente',
        'alerta.notas',
        'alerta.responsable_id',
        'bitacora.alerta_id',
        'bitacora.automatica',
        'bitacora.creado_en',
      ]);
      const funciones = await c.query<{ proname: string }>(
        `SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND proname IN ('gestionar_alerta', 'gestionar_alertas', 'perfiles_del_alcance')`,
      );
      expect(funciones.map((f) => f.proname).sort()).toEqual(['gestionar_alerta', 'gestionar_alertas', 'perfiles_del_alcance']);
    });
  });
});

describe('RLS: quién puede cambiar qué', () => {
  it('un tutor no puede actualizar alertas: ni directo ni con gestionar_alerta', async () => {
    const a = alerta('rls-tutor', 'abierta');
    await como(
      db,
      usuarioDe('tutor'),
      async (c) => {
        expect((await c.intentar(`UPDATE public.alerta SET estado = 'resuelta' WHERE id = $1`, [a.id]))?.codigo).toBe(SQLSTATE.permisoDenegado);
        const r = await c.valor<{ ok: boolean; codigo: string }>('SELECT public.gestionar_alerta($1::uuid, $2::jsonb, NULL)', [a.id, JSON.stringify({ estado: 'en_revision' })]);
        expect(r).toEqual({ ok: false, codigo: 'SIN_PERMISO' });
        const leida = await c.valor<string>('SELECT estado FROM public.alerta WHERE id = $1', [a.id]);
        expect(leida).toBe('abierta');
      },
      sembrar(a),
    );
  });

  it('una coordinación de materia solo gestiona las alertas de su dictado', async () => {
    const propia = alerta('rls-materia-propia', 'abierta');
    const ajena = alerta('rls-materia-ajena', 'abierta', { ambito: 'carrera', ambitoId: CARRERA });
    await como(
      db,
      usuarioDe('coordinacionMateria'),
      async (c) => {
        const ok = await c.valor<{ ok: boolean }>('SELECT public.gestionar_alerta($1::uuid, $2::jsonb, NULL)', [propia.id, JSON.stringify({ estado: 'en_revision' })]);
        expect(ok.ok).toBe(true);
        const fuera = await c.valor<{ ok: boolean; codigo: string }>('SELECT public.gestionar_alerta($1::uuid, $2::jsonb, NULL)', [ajena.id, JSON.stringify({ estado: 'en_revision' })]);
        expect(fuera).toEqual({ ok: false, codigo: 'ALERTA_NO_ENCONTRADA' });
      },
      sembrar(propia, ajena),
    );
  });

  it('la bitácora rechaza update y delete para todos los roles con gestión, y el alta exige ser el autor', async () => {
    for (const rol of ['admin', 'coordinacionCarrera', 'coordinacionMateria'] as const) {
      await como(db, usuarioDe(rol), async (c) => {
        const insercion = await c.intentar(
          `INSERT INTO public.bitacora (ambito, ambito_id, fecha, texto, autor_id, alerta_id, automatica) VALUES ('comision', $1, '2026-11-21', 'decisión', $2, NULL, false)`,
          [COMISION, usuarioDe(rol)],
        );
        expect(insercion, rol).toBeNull();
        expect((await c.intentar(`UPDATE public.bitacora SET texto = 'cambiado'`))?.codigo, rol).toBe(SQLSTATE.permisoDenegado);
        expect((await c.intentar(`DELETE FROM public.bitacora`))?.codigo, rol).toBe(SQLSTATE.permisoDenegado);
        const ajeno = await c.intentar(
          `INSERT INTO public.bitacora (ambito, ambito_id, fecha, texto, autor_id, automatica) VALUES ('comision', $1, '2026-11-21', 'a nombre de otro', $2, false)`,
          [COMISION, rol === 'admin' ? COORDINADOR : ADMIN],
        );
        expect(ajeno?.codigo, rol).toBe(SQLSTATE.permisoDenegado);
      });
    }
  });

  it('un tutor y un usuario de lectura no pueden agregar entradas a la bitácora', async () => {
    for (const rol of ['tutor', 'lectura'] as const) {
      await como(db, usuarioDe(rol), async (c) => {
        const r = await c.intentar(
          `INSERT INTO public.bitacora (ambito, ambito_id, fecha, texto, autor_id, automatica) VALUES ('comision', $1, '2026-11-21', 'texto', $2, false)`,
          [COMISION, usuarioDe(rol)],
        );
        expect(r?.codigo, rol).toBe(SQLSTATE.permisoDenegado);
      });
    }
  });

  it('una coordinación de materia no puede escribir en la bitácora de un ámbito fuera de su alcance', async () => {
    await como(db, usuarioDe('coordinacionMateria'), async (c) => {
      const r = await c.intentar(
        `INSERT INTO public.bitacora (ambito, ambito_id, fecha, texto, autor_id, automatica) VALUES ('carrera', $1, '2026-11-21', 'fuera', $2, false)`,
        [CARRERA, usuarioDe('coordinacionMateria')],
      );
      expect(r?.codigo).toBe(SQLSTATE.permisoDenegado);
    });
  });

  it('las funciones de la vista (cliente) escriben contra la base real con el cliente de prueba de las mutaciones', async () => {
    // La vista usa ClienteDatos.rpc / from('bitacora').insert; aquí se verifica la forma exacta de la inserción.
    const a = alerta('rls-insercion', 'abierta');
    await como(
      db,
      COORDINADOR,
      async (c) => {
        const cliente = {
          rpc: async (nombre: string, args?: Record<string, unknown>) => {
            const sql = nombre === 'gestionar_alertas' ? 'SELECT public.gestionar_alertas($1::uuid[], $2::jsonb, $3)' : 'SELECT public.gestionar_alerta($1::uuid, $2::jsonb, $3)';
            const primero = nombre === 'gestionar_alertas' ? args?.p_alertas : args?.p_alerta;
            const data = await c.valor(sql, [primero, JSON.stringify(args?.p_cambios), args?.p_nota ?? null]);
            return { data, error: null, count: null };
          },
          from: () => ({
            insert: async (fila: Record<string, unknown>) => {
              const error = await c.intentar(
                `INSERT INTO public.bitacora (ambito, ambito_id, fecha, texto, autor_id, alerta_id, automatica) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [fila.ambito, fila.ambito_id, fila.fecha, fila.texto, fila.autor_id, fila.alerta_id, fila.automatica],
              );
              return { data: null, error: error === null ? null : { message: error.mensaje, code: error.codigo, esRed: false }, count: null };
            },
          }),
        } as unknown as Parameters<typeof gestionarAlerta>[0];
        expect(await gestionarAlerta(cliente, a.id, { estado: 'en_revision', responsable_id: COORDINADOR })).toEqual({ ok: true });
        expect(await gestionarLote(cliente, [a.id], { estado: 'resuelta' }, 'cierre')).toEqual({ ok: true });
        expect(await agregarEntrada(cliente, { ambito: 'comision', ambitoId: COMISION, texto: 'Decisión', autorId: COORDINADOR, fecha: '2026-11-21', alertaId: a.id })).toEqual({ ok: true });
        const traducido = await agregarEntrada(cliente, { ambito: 'comision', ambitoId: COMISION, texto: 'Decisión', autorId: ADMIN, fecha: '2026-11-21' });
        expect(traducido).toMatchObject({ ok: false, codigo: 'SIN_PERMISO' });
        const entradas = await c.query<{ texto: string; automatica: boolean }>('SELECT texto, automatica FROM public.bitacora WHERE alerta_id = $1', [a.id]);
        expect(entradas.map((e) => `${e.automatica ? 'auto' : 'humana'}|${e.texto}`).sort()).toEqual([
          'auto|Estado: abierta → en_revision; Responsable asignado',
          'auto|Estado: en_revision → resuelta',
          'humana|Decisión',
          'humana|cierre',
        ]);
      },
      sembrar(a),
    );
  });
});

// ---------------------------------------------------------------------------------------------
// Paridad PGlite / demo
// ---------------------------------------------------------------------------------------------

interface Llamada {
  funcion: 'gestionar_alerta' | 'gestionar_alertas';
  /** Una alerta (`gestionar_alerta`) o varias (`gestionar_alertas`). */
  objetivo: string | string[];
  cambios: unknown;
  nota?: string | null;
}

interface Caso {
  nombre: string;
  rol: RolDePrueba;
  alertas: Semilla[];
  llamada: Llamada;
  /** Código de dominio esperado (o `ok`). */
  esperado: string;
}

const a = (n: string, estado: string, extra: Partial<Semilla> = {}): Semilla => alerta(`paridad/${n}`, estado, extra);
const idDe = (n: string): string => uuidDeterminista(`vista-alertas/paridad/${n}`);
const unaAlerta = (n: string, cambios: unknown, nota: string | null = null): Llamada => ({ funcion: 'gestionar_alerta', objetivo: idDe(n), cambios, nota });
const lote = (ns: string[], cambios: unknown, nota: string | null = null): Llamada => ({ funcion: 'gestionar_alertas', objetivo: ns.map(idDe), cambios, nota });

const CASOS: Caso[] = [
  { nombre: 'tomar una alerta y asignarla', rol: 'coordinacionCarrera', alertas: [a('tomar', 'abierta')], llamada: unaAlerta('tomar', { estado: 'en_revision', responsable_id: COORDINADOR }), esperado: 'ok' },
  { nombre: 'resolver una alerta en revisión con nota', rol: 'coordinacionCarrera', alertas: [a('resolver', 'en_revision', { responsable: COORDINADOR })], llamada: unaAlerta('resolver', { estado: 'resuelta' }, 'ya está resuelto'), esperado: 'ok' },
  { nombre: 'descartar con motivo', rol: 'admin', alertas: [a('descartar', 'abierta')], llamada: unaAlerta('descartar', { estado: 'descartada' }, 'Es una actividad sin fecha'), esperado: 'ok' },
  { nombre: 'reabrir una descartada', rol: 'coordinacionCarrera', alertas: [a('reabrir', 'descartada')], llamada: unaAlerta('reabrir', { estado: 'abierta' }), esperado: 'ok' },
  { nombre: 'asignar y quitar responsable', rol: 'coordinacionCarrera', alertas: [a('quitar', 'abierta', { responsable: TUTOR })], llamada: unaAlerta('quitar', { responsable_id: null }), esperado: 'ok' },
  { nombre: 'cambiar de responsable', rol: 'admin', alertas: [a('cambiar', 'abierta', { responsable: TUTOR })], llamada: unaAlerta('cambiar', { responsable_id: COORDINADOR }), esperado: 'ok' },
  { nombre: 'actualizar notas', rol: 'coordinacionCarrera', alertas: [a('notas', 'abierta')], llamada: unaAlerta('notas', { notas: '  nota con espacios  ' }), esperado: 'ok' },
  { nombre: 'coordinación de materia dentro de su alcance', rol: 'coordinacionMateria', alertas: [a('materia', 'abierta')], llamada: unaAlerta('materia', { estado: 'en_revision' }), esperado: 'ok' },
  { nombre: 'coordinación de materia fuera de su alcance', rol: 'coordinacionMateria', alertas: [a('materia-fuera', 'abierta', { ambito: 'carrera', ambitoId: CARRERA })], llamada: unaAlerta('materia-fuera', { estado: 'en_revision' }), esperado: 'ALERTA_NO_ENCONTRADA' },
  { nombre: 'coordinación de otra carrera', rol: 'coordinacionAjena', alertas: [a('ajena', 'abierta')], llamada: unaAlerta('ajena', { estado: 'en_revision' }), esperado: 'ALERTA_NO_ENCONTRADA' },
  { nombre: 'alerta inexistente', rol: 'admin', alertas: [], llamada: { funcion: 'gestionar_alerta', objetivo: uuidDeterminista('no-existe'), cambios: { estado: 'resuelta' } }, esperado: 'ALERTA_NO_ENCONTRADA' },
  { nombre: 'tutor', rol: 'tutor', alertas: [a('tutor', 'abierta')], llamada: unaAlerta('tutor', { estado: 'en_revision' }), esperado: 'SIN_PERMISO' },
  { nombre: 'solo lectura', rol: 'lectura', alertas: [a('lectura', 'abierta')], llamada: unaAlerta('lectura', { estado: 'en_revision' }), esperado: 'SIN_PERMISO' },
  { nombre: 'usuario sin perfil', rol: 'sinPerfil', alertas: [a('sinperfil', 'abierta')], llamada: unaAlerta('sinperfil', { estado: 'en_revision' }), esperado: 'SIN_PERFIL' },
  { nombre: 'perfil inactivo', rol: 'inactivo', alertas: [a('inactivo', 'abierta')], llamada: unaAlerta('inactivo', { estado: 'en_revision' }), esperado: 'SIN_PERFIL' },
  { nombre: 'resuelta no cambia de estado', rol: 'admin', alertas: [a('res-ab', 'resuelta')], llamada: unaAlerta('res-ab', { estado: 'abierta' }), esperado: 'TRANSICION_INVALIDA' },
  { nombre: 'descartada no pasa a resuelta', rol: 'admin', alertas: [a('desc-res', 'descartada')], llamada: unaAlerta('desc-res', { estado: 'resuelta' }), esperado: 'TRANSICION_INVALIDA' },
  { nombre: 'abierta a abierta', rol: 'admin', alertas: [a('ab-ab', 'abierta')], llamada: unaAlerta('ab-ab', { estado: 'abierta' }), esperado: 'TRANSICION_INVALIDA' },
  { nombre: 'reabrir con otra viva de la misma clave', rol: 'admin', alertas: [a('dup', 'descartada', { clave: 'desercion:comision:paridad-dup' }), a('dup-viva', 'abierta', { clave: 'desercion:comision:paridad-dup' })], llamada: unaAlerta('dup', { estado: 'abierta' }), esperado: 'ALERTA_VIGENTE_DUPLICADA' },
  { nombre: 'cambios sin claves reconocidas', rol: 'admin', alertas: [a('vacio', 'abierta')], llamada: unaAlerta('vacio', {}), esperado: 'CAMBIO_VACIO' },
  { nombre: 'cambios que no son un objeto', rol: 'admin', alertas: [a('no-objeto', 'abierta')], llamada: unaAlerta('no-objeto', ['estado']), esperado: 'CAMBIO_VACIO' },
  { nombre: 'mismo responsable', rol: 'admin', alertas: [a('mismo', 'abierta', { responsable: TUTOR })], llamada: unaAlerta('mismo', { responsable_id: TUTOR }), esperado: 'CAMBIO_VACIO' },
  { nombre: 'mismas notas', rol: 'admin', alertas: [a('mismas', 'abierta', { notas: 'igual' })], llamada: unaAlerta('mismas', { notas: 'igual' }), esperado: 'CAMBIO_VACIO' },
  { nombre: 'estado desconocido', rol: 'admin', alertas: [a('estado-malo', 'abierta')], llamada: unaAlerta('estado-malo', { estado: 'archivada' }), esperado: 'ESTADO_INVALIDO' },
  { nombre: 'estado que no es texto', rol: 'admin', alertas: [a('estado-num', 'abierta')], llamada: unaAlerta('estado-num', { estado: 3 }), esperado: 'ESTADO_INVALIDO' },
  { nombre: 'responsable que no existe', rol: 'admin', alertas: [a('resp-malo', 'abierta')], llamada: unaAlerta('resp-malo', { responsable_id: uuidDeterminista('nadie') }), esperado: 'RESPONSABLE_INVALIDO' },
  { nombre: 'responsable que no es un identificador', rol: 'admin', alertas: [a('resp-texto', 'abierta')], llamada: unaAlerta('resp-texto', { responsable_id: 'no-es-uuid' }), esperado: 'RESPONSABLE_INVALIDO' },
  { nombre: 'responsable con perfil inactivo', rol: 'admin', alertas: [a('resp-inactivo', 'abierta')], llamada: unaAlerta('resp-inactivo', { responsable_id: usuarioDe('inactivo') }), esperado: 'RESPONSABLE_INVALIDO' },
  { nombre: 'notas que no son texto', rol: 'admin', alertas: [a('notas-malas', 'abierta')], llamada: unaAlerta('notas-malas', { notas: 5 }), esperado: 'NOTAS_INVALIDAS' },
  { nombre: 'lote que se aplica completo', rol: 'coordinacionCarrera', alertas: [a('l1', 'abierta'), a('l2', 'en_revision'), a('l3', 'abierta')], llamada: lote(['l1', 'l2', 'l3'], { responsable_id: COORDINADOR }, 'asignadas'), esperado: 'ok' },
  { nombre: 'lote con ids repetidos', rol: 'coordinacionCarrera', alertas: [a('r1', 'abierta')], llamada: lote(['r1', 'r1'], { estado: 'en_revision' }), esperado: 'ok' },
  { nombre: 'lote que falla en la segunda y revierte la primera', rol: 'coordinacionCarrera', alertas: [a('f1', 'abierta'), a('f2', 'resuelta'), a('f3', 'abierta')], llamada: lote(['f1', 'f2', 'f3'], { estado: 'en_revision' }, 'nota'), esperado: 'TRANSICION_INVALIDA' },
  { nombre: 'lote con una alerta fuera del alcance', rol: 'coordinacionMateria', alertas: [a('o1', 'abierta'), a('o2', 'abierta', { ambito: 'carrera', ambitoId: CARRERA })], llamada: lote(['o1', 'o2'], { estado: 'en_revision' }), esperado: 'ALERTA_NO_ENCONTRADA' },
  { nombre: 'lote vacío', rol: 'admin', alertas: [], llamada: { funcion: 'gestionar_alertas', objetivo: [], cambios: { estado: 'resuelta' } }, esperado: 'LOTE_VACIO' },
  { nombre: 'lote de más de 200', rol: 'admin', alertas: [], llamada: { funcion: 'gestionar_alertas', objetivo: Array.from({ length: 201 }, (_, i) => uuidDeterminista(`lote/${String(i)}`)), cambios: { estado: 'resuelta' } }, esperado: 'LOTE_DEMASIADO_GRANDE' },
  { nombre: 'lote de un tutor', rol: 'tutor', alertas: [a('lt', 'abierta')], llamada: lote(['lt'], { estado: 'en_revision' }), esperado: 'SIN_PERMISO' },
];

interface Resultado {
  ok: boolean;
  codigo: string | null;
  alerta: string | null;
  alertas: unknown;
  entradas: string[];
}

function normalizar(respuesta: Record<string, unknown>, filas: Record<string, unknown>[], entradas: Record<string, unknown>[]): Resultado {
  return {
    ok: respuesta.ok === true,
    codigo: typeof respuesta.codigo === 'string' ? respuesta.codigo : null,
    alerta: typeof respuesta.alerta === 'string' ? respuesta.alerta : null,
    alertas: filas
      .map((f) => ({
        id: f.id,
        estado: f.estado,
        responsable_id: f.responsable_id,
        notas: f.notas,
        cerrada: f.cerrada_en !== null,
        automatica: f.cerrada_automaticamente,
      }))
      .sort((x, y) => String(x.id).localeCompare(String(y.id))),
    entradas: entradas.map((e) => `${String(e.alerta_id)}|${e.automatica === true ? 'auto' : 'humana'}|${String(e.texto)}`).sort(),
  };
}

async function viaPglite(c: Cliente, llamada: Llamada, semillas: string[]): Promise<Resultado> {
  const cambios = JSON.stringify(llamada.cambios);
  const respuesta =
    llamada.funcion === 'gestionar_alerta'
      ? await c.valor<Record<string, unknown>>('SELECT public.gestionar_alerta($1::uuid, $2::jsonb, $3)', [llamada.objetivo, cambios, llamada.nota ?? null])
      : await c.valor<Record<string, unknown>>('SELECT public.gestionar_alertas($1::uuid[], $2::jsonb, $3)', [llamada.objetivo, cambios, llamada.nota ?? null]);
  const filas = await c.query(
    `SELECT id::text, estado, responsable_id::text, notas, cerrada_en::text, cerrada_automaticamente FROM public.alerta WHERE id = ANY($1::uuid[])`,
    [semillas],
  );
  const entradas = await c.query(`SELECT alerta_id::text, texto, automatica FROM public.bitacora WHERE alerta_id = ANY($1::uuid[])`, [semillas]);
  return normalizar(respuesta, filas, entradas);
}

async function viaDemo(demo: ClienteDemo, llamada: Llamada, semillas: string[]): Promise<Resultado> {
  const args =
    llamada.funcion === 'gestionar_alerta'
      ? { p_alerta: llamada.objetivo, p_cambios: llamada.cambios, p_nota: llamada.nota ?? null }
      : { p_alertas: llamada.objetivo, p_cambios: llamada.cambios, p_nota: llamada.nota ?? null };
  const respuesta = await demo.rpc<Record<string, unknown>>(llamada.funcion, args);
  expect(respuesta.error).toBeNull();
  const filas = (await demo.from('alerta').select('*').in('id', semillas)).data ?? [];
  const entradas = (await demo.from('bitacora').select('*').in('alerta_id', semillas)).data ?? [];
  return normalizar(respuesta.data ?? {}, filas as unknown as Record<string, unknown>[], entradas as unknown as Record<string, unknown>[]);
}

describe('paridad: gestionar_alerta y gestionar_alertas en PGlite contra el equivalente del modo demo', () => {
  it.each(CASOS)('$nombre', async (caso) => {
    const semillas = caso.alertas.map((x) => x.id);
    await como(
      db,
      usuarioDe(caso.rol),
      async (c) => {
        // Se parte de las filas reales sembradas (con todas sus columnas) para armar el demo.
        await c.cambiarA('dueno');
        const sembradas = (await c.query<{ fila: unknown }>(`SELECT to_jsonb(t) AS fila FROM public.alerta t WHERE id = ANY($1::uuid[])`, [semillas])).map((f) => f.fila);
        await c.cambiarA(usuarioDe(caso.rol));
        const tablas = structuredClone(base);
        tablas.alerta = [...(tablas.alerta ?? []), ...sembradas];
        const seed = {
          meta: { version: 1, generado_por: 'prueba', semilla: 0, referencia: '2026-11-20T13:00:00Z', descripcion: 'paridad de gestión' },
          usuarios: [],
          perfiles_demo: ROLES_DE_PRUEBA.map((rol) => ({ clave: rol, user_id: usuarioDe(rol), etiqueta: rol })),
          tablas,
        } as unknown as SeedDemo;
        const demo = crearClienteDemo(seed, caso.rol);

        const real = await viaPglite(c, caso.llamada, semillas);
        const simulado = await viaDemo(demo, caso.llamada, semillas);
        expect(simulado).toEqual(real);
        expect(real.ok ? 'ok' : real.codigo).toBe(caso.esperado);
        if (caso.esperado === 'ok') expect(real.entradas.length).toBeGreaterThan(0);
        if (!real.ok) {
          // Un lote que falla (o una alerta que falla) no deja nada a medias: ninguna entrada de bitácora.
          expect(real.entradas).toEqual([]);
        }
      },
      sembrar(...caso.alertas),
    );
  }, 60_000);
});
