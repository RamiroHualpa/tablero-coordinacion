/**
 * Ingesta (change 4): catálogo descubierto y alcance. Qué se crea, qué se actualiza y qué se
 * rechaza a partir de un snapshot, y quién puede cargar qué.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, crearBase, ids, type Cliente, type Db } from './arnes';
import {
  contarHechos,
  escalarSnapshot,
  escenario,
  idComisionDeDocumento,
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

/** Documento de `varias` con solo las comisiones indicadas (y el hash rehecho). */
function soloGrupos(grupos: number[]): Promise<Documento> {
  return variante(varias, (d) => {
    d.comisiones = d.comisiones.filter((c) => grupos.includes(c.moodle_group_id)) as Documento['comisiones'];
  });
}

/** Ejecuta `fn` como un usuario preparado con `escenario` y hace que `cuenta` mida con el dueño. */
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

describe('campus y dictado registrados de antemano', () => {
  it('CAMPUS_NO_REGISTRADO: el alias no existe y no se crea nada', async () => {
    const doc = await variante(completo, (d) => { d.campus.alias = 'campus-nuevo'; });
    await ejecutar(completo, { rol: 'admin', alcance: 'ninguno' }, async (c, u) => {
      const antes = await hechos(c, u);
      const r = await ingestar(c, doc);
      expect(r).toMatchObject({ ok: false, codigo: 'CAMPUS_NO_REGISTRADO' });
      expect(await hechos(c, u)).toEqual(antes);
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.campus')).toBe(1);
    });
  });

  it('DICTADO_NO_REGISTRADO: curso nuevo; el catálogo no cambia', async () => {
    const doc = await variante(completo, (d) => { d.dictado.moodle_course_id = 777; });
    await ejecutar(completo, { rol: 'admin', alcance: 'ninguno' }, async (c) => {
      const r = await ingestar(c, doc);
      expect(r).toMatchObject({ ok: false, codigo: 'DICTADO_NO_REGISTRADO' });
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.dictado')).toBe(1);
      expect(await c.cuenta('public.snapshot')).toBe(0);
    });
  });

  it('DICTADO_INCONSISTENTE: materia, periodo y carrera distintos', async () => {
    const casos: [(d: Documento) => void, string][] = [
      [(d) => { d.dictado.materia_codigo = 'PROG4'; }, 'materia_codigo'],
      [(d) => { d.dictado.periodo = '2026-1C'; }, 'periodo'],
      [(d) => { d.dictado.carrera_codigo = 'OTR'; }, 'carrera_codigo'],
    ];
    for (const [cambiar, campo] of casos) {
      const doc = await variante(completo, cambiar);
      await ejecutar(completo, { rol: 'admin', alcance: 'ninguno' }, async (c) => {
        const r = await ingestar(c, doc);
        expect(r, campo).toMatchObject({ ok: false, codigo: 'DICTADO_INCONSISTENTE', detalles: { campo } });
      });
    }
  });

  it('un documento sin carrera_codigo no se compara con la carrera', async () => {
    const doc = await variante(completo, (d) => { delete (d.dictado as { carrera_codigo?: string }).carrera_codigo; });
    await ejecutar(completo, { rol: 'admin', alcance: 'ninguno' }, async (c) => {
      expect(await ingestar(c, doc)).toMatchObject({ ok: true });
    });
  });

  it('DICTADO_CERRADO', async () => {
    await ejecutar(completo, { rol: 'admin', alcance: 'ninguno', catalogo: { estado: 'cerrado' } }, async (c) => {
      expect(await ingestar(c, completo)).toMatchObject({ ok: false, codigo: 'DICTADO_CERRADO' });
    });
  });
});

