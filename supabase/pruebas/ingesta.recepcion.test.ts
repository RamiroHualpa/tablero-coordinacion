/**
 * Ingesta (change 4): ayudantes de prueba, validación mínima y puerta de entrada de la RPC
 * (identidad, perfil, capacidad, tamaño, contrato, versión, forma y fecha de corte).
 */

import { validar } from '@tablero/contrato';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SQLSTATE, como, comoDueno, crearBase, ids, type Cliente, type Db } from './arnes';
import {
  escalarSnapshot,
  escenario,
  ingestar,
  leerEjemplo,
  listarValidos,
  llamarIngesta,
  rehacerHash,
  registrarCatalogoPara,
  variante,
  type Documento,
  req,
} from './ingesta';

let db: Db;
let completo: Documento;

beforeAll(async () => {
  db = await crearBase();
  completo = leerEjemplo('validos/completo.json');
}, 60_000);

afterAll(async () => {
  await db.close();
});

async function detallesDe(doc: unknown): Promise<{ ruta: string; problema: string }[]> {
  const r = await comoDueno(db, async (c) => {
    return c.valor<{ ruta: string; problema: string }[]>('SELECT public._ingesta_forma($1::jsonb)', [JSON.stringify(doc)]);
  });
  return r;
}

describe('ayudantes de prueba', () => {
  it('registrarCatalogoPara crea el catálogo de cada ejemplo válido, también si se repite', async () => {
    for (const ruta of listarValidos()) {
      const doc = leerEjemplo(ruta);
      await comoDueno(db, async (c) => {
        await registrarCatalogoPara(c, doc);
        await registrarCatalogoPara(c, doc);
        const filas = await c.query<{ alias: string; codigo: string; periodo: string; curso: number }>(
          `SELECT ca.alias, m.codigo, p.codigo AS periodo, d.moodle_course_id AS curso
             FROM public.dictado d
             JOIN public.campus ca ON ca.id = d.campus_id
             JOIN public.materia m ON m.id = d.materia_id
             JOIN public.periodo p ON p.id = d.periodo_id`,
        );
        expect(filas, ruta).toEqual([
          {
            alias: doc.campus.alias,
            codigo: doc.dictado.materia_codigo,
            periodo: doc.dictado.periodo,
            curso: doc.dictado.moodle_course_id,
          },
        ]);
        expect(await c.cuenta('public.carrera')).toBe(1);
      });
    }
  });

  it('escalarSnapshot replica alumnos y actividades y el resultado sigue siendo válido', async () => {
    const grande = await escalarSnapshot(completo, 60, { actividades: 12 });
    expect(grande.comisiones[0].alumnos).toHaveLength(60);
    expect(grande.actividades).toHaveLength(12);
    const usuarios = new Set(grande.comisiones[0].alumnos.map((a) => a.moodle_user_id));
    expect(usuarios.size).toBe(60);
    expect(Math.min(...usuarios)).toBeGreaterThanOrEqual(700000);
    expect(grande.comisiones[0].alumnos.every((a) => a.resultados.length === 12)).toBe(true);
    const verdicto = await validar(grande);
    expect(verdicto.errores).toEqual([]);
    expect(verdicto.valido).toBe(true);
    const sinCambiar = await escalarSnapshot(completo, 7);
    expect(sinCambiar.actividades).toHaveLength(completo.actividades.length);
    expect((await validar(sinCambiar)).valido).toBe(true);
  });

  it('llamarIngesta devuelve el objeto JSON de la respuesta', async () => {
    const respuesta = await llamarIngesta(db, ids.usuario('admin@example.edu'), completo, {}, async (c) => {
      await escenario(c, completo, { rol: 'admin', alcance: 'ninguno', email: 'admin@example.edu' });
    });
    expect(typeof respuesta).toBe('object');
    expect(respuesta.ok).toBe(true);
    expect(respuesta.version_rpc).toBe(1);
  });
});