describe('alcance sobre las comisiones (todo o nada)', () => {
  it('el tutor sube su propia comisión', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, completo);
      expect(r).toMatchObject({ ok: true, duplicado: false });
      expect(r.snapshots).toHaveLength(1);
    });
  });

  it('SIN_ALCANCE: un tutor sube otra comisión del mismo dictado y no cambia ninguna tabla', async () => {
    const doc = await soloGrupos([9102]);
    await ejecutar(varias, { alcance: 'comision', grupos: [9101] }, async (c, u) => {
      const antes = await hechos(c, u);
      const r = await ingestar(c, doc);
      expect(r).toMatchObject({ ok: false, codigo: 'SIN_ALCANCE' });
      expect(JSON.stringify(r)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
      expect(await hechos(c, u)).toEqual(antes);
    });
  });

  it('SIN_ALCANCE: un documento con A y B, con alcance solo sobre A, no actualiza ni A', async () => {
    await ejecutar(varias, { alcance: 'comision', grupos: [9101] }, async (c, u) => {
      const antes = await hechos(c, u);
      const r = await ingestar(c, varias);
      expect(r).toMatchObject({ ok: false, codigo: 'SIN_ALCANCE' });
      expect(await hechos(c, u)).toEqual(antes);
    });
  });

  it('el tutor con alcance sobre A y B sube un documento con las dos', async () => {
    await ejecutar(varias, { alcance: 'comision', grupos: [9101, 9102, 9103] }, async (c) => {
      const r = await ingestar(c, varias);
      expect(r).toMatchObject({ ok: true });
      expect(r.snapshots?.map((s) => s.moodle_group_id)).toEqual([9101, 9102, 9103]);
    });
  });

  it('coordinación de materia (alcance de dictado) sube cualquier comisión del dictado', async () => {
    await ejecutar(varias, { rol: 'coordinacion_materia', alcance: 'dictado', comisiones: true }, async (c) => {
      expect(await ingestar(c, varias)).toMatchObject({ ok: true });
    });
  });

  it('coordinación de carrera sube cualquier comisión de su carrera', async () => {
    await ejecutar(varias, { rol: 'coordinacion_carrera', alcance: 'carrera', comisiones: true }, async (c) => {
      expect(await ingestar(c, varias)).toMatchObject({ ok: true });
    });
  });

  it('una coordinación de otra carrera no tiene alcance', async () => {
    await ejecutar(varias, { rol: 'coordinacion_carrera', alcance: 'ninguno', comisiones: true }, async (c, u) => {
      await c.cambiarA('dueno');
      const otra = ids.carrera('OTRA');
      await c.query('INSERT INTO public.carrera (id, codigo, nombre) VALUES ($1, $2, $3)', [otra, 'OTRA', 'Otra (ficticia)']);
      await c.query('INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, $2, $3)', [u, 'carrera', otra]);
      await c.cambiarA(u);
      expect(await ingestar(c, varias)).toMatchObject({ ok: false, codigo: 'SIN_ALCANCE' });
    });
  });

  it('el administrador sube cualquier comisión', async () => {
    await ejecutar(varias, { rol: 'admin', alcance: 'ninguno', comisiones: true }, async (c) => {
      expect(await ingestar(c, varias)).toMatchObject({ ok: true });
    });
  });
});

describe('comisiones nuevas', () => {
  it('COMISION_NO_REGISTRADA: un tutor sube un grupo que no está registrado', async () => {
    const preparado = await soloGrupos([9101]);
    await ejecutar(preparado, { alcance: 'comision' }, async (c, u) => {
      // El tutor tiene alcance sobre 9101; el documento trae además 9102 sin registrar.
      await c.cambiarA('dueno');
      await c.query('DELETE FROM public.comision WHERE moodle_group_id = 9102');
      await c.cambiarA(u);
      const r = await ingestar(c, await soloGrupos([9101, 9102]));
      expect(r).toMatchObject({ ok: false, codigo: 'COMISION_NO_REGISTRADA', detalles: { moodle_group_id: 9102 } });
    });
  });

  it('coordinación descubre una comisión: se crea activa y se carga', async () => {
    await ejecutar(completo, { rol: 'coordinacion_materia', alcance: 'dictado' }, async (c) => {
      const r = await ingestar(c, completo);
      expect(r).toMatchObject({ ok: true });
      expect(r.snapshots?.[0]?.resumen.comision_nueva).toBe(true);
      await c.cambiarA('dueno');
      const filas = await c.query<{ estado: string; nombre: string }>(
        'SELECT estado, nombre FROM public.comision WHERE moodle_group_id = 9101',
      );
      expect(filas).toEqual([{ estado: 'activa', nombre: completo.comisiones[0].nombre }]);
    });
  });

  it('una comisión que ya existe no figura como nueva', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, completo);
      expect(r.snapshots?.[0]?.resumen.comision_nueva).toBe(false);
    });
  });
});

describe('actividades', () => {
  it('primera carga de un dictado: 15 actividades nuevas, sin clasificar y excluidas', async () => {
    const doc = await escalarSnapshot(completo, 5, { actividades: 15 });
    await ejecutar(doc, { alcance: 'comision' }, async (c) => {
      const r = await ingestar(c, doc);
      expect(r.snapshots?.[0]?.resumen.actividades).toEqual({ total: 15, nuevas: 15, actualizadas: 0, sin_clasificar: 15 });
      expect(r.snapshots?.[0]?.resumen.resultados.total).toBe(75);
      await c.cambiarA('dueno');
      const filas = await c.query(
        `SELECT clasificada, incluida, tipo, obligatoria, clave, aprobacion_min FROM public.actividad`,
      );
      expect(filas).toHaveLength(15);
      for (const f of filas) {
        expect(f).toEqual({ clasificada: false, incluida: false, tipo: 'otro', obligatoria: false, clave: null, aprobacion_min: null });
      }
      expect(await c.cuenta('public.resultado')).toBe(75);
    });
  });

  it('una actividad nueva a mitad de periodo aparece sin clasificar y las clasificadas se conservan', async () => {
    const corte2 = await variante(completo, (d) => {
      d.fecha_corte = '2026-11-27T10:00:00-03:00';
      d.generado.en = '2026-11-27T10:00:05-03:00';
      d.actividades.push({ cmid: 90004, modulo: 'assign', titulo: 'TP nuevo', seccion: 'Unidad 2', vence: null, nota_max: 100, escala: null, visible: true });
      for (const a of d.comisiones[0].alumnos) {
        a.resultados.push({ cmid: 90004, entrega: 'sin_entrega', entregada_en: null, correccion: 'pendiente', nota: null, nota_texto: null, calificada_en: null });
      }
    });
    await ejecutar(completo, { alcance: 'comision' }, async (c, u) => {
      await ingestar(c, completo);
      await c.cambiarA('dueno');
      await c.exec(`UPDATE public.actividad SET tipo = 'tp', clave = 'tp_u1', incluida = true, clasificada = true WHERE cmid = 90001`);
      await c.cambiarA(u);
      const r = await ingestar(c, corte2);
      expect(r.snapshots?.[0]?.resumen.actividades).toEqual({ total: 4, nuevas: 1, actualizadas: 0, sin_clasificar: 3 });
      await c.cambiarA('dueno');
      const filas = await c.query<{ cmid: number; clasificada: boolean; tipo: string }>(
        'SELECT cmid, clasificada, tipo FROM public.actividad ORDER BY cmid',
      );
      expect(filas).toEqual([
        { cmid: 90001, clasificada: true, tipo: 'tp' },
        { cmid: 90002, clasificada: false, tipo: 'otro' },
        { cmid: 90003, clasificada: false, tipo: 'otro' },
        { cmid: 90004, clasificada: false, tipo: 'otro' },
      ]);
    });
  });

  it('la clasificación no se pisa al reingestar con otro corte', async () => {
    const corte2 = await variante(completo, (d) => { d.fecha_corte = '2026-11-27T10:00:00-03:00'; });
    await ejecutar(completo, { rol: 'coordinacion_materia', alcance: 'dictado' }, async (c, u) => {
      await ingestar(c, completo);
      await c.cambiarA('dueno');
      await c.exec(
        `UPDATE public.actividad SET tipo = 'tp', clave = 'tp_u1', obligatoria = true, aprobacion_min = 60,
                incluida = true, clasificada = true WHERE cmid = 90001`,
      );
      await c.cambiarA(u);
      expect(await ingestar(c, corte2)).toMatchObject({ ok: true });
      await c.cambiarA('dueno');
      const fila = await c.query(
        `SELECT tipo, clave, obligatoria, aprobacion_min::int AS min, incluida, clasificada FROM public.actividad WHERE cmid = 90001`,
      );
      expect(fila).toEqual([{ tipo: 'tp', clave: 'tp_u1', obligatoria: true, min: 60, incluida: true, clasificada: true }]);
    });
  });

  it('coordinación corrige un vencimiento: queda el nuevo y el resumen informa una actualizada', async () => {
    const corte2 = await variante(completo, (d) => {
      d.fecha_corte = '2026-11-27T10:00:00-03:00';
      req(d.actividades[0]).vence = '2026-09-08T23:59:00-03:00';
    });
    await ejecutar(completo, { rol: 'coordinacion_materia', alcance: 'dictado' }, async (c, u) => {
      await ingestar(c, completo);
      await c.cambiarA('dueno');
      await c.exec(`UPDATE public.actividad SET tipo = 'tp', clave = 'tp_u1', obligatoria = true, incluida = true, clasificada = true WHERE cmid = 90001`);
      await c.cambiarA(u);
      const r = await ingestar(c, corte2);
      expect(r.snapshots?.[0]?.resumen.actividades).toMatchObject({ nuevas: 0, actualizadas: 1 });
      await c.cambiarA('dueno');
      const vence = await c.valor<string>(`SELECT to_char(vence AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI') FROM public.actividad WHERE cmid = 90001`);
      expect(vence).toBe('2026-09-09T02:59');
      // Actualizar los datos de origen no toca la clasificación.
      const clasificacion = await c.query(`SELECT tipo, clave, obligatoria, incluida, clasificada FROM public.actividad WHERE cmid = 90001`);
      expect(clasificacion).toEqual([{ tipo: 'tp', clave: 'tp_u1', obligatoria: true, incluida: true, clasificada: true }]);
    });
  });

  it('un tutor con otra vista del curso no cambia títulos ni recibe error', async () => {
    const corte2 = await variante(completo, (d) => {
      d.fecha_corte = '2026-11-27T10:00:00-03:00';
      req(d.actividades[0]).titulo = 'Título distinto';
      req(d.actividades[0]).visible = false;
    });
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      await ingestar(c, completo);
      const r = await ingestar(c, corte2);
      expect(r).toMatchObject({ ok: true });
      expect(r.snapshots?.[0]?.resumen.actividades.actualizadas).toBe(0);
      await c.cambiarA('dueno');
      const fila = await c.query<{ titulo: string; visible: boolean }>('SELECT titulo, visible FROM public.actividad WHERE cmid = 90001');
      expect(fila).toEqual([{ titulo: req(completo.actividades[0]).titulo, visible: true }]);
    });
  });

  it('una escala se guarda como objeto y la ausencia de escala como nulo', async () => {
    const doc = leerEjemplo('validos/escala_no_numerica.json');
    await ejecutar(doc, { alcance: 'comision' }, async (c) => {
      expect(await ingestar(c, doc)).toMatchObject({ ok: true });
      await c.cambiarA('dueno');
      const filas = await c.query<{ cmid: number; escala: unknown }>('SELECT cmid, escala FROM public.actividad ORDER BY cmid');
      expect(filas.some((f) => f.escala === null)).toBe(true);
      expect(filas.some((f) => typeof f.escala === 'object' && f.escala !== null)).toBe(true);
    });
  });
});