describe('forma mínima (_ingesta_forma)', () => {
  it('un documento válido no tiene problemas', async () => {
    for (const ruta of listarValidos()) expect(await detallesDe(leerEjemplo(ruta)), ruta).toEqual([]);
  });

  const casos: [string, (d: Documento) => void, string, string][] = [
    ['hash con formato incorrecto', (d) => { d.generado.hash = 'ABC'; }, '/generado/hash', 'FORMATO_INVALIDO'],
    ['modo fuera de la enumeración', (d) => { (d.generado as { modo: string }).modo = 'otro'; }, '/generado/modo', 'FUERA_DE_ENUMERACION'],
    ['fecha de corte con tipo equivocado', (d) => { (d as unknown as { fecha_corte: number }).fecha_corte = 5; }, '/fecha_corte', 'TIPO_INCORRECTO'],
    ['fecha de corte inexistente', (d) => { d.fecha_corte = '2026-02-30T10:00:00-03:00'; }, '/fecha_corte', 'FECHA_INVALIDA'],
    ['hora imposible', (d) => { d.fecha_corte = '2026-11-20T25:00:00-03:00'; }, '/fecha_corte', 'FECHA_INVALIDA'],
    ['fecha sin zona', (d) => { d.fecha_corte = '2026-11-20T10:00:00'; }, '/fecha_corte', 'FECHA_INVALIDA'],
    ['alias de campus vacío', (d) => { d.campus.alias = '  '; }, '/campus/alias', 'TEXTO_VACIO'],
    ['curso de Moodle no entero', (d) => { (d.dictado as unknown as { moodle_course_id: number }).moodle_course_id = 1.5; }, '/dictado/moodle_course_id', 'TIPO_INCORRECTO'],
    ['curso de Moodle fuera del rango de 32 bits', (d) => { d.dictado.moodle_course_id = 3_000_000_000; }, '/dictado/moodle_course_id', 'TIPO_INCORRECTO'],
    ['sin comisiones', (d) => { (d as unknown as { comisiones: unknown[] }).comisiones = []; }, '/comisiones', 'ARREGLO_VACIO'],
    ['actividades que no es arreglo', (d) => { (d as unknown as { actividades: unknown }).actividades = {}; }, '/actividades', 'TIPO_INCORRECTO'],
    ['módulo fuera de la enumeración', (d) => { (d.actividades[0] as { modulo: string }).modulo = 'scorm'; }, '/actividades/0/modulo', 'FUERA_DE_ENUMERACION'],
    ['título solo de espacios', (d) => { req(d.actividades[1]).titulo = '   '; }, '/actividades/1/titulo', 'TEXTO_VACIO'],
    ['vencimiento inexistente', (d) => { req(d.actividades[0]).vence = '2026-13-01T00:00:00Z'; }, '/actividades/0/vence', 'FECHA_INVALIDA'],
    ['cmid duplicado', (d) => { req(d.actividades[2]).cmid = req(d.actividades[0]).cmid; }, '/actividades/2', 'ACTIVIDAD_DUPLICADA'],
    ['grupo duplicado', (d) => { d.comisiones.push({ ...structuredClone(d.comisiones[0]), alumnos: [] }); }, '/comisiones/1', 'COMISION_DUPLICADA'],
    ['nombre de comisión vacío', (d) => { d.comisiones[0].nombre = ''; }, '/comisiones/0/nombre', 'TEXTO_VACIO'],
    ['docente duplicado', (d) => { req(d.comisiones[0].docentes[1]).moodle_user_id = req(d.comisiones[0].docentes[0]).moodle_user_id; }, '/comisiones/0/docentes/1', 'DOCENTE_DUPLICADO'],
    ['rol docente fuera de la enumeración', (d) => { (d.comisiones[0].docentes[0] as { rol: string }).rol = 'jefe'; }, '/comisiones/0/docentes/0/rol', 'FUERA_DE_ENUMERACION'],
    ['alumno duplicado', (d) => { req(d.comisiones[0].alumnos[3]).moodle_user_id = req(d.comisiones[0].alumnos[0]).moodle_user_id; }, '/comisiones/0/alumnos/3', 'ALUMNO_DUPLICADO'],
    ['activo_en_moodle de otro tipo', (d) => { (d.comisiones[0].alumnos[0] as unknown as { activo_en_moodle: string }).activo_en_moodle = 'si'; }, '/comisiones/0/alumnos/0/activo_en_moodle', 'TIPO_INCORRECTO'],
    ['acceso omitido', (d) => { delete (d.comisiones[0].alumnos[0] as { acceso_materia?: string }).acceso_materia; }, '/comisiones/0/alumnos/0/acceso_materia', 'FALTANTE'],
    ['acceso fuera de la enumeración', (d) => { (d.comisiones[0].alumnos[0] as { acceso_campus: string }).acceso_campus = 'tal vez'; }, '/comisiones/0/alumnos/0/acceso_campus', 'FUERA_DE_ENUMERACION'],
    ['nunca con fecha de acceso', (d) => { req(d.comisiones[0].alumnos[2]).ultimo_acceso_materia = '2026-11-01T10:00:00-03:00'; }, '/comisiones/0/alumnos/2/ultimo_acceso_materia', 'ACCESO_INCOHERENTE'],
    ['registrado sin fecha de acceso', (d) => { req(d.comisiones[0].alumnos[0]).ultimo_acceso_campus = null; }, '/comisiones/0/alumnos/0/ultimo_acceso_campus', 'ACCESO_INCOHERENTE'],
    ['resultado de una actividad inexistente', (d) => { req(req(d.comisiones[0].alumnos[1]).resultados[0]).cmid = 99999; }, '/comisiones/0/alumnos/1/resultados/0', 'RESULTADO_ACTIVIDAD_INEXISTENTE'],
    ['resultado duplicado', (d) => { req(req(d.comisiones[0].alumnos[1]).resultados[1]).cmid = req(req(d.comisiones[0].alumnos[1]).resultados[0]).cmid; }, '/comisiones/0/alumnos/1/resultados/1', 'RESULTADO_DUPLICADO'],
    ['entrega fuera de la enumeración', (d) => { (req(d.comisiones[0].alumnos[0]).resultados[0] as { entrega: string }).entrega = 'hecha'; }, '/comisiones/0/alumnos/0/resultados/0/entrega', 'FUERA_DE_ENUMERACION'],
    ['nota que no es número', (d) => { (req(d.comisiones[0].alumnos[0]).resultados[0] as unknown as { nota: string }).nota = '8'; }, '/comisiones/0/alumnos/0/resultados/0/nota', 'TIPO_INCORRECTO'],
    ['calificación con fecha inexistente', (d) => { req(req(d.comisiones[0].alumnos[0]).resultados[0]).calificada_en = '2026-04-31T10:00:00Z'; }, '/comisiones/0/alumnos/0/resultados/0/calificada_en', 'FECHA_INVALIDA'],
  ];

  it.each(casos)('rechaza: %s', async (_nombre, cambiar, ruta, problema) => {
    const doc = structuredClone(completo);
    cambiar(doc);
    expect(await detallesDe(doc)).toContainEqual({ ruta, problema });
  });

  it('informa a lo sumo 20 problemas y en orden de documento', async () => {
    const doc = structuredClone(completo);
    for (const a of doc.comisiones[0].alumnos) (a as unknown as { activo_en_moodle: string }).activo_en_moodle = 'x';
    for (const a of doc.actividades) (a as { modulo: string }).modulo = 'x';
    for (const a of doc.comisiones[0].alumnos) for (const r of a.resultados) (r as { entrega: string }).entrega = 'x';
    const detalles = await detallesDe(doc);
    expect(detalles).toHaveLength(20);
    expect(detalles[0]).toEqual({ ruta: '/actividades/0/modulo', problema: 'FUERA_DE_ENUMERACION' });
  });

  it('los detalles no repiten apellidos, nombres ni identificadores de usuario', async () => {
    const doc = structuredClone(completo);
    const alumno = req(doc.comisiones[0].alumnos[0]);
    alumno.apellido = 'ApellidoSecretoZeta';
    alumno.nombres = 'NombreSecretoZeta';
    alumno.moodle_user_id = 424242;
    (alumno as unknown as { activo_en_moodle: string }).activo_en_moodle = 'x';
    req(alumno.resultados[0]).cmid = 31337;
    const detalles = JSON.stringify(await detallesDe(doc));
    expect(detalles).not.toContain('Secreto');
    expect(detalles).not.toContain('424242');
    expect(detalles).not.toContain('31337');
  });
});