describe('docentes de la comisión', () => {
  it('el conjunto del documento reemplaza al guardado y actualiza nombre y rol', async () => {
    const corte2 = await variante(completo, (d) => {
      d.fecha_corte = '2026-11-27T10:00:00-03:00';
      d.comisiones[0].docentes = [
        { moodle_user_id: 900002, nombre: 'Docente Ficticia, Dos Renombrada', rol: 'tutor' },
        { moodle_user_id: 900003, nombre: 'Docente Ficticio, Tres', rol: 'coordinador' },
      ];
    });
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      const r1 = await ingestar(c, completo);
      expect(r1.snapshots?.[0]?.resumen.docentes).toBe(2);
      await ingestar(c, corte2);
      await c.cambiarA('dueno');
      const filas = await c.query<{ moodle_user_id: number; nombre: string; rol: string }>(
        'SELECT moodle_user_id, nombre, rol FROM public.docente_comision ORDER BY moodle_user_id',
      );
      expect(filas).toEqual([
        { moodle_user_id: 900002, nombre: 'Docente Ficticia, Dos Renombrada', rol: 'tutor' },
        { moodle_user_id: 900003, nombre: 'Docente Ficticio, Tres', rol: 'coordinador' },
      ]);
    });
  });
});

describe('contenido no previsto', () => {
  it('las extensiones se ignoran: la carga se aplica y nada se guarda', async () => {
    const doc = leerEjemplo('validos/con_extensiones.json');
    await ejecutar(doc, { alcance: 'comision' }, async (c) => {
      expect(await ingestar(c, doc)).toMatchObject({ ok: true });
      await c.cambiarA('dueno');
      const rastro = await c.valor<number>(
        `SELECT (SELECT count(*) FROM public.snapshot WHERE resumen::text ~ 'tutor_n4|planilla_turnos|episodios')
              + (SELECT count(*) FROM public.snapshot WHERE coalesce(errores::text, '') ~ 'tutor_n4')
              + (SELECT count(*) FROM public.alumno WHERE apellido || nombres ~ 'tutor_n4')
              + (SELECT count(*) FROM public.actividad WHERE titulo ~ 'tutor_n4')`,
      );
      expect(rastro).toBe(0);
      expect(await c.cuenta('public.resultado')).toBe(15);
    });
  });

  it('propiedades que el contrato no define (por ejemplo un correo) no se guardan', async () => {
    const doc = await variante(completo, (d) => {
      (d.comisiones[0].alumnos[0] as unknown as Record<string, unknown>).email = 'alguien@example.edu';
    });
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      expect(await ingestar(c, doc)).toMatchObject({ ok: true });
      await c.cambiarA('dueno');
      const hay = await c.valor<boolean>(
        `SELECT EXISTS (SELECT 1 FROM public.alumno a WHERE row_to_json(a)::text LIKE '%alguien@example.edu%')`,
      );
      expect(hay).toBe(false);
    });
  });
});

// El identificador de una comisión del documento es estable (lo usan otras pruebas).
describe('ayudante de identificadores', () => {
  it('idComisionDeDocumento coincide con la comisión que registra el escenario', async () => {
    await ejecutar(completo, { alcance: 'comision' }, async (c) => {
      await c.cambiarA('dueno');
      const dictado = await c.valor<string>('SELECT id::text FROM public.dictado');
      const comision = await c.valor<string>('SELECT id::text FROM public.comision');
      expect(comision).toBe(idComisionDeDocumento(dictado, 9101));
    });
  });
});