describe('puerta de entrada de la RPC', () => {
  it('NO_AUTENTICADO: una sesión sin identidad', async () => {
    const r = await como(
      db,
      ids.usuario('admin@example.edu'),
      async (c) => {
        await c.exec(`SELECT set_config('request.jwt.claim.sub', '', true)`);
        return ingestar(c, completo);
      },
      async (c) => {
        await escenario(c, completo, { rol: 'admin', alcance: 'ninguno', email: 'admin@example.edu' });
      },
    );
    expect(r).toMatchObject({ ok: false, version_rpc: 1, codigo: 'NO_AUTENTICADO' });
  });

  it('SIN_PERFIL: usuario autenticado sin perfil', async () => {
    const sinPerfil = ids.usuario('sin.perfil@example.edu');
    const r = await llamarIngesta(db, sinPerfil, completo, {}, async (c) => {
      await c.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [sinPerfil, 'sin.perfil@example.edu']);
    });
    expect(r).toMatchObject({ ok: false, codigo: 'SIN_PERFIL' });
  });

  it('SIN_PERFIL: perfil inactivo', async () => {
    const r = await llamarIngesta(db, ids.usuario('inactivo@example.edu'), completo, {}, async (c) => {
      const { usuario } = await escenario(c, completo, { rol: 'tutor', email: 'inactivo@example.edu' });
      await c.query('UPDATE public.perfil SET activo = false WHERE user_id = $1', [usuario]);
    });
    expect(r).toMatchObject({ ok: false, codigo: 'SIN_PERFIL' });
  });

  it('SIN_PERMISO: el rol de lectura no carga y no escribe ninguna fila', async () => {
    const r = await como(
      db,
      ids.usuario('lectura.prueba@example.edu'),
      async (c) => {
        const respuesta = await ingestar(c, completo);
        await c.cambiarA('dueno');
        return { respuesta, filas: (await c.cuenta('public.snapshot')) + (await c.cuenta('public.resultado')) };
      },
      async (c) => {
        await escenario(c, completo, { rol: 'lectura', alcance: 'dictado', email: 'lectura.prueba@example.edu' });
      },
    );
    expect(r.respuesta).toMatchObject({ ok: false, codigo: 'SIN_PERMISO' });
    expect(r.filas).toBe(0);
  });

  const preparar = (rol = 'admin') => async (c: Cliente): Promise<void> => {
    await escenario(c, completo, { rol, alcance: 'ninguno', email: `${rol}.prueba@example.edu` });
  };
  const admin = ids.usuario('admin.prueba@example.edu');

  it('SNAPSHOT_DEMASIADO_GRANDE: más de 5 MiB, sin consultar el catálogo', async () => {
    const enorme = structuredClone(completo) as Documento & { extensiones: Record<string, unknown> };
    enorme.extensiones = { relleno: { texto: 'x'.repeat(6 * 1024 * 1024) } };
    const r = await llamarIngesta(db, admin, enorme, {}, preparar());
    expect(r).toMatchObject({ ok: false, codigo: 'SNAPSHOT_DEMASIADO_GRANDE' });
    const detalles = r.detalles as { bytes: number; maximo: number };
    expect(detalles.maximo).toBe(5 * 1024 * 1024);
    expect(detalles.bytes).toBeGreaterThan(5 * 1024 * 1024);
  });

  it('CONTRATO_DESCONOCIDO', async () => {
    const doc = { ...completo, contrato: 'otro.contrato' };
    expect(await llamarIngesta(db, admin, doc, {}, preparar())).toMatchObject({ ok: false, codigo: 'CONTRATO_DESCONOCIDO' });
  });

  it.each([['2.0.0'], ['1.1.0'], ['1.0'], ['uno'], ['01.0.0']])('VERSION_NO_SOPORTADA: %s', async (version) => {
    const doc = { ...completo, version };
    const r = await llamarIngesta(db, admin, doc, {}, preparar());
    expect(r).toMatchObject({ ok: false, codigo: 'VERSION_NO_SOPORTADA', detalles: { soportadas: ['1.0'] } });
  });

  it('una versión menor anterior o igual a la conocida se procesa (1.0.7)', async () => {
    const doc = { ...completo, version: '1.0.7' };
    expect(await llamarIngesta(db, admin, doc, {}, preparar())).toMatchObject({ ok: true });
  });

  it('FORMA_INVALIDA con la ruta del problema', async () => {
    const doc = structuredClone(completo);
    req(req(doc.comisiones[0].alumnos[1]).resultados[0]).cmid = 99999;
    const r = await llamarIngesta(db, admin, doc, {}, preparar());
    expect(r).toMatchObject({ ok: false, codigo: 'FORMA_INVALIDA' });
    expect(r.detalles).toContainEqual({
      ruta: '/comisiones/0/alumnos/1/resultados/0',
      problema: 'RESULTADO_ACTIVIDAD_INEXISTENTE',
    });
  });

  it.each([[[]], ['"texto"'], [5], [null]])('FORMA_INVALIDA: el documento no es un objeto (%j)', async (valor) => {
    const r = await como(
      db,
      admin,
      (c) =>
        c.valor<Record<string, unknown>>('SELECT public.ingestar_snapshot($1::jsonb) AS r', [
          valor === null ? 'null' : JSON.stringify(valor),
        ]),
      preparar(),
    );
    expect(r).toMatchObject({ ok: false, codigo: 'FORMA_INVALIDA' });
  });

  it('FECHA_CORTE_FUTURA: mañana se rechaza y dentro de 5 minutos se acepta', async () => {
    const manana = await variante(completo, (d) => {
      d.fecha_corte = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    });
    const r = await llamarIngesta(db, admin, manana, {}, preparar());
    expect(r).toMatchObject({ ok: false, codigo: 'FECHA_CORTE_FUTURA' });
    expect(typeof (r.detalles as { maximo: string }).maximo).toBe('string');
    const cerca = await variante(completo, (d) => {
      d.fecha_corte = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    });
    expect(await llamarIngesta(db, admin, cerca, {}, preparar())).toMatchObject({ ok: true });
  });

  it('la respuesta de error siempre trae ok falso, version_rpc, codigo y mensaje', async () => {
    const r = await llamarIngesta(db, admin, { ...completo, contrato: 'x' }, {}, preparar());
    expect(Object.keys(r).sort()).toEqual(['codigo', 'detalles', 'mensaje', 'ok', 'version_rpc']);
  });

  it('p_opciones que no es un objeto se ignora', async () => {
    const r = await como(
      db,
      admin,
      (c) => c.valor<Record<string, unknown>>(`SELECT public.ingestar_snapshot($1::jsonb, '"x"'::jsonb) AS r`, [JSON.stringify(completo)]),
      preparar(),
    );
    expect(r).toMatchObject({ ok: true });
  });
});

describe('permisos de la función y de las tablas de hechos', () => {
  it('anon no ejecuta la función', async () => {
    const error = await como(db, null, (c) => c.intentar(`SELECT public.ingestar_snapshot('{}'::jsonb)`));
    expect(error?.codigo).toBe(SQLSTATE.permisoDenegado);
  });

  it('authenticated no ejecuta las funciones internas', async () => {
    const internas = await comoDueno(db, (c) =>
      c.query<{ firma: string }>(
        `SELECT p.oid::regprocedure::text AS firma FROM pg_proc p
          WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE '\\_ingesta\\_%'`,
      ),
    );
    expect(internas.length).toBeGreaterThanOrEqual(10);
    await comoDueno(db, async (c) => {
      for (const { firma } of internas) {
        for (const rol of ['public', 'anon', 'authenticated'] as const) {
          const puede = await c.valor<boolean>(
            rol === 'public'
              ? `SELECT has_function_privilege('anon', '${firma}'::regprocedure, 'EXECUTE')`
              : `SELECT has_function_privilege('${rol}', '${firma}'::regprocedure, 'EXECUTE')`,
          );
          expect(puede, `${rol} ejecuta ${firma}`).toBe(false);
        }
      }
    });
  });

  it('el INSERT directo en resultado sigue denegado, también al administrador', async () => {
    const r = await como(
      db,
      ids.usuario('admin.prueba@example.edu'),
      async (c) => {
        return c.intentar(
          `INSERT INTO public.resultado (inscripcion_id, actividad_id, comision_id, entrega, correccion, snapshot_id)
           VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'entregada', 'pendiente', gen_random_uuid())`,
        );
      },
      async (c) => {
        await escenario(c, completo, { rol: 'admin', alcance: 'ninguno', email: 'admin.prueba@example.edu' });
      },
    );
    expect(r?.codigo).toBe(SQLSTATE.permisoDenegado);
  });

  it('el usuario no puede escribir hechos ni siquiera con una carga rechazada', async () => {
    const cuenta = await como(
      db,
      ids.usuario('tutor.prueba@example.edu'),
      async (c) => {
        const r = await ingestar(c, await rehacerHash({ ...completo, contrato: 'seguimiento.snapshot', version: '9.0.0' }));
        expect(r.ok).toBe(false);
        await c.cambiarA('dueno');
        return contarFilas(c);
      },
      async (c) => {
        await escenario(c, completo, { rol: 'tutor', email: 'tutor.prueba@example.edu' });
      },
    );
    expect(cuenta).toBe(0);
  });
});

async function contarFilas(c: Cliente): Promise<number> {
  let total = 0;
  for (const tabla of ['alumno', 'inscripcion', 'resultado', 'resultado_historial', 'estado_alumno', 'snapshot', 'actividad', 'docente_comision']) {
    total += await c.cuenta(`public.${tabla}`);
  }
  return total;
}
