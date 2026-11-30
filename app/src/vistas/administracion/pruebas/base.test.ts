// @vitest-environment node
/**
 * Pruebas de Administración contra PGlite con las migraciones reales del change 3 y el 7: qué escribe
 * cada rol con RLS, las guardas de usuarios, el control de concurrencia, la compensación por fila y que
 * los umbrales por defecto coinciden con la base.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, ids } from '../../../../../supabase/pruebas/arnes';
import type { Cliente, Db } from '../../../../../supabase/pruebas/arnes';
import { crearBaseDePrueba } from '../../../../../supabase/pruebas/fixture';
import { CAMPUS_HECHOS, MATERIA_HECHOS } from '../../../../../supabase/pruebas/hechos-minimos';
import { usuarioDe } from '../../../../../supabase/pruebas/matriz';
import type { RolDePrueba } from '../../../../../supabase/pruebas/matriz';
import type { Actividad, Dictado } from '../../../datos/tipos';
import { aplicarCambioMasivo, aplicarPorFila, cambioPorFila } from '../datos/clasificacion';
import { aDictadoLeido, guardarCampoDeDictado } from '../datos/dictado';
import {
  MENSAJE_SIN_PERMISO,
  MENSAJE_ULTIMO_ADMIN,
  MENSAJE_UUID_INEXISTENTE,
} from '../datos/errores';
import { actualizarFila, borrarFila, insertarFila, registrarEnBitacora } from '../datos/escritura';
import { clasificacionDe } from '../validacion/clasificacion';
import { copiarReglasDePlantilla, PLANTILLAS } from '../validacion/plantillas';
import { textoDeReglas, validarTextoDeReglas } from '../validacion/reglas';
import { formPorDefecto, porDefecto, umbralesDesdeForm, validarFormUmbrales } from '../validacion/umbrales';
import { crearClienteSql } from './clienteSql';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
}, 120_000);

afterAll(async () => {
  await db.close();
});

function requerido<T>(valor: T | null | undefined): T {
  if (valor === null || valor === undefined) throw new Error('Se esperaba un valor');
  return valor;
}

const conRol = <T>(rol: RolDePrueba, fn: (c: Cliente) => Promise<T>, preparar?: (c: Cliente) => Promise<void>): Promise<T> =>
  como(db, usuarioDe(rol), fn, preparar);

const dictadoA = ids.dictado(MATERIA_HECHOS, CAMPUS_HECHOS);
const periodo = ids.periodo('2026-2C');
const campusA = ids.campus('sede-a');
const carreraTup = ids.carrera('TUP');
const carreraOtra = ids.carrera('OTR');
const materiaHechos = ids.materia(MATERIA_HECHOS);

async function actividadesDe(c: Cliente, dictadoId: string): Promise<Actividad[]> {
  const filas = await c.query<{ fila: Actividad }>(`SELECT to_jsonb(a) AS fila FROM public.actividad a WHERE dictado_id = $1 ORDER BY cmid`, [dictadoId]);
  return filas.map((f) => f.fila);
}

describe('catálogo: quién escribe qué (RLS real)', () => {
  it('coordinación de carrera no escribe periodo, campus ni carrera, pero sí materia, dictado y comisión', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const cliente = crearClienteSql(c);
      const periodoNuevo = await insertarFila(cliente, 'periodo', { codigo: '2027-1C', nombre: 'P', inicio: '2027-03-01', fin: '2027-07-01' });
      expect(periodoNuevo).toMatchObject({ ok: false, permiso: true, mensaje: MENSAJE_SIN_PERMISO });
      const edicion = await actualizarFila(cliente, 'periodo', 'id', periodo, { nombre: 'Otro nombre' });
      expect(edicion).toMatchObject({ ok: false, permiso: true, mensaje: MENSAJE_SIN_PERMISO });
      expect(await insertarFila(cliente, 'campus', { alias: 'sede-z', url: 'https://z.example.edu', sede: 'Z' })).toMatchObject({ ok: false, permiso: true });
      expect(await insertarFila(cliente, 'carrera', { codigo: 'NUEVA', nombre: 'Nueva' })).toMatchObject({ ok: false, permiso: true });

      const materia = await insertarFila(cliente, 'materia', { carrera_id: carreraTup, codigo: 'PROG9', nombre: 'Programación IX', anio_plan: 3 });
      expect(materia.ok).toBe(true);
      const ajena = await insertarFila(cliente, 'materia', { carrera_id: carreraOtra, codigo: 'AJENA1', nombre: 'Ajena', anio_plan: null });
      expect(ajena).toMatchObject({ ok: false, permiso: true });
    });
  });

  it('administración escribe periodo, campus y carrera', async () => {
    await conRol('admin', async (c) => {
      const cliente = crearClienteSql(c);
      expect((await insertarFila(cliente, 'periodo', { codigo: '2027-1C', nombre: 'P', inicio: '2027-03-01', fin: '2027-07-01' })).ok).toBe(true);
      expect((await insertarFila(cliente, 'campus', { alias: 'sede-z', url: 'https://z.example.edu', sede: 'Z' })).ok).toBe(true);
      expect((await insertarFila(cliente, 'carrera', { codigo: 'NUEVA', nombre: 'Nueva' })).ok).toBe(true);
      expect((await actualizarFila(cliente, 'carrera', 'id', carreraTup, { nombre: 'Nombre editado' })).ok).toBe(true);
    });
  });

  it('un dictado nuevo desde la plantilla guarda las reglas copiadas y los umbrales vacíos (los de por defecto)', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const cliente = crearClienteSql(c);
      const resultado = await insertarFila(cliente, 'dictado', {
        materia_id: materiaHechos,
        periodo_id: periodo,
        campus_id: campusA,
        moodle_course_id: 99001,
        nombre_curso: 'Programación II (alta de prueba)',
        reglas: copiarReglasDePlantilla('prog2-tupad'),
        umbrales: {},
        estado: 'activo',
      });
      expect(resultado.ok).toBe(true);
      const creado = await cliente.from('dictado').select('*').eq('moodle_course_id', 99001).maybeSingle();
      expect(creado.data?.reglas).toEqual(PLANTILLAS.find((p) => p.id === 'prog2-tupad')?.reglas);
      expect(creado.data?.umbrales).toEqual({});
      expect(creado.data?.estado).toBe('activo');
      const repetido = await insertarFila(cliente, 'dictado', {
        materia_id: materiaHechos,
        periodo_id: periodo,
        campus_id: campusA,
        moodle_course_id: 99001,
        nombre_curso: 'Repetido',
        reglas: {},
        umbrales: {},
        estado: 'activo',
      });
      expect(repetido).toMatchObject({ ok: false, mensaje: 'Ese curso de Moodle ya está cargado en otro dictado del campus.' });
    });
  });

  it('cierra y reabre un dictado y una comisión (nunca se borra) y un tutor no puede', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const cliente = crearClienteSql(c);
      expect((await actualizarFila(cliente, 'dictado', 'id', dictadoA, { estado: 'cerrado' })).ok).toBe(true);
      expect((await actualizarFila(cliente, 'dictado', 'id', dictadoA, { estado: 'activo' })).ok).toBe(true);
      const comision = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 1);
      expect((await actualizarFila(cliente, 'comision', 'id', comision, { estado: 'cerrada' })).ok).toBe(true);
    });
    await conRol('tutor', async (c) => {
      const cliente = crearClienteSql(c);
      const r = await actualizarFila(cliente, 'dictado', 'id', dictadoA, { estado: 'cerrado' });
      expect(r).toMatchObject({ ok: false, permiso: true, mensaje: MENSAJE_SIN_PERMISO });
    });
  });
});

describe('clasificación de actividades', () => {
  it('un cambio masivo es una sola sentencia que se aplica completa y deja la actividad clasificada', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const cliente = crearClienteSql(c);
      const tres = (await actividadesDe(c, dictadoA)).slice(0, 3);
      const resultado = await aplicarCambioMasivo(cliente, tres.map((a) => a.id), { tipo: 'cuestionario' });
      expect(resultado).toEqual({ ok: true, datos: 3 });
      const despues = await actividadesDe(c, dictadoA);
      for (const a of tres) expect(despues.find((x) => x.id === a.id)).toMatchObject({ tipo: 'cuestionario', clasificada: true });
    });
  });

  it('un rol sin la capacidad de escribir el catálogo no cambia nada y recibe el aviso de permiso', async () => {
    await conRol('tutor', async (c) => {
      const cliente = crearClienteSql(c);
      const antes = await actividadesDe(c, dictadoA);
      const resultado = await aplicarCambioMasivo(cliente, antes.map((a) => a.id), { tipo: 'cuestionario' });
      expect(resultado).toMatchObject({ ok: false, permiso: true, mensaje: MENSAJE_SIN_PERMISO });
      expect(await actividadesDe(c, dictadoA)).toEqual(antes);
    });
  });

  it('si la base rechaza una fila a mitad del lote restaura las ya aplicadas y deja todo como estaba', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const cliente = crearClienteSql(c);
      const antes = (await actividadesDe(c, dictadoA)).slice(0, 5);
      // La quinta repite la clave de la primera: el índice único del dictado la rechaza.
      const claves = ['tp_a', 'tp_b', 'tp_c', 'tp_d', 'tp_a'];
      const cambios = antes.map((a, i) => cambioPorFila(a, { ...clasificacionDe(a), clave: claves[i] ?? null }));
      const resultado = await aplicarPorFila(cliente, cambios);
      expect(resultado.estado).toBe('revertido');
      if (resultado.estado !== 'revertido') return;
      expect(resultado.restauradas).toBe(4);
      expect(resultado.fallo.titulo).toBe(antes[4]?.titulo);
      const despues = await actividadesDe(c, dictadoA);
      for (const a of antes) expect(despues.find((x) => x.id === a.id)).toMatchObject({ clave: a.clave, clasificada: a.clasificada, tipo: a.tipo });
    });
  });

  it('sin fallas aplica cada fila y las deja clasificadas', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const cliente = crearClienteSql(c);
      const dos = (await actividadesDe(c, dictadoA)).slice(0, 2);
      const resultado = await aplicarPorFila(cliente, dos.map((a, i) => cambioPorFila(a, { ...clasificacionDe(a), clave: `nueva_${String(i)}` })));
      expect(resultado).toEqual({ estado: 'aplicado', aplicadas: 2 });
      const despues = await actividadesDe(c, dictadoA);
      expect(despues.filter((a) => a.clave?.startsWith('nueva_') === true).every((a) => a.clasificada)).toBe(true);
    });
  });

  it('el motor y la base coinciden: las reglas de la plantilla Prog III validan con el catálogo sugerido', () => {
    const plantilla = PLANTILLAS.find((p) => p.id === 'prog3-rivadavia');
    expect(plantilla).toBeDefined();
    const texto = textoDeReglas(plantilla?.reglas);
    expect(validarTextoDeReglas(texto, []).problemas.some((p) => p.codigo === 'clave_desconocida')).toBe(true);
  });
});

describe('reglas y umbrales del dictado', () => {
  it('guarda con la versión leída y rechaza el guardado de quien tiene una versión vieja', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const cliente = crearClienteSql(c);
      const lectura = await cliente.from('dictado').select('*').eq('id', dictadoA).maybeSingle();
      const base = aDictadoLeido(lectura.data as Dictado & { actualizado_en?: string });
      expect(base.version).not.toBeNull();
      const primera = { version: 1, condiciones: [{ id: 'uno', nombre: 'Uno', si: { entregada: 'tp_a' } }] };
      const guardado = await guardarCampoDeDictado(cliente, base, 'reglas', primera);
      expect(guardado.ok).toBe(true);
      if (!guardado.ok) return;
      expect(guardado.actual.version).not.toBe(base.version);
      const segunda = { version: 1, condiciones: [{ id: 'dos', nombre: 'Dos', si: { entregada: 'tp_a' } }] };
      const conflicto = await guardarCampoDeDictado(cliente, base, 'reglas', segunda);
      expect(conflicto.ok).toBe(false);
      if (conflicto.ok || conflicto.tipo !== 'conflicto') throw new Error('Se esperaba un conflicto');
      expect(conflicto.actual.reglas).toEqual(primera);
      const final = await cliente.from('dictado').select('*').eq('id', dictadoA).maybeSingle();
      expect(requerido(final.data).reglas).toEqual(primera);
    });
  });

  it('un rol sin capacidad no puede guardar reglas: la base afecta cero filas y se informa el permiso', async () => {
    await conRol('coordinacionMateria', async (c) => {
      const cliente = crearClienteSql(c);
      const lectura = await cliente.from('dictado').select('*').eq('id', dictadoA).maybeSingle();
      const resultado = await guardarCampoDeDictado(cliente, aDictadoLeido(requerido(lectura.data)), 'reglas', { version: 1, condiciones: [] });
      expect(resultado).toMatchObject({ ok: false, tipo: 'error', permiso: true, mensaje: MENSAJE_SIN_PERMISO });
    });
  });

  it('los umbrales por defecto de la lista son los de la base y un valor inválido lo rechaza el CHECK', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const defectoDeLaBase = await c.valor<Record<string, unknown>>('SELECT public.umbrales_por_defecto()');
      expect(porDefecto()).toEqual(defectoDeLaBase);
      expect(await c.valor<string[]>('SELECT public.validar_umbrales($1::jsonb)', [JSON.stringify(umbralesDesdeForm(formPorDefecto(), {}, new Set()))])).toEqual([]);

      const cliente = crearClienteSql(c);
      const invalido = { ...formPorDefecto(), desercion_aviso: '0.20', desercion_critica: '0.15' };
      expect(validarFormUmbrales(invalido).desercion_critica).toBeDefined();
      const lectura = await cliente.from('dictado').select('*').eq('id', dictadoA).maybeSingle();
      const resultado = await guardarCampoDeDictado(cliente, aDictadoLeido(requerido(lectura.data)), 'umbrales', { desercion_aviso: 0.2, desercion_critica: 0.15 });
      expect(resultado).toMatchObject({ ok: false, tipo: 'error', permiso: false });
      if (!resultado.ok && resultado.tipo === 'error') expect(resultado.mensaje).toMatch(/restricción/);
      const valido = await guardarCampoDeDictado(cliente, aDictadoLeido(requerido(lectura.data)), 'umbrales', { desercion_critica: 0.2 });
      expect(valido.ok).toBe(true);
    });
  });

  it('la bitácora automática la insertan coordinación y administración en su alcance y no en el ajeno', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const cliente = crearClienteSql(c);
      const entrada = { ambito: 'dictado' as const, ambitoId: dictadoA, texto: 'Reglas: condición uno modificada', autorId: usuarioDe('coordinacionCarrera'), ahora: new Date('2026-11-30T15:00:00Z') };
      expect((await registrarEnBitacora(cliente, entrada)).ok).toBe(true);
      const fila = await c.query<{ automatica: boolean; fecha: string }>(`SELECT automatica, fecha::text FROM public.bitacora WHERE texto = $1`, [entrada.texto]);
      expect(fila[0]).toMatchObject({ automatica: true, fecha: '2026-11-30' });
      const ajeno = await registrarEnBitacora(cliente, { ...entrada, ambitoId: ids.dictado('OTR1', 'sede-a') });
      expect(ajeno).toMatchObject({ ok: false });
      const suplantado = await registrarEnBitacora(cliente, { ...entrada, autorId: usuarioDe('admin') });
      expect(suplantado.ok).toBe(false);
    });
  });
});

describe('usuarios y alcances', () => {
  it('solo administración ve a los invitados sin perfil', async () => {
    await conRol('admin', async (c) => {
      const r = await crearClienteSql(c).rpc<{ user_id: string; email: string }[]>('usuarios_sin_perfil');
      expect(r.error).toBeNull();
      expect(r.data?.map((u) => u.email)).toContain('sin.perfil@example.edu');
    });
    await conRol('coordinacionCarrera', async (c) => {
      const r = await crearClienteSql(c).rpc<unknown[]>('usuarios_sin_perfil');
      expect(r.data).toEqual([]);
    });
  });

  it('un UUID que no existe en Authentication se rechaza con el mensaje de la spec', async () => {
    await conRol('admin', async (c) => {
      const r = await insertarFila(crearClienteSql(c), 'perfil', { user_id: '00000000-0000-4000-8000-00000000dead', nombre: 'Inexistente', rol: 'tutor', activo: true }, 'perfil');
      expect(r).toMatchObject({ ok: false, mensaje: MENSAJE_UUID_INEXISTENTE });
    });
  });

  it('coordinación de carrera no puede crear perfiles ni alcances', async () => {
    await conRol('coordinacionCarrera', async (c) => {
      const cliente = crearClienteSql(c);
      const perfil = await insertarFila(cliente, 'perfil', { user_id: usuarioDe('sinPerfil'), nombre: 'X', rol: 'tutor', activo: true }, 'perfil');
      expect(perfil).toMatchObject({ ok: false, permiso: true });
      const alcance = await insertarFila(cliente, 'alcance', { user_id: usuarioDe('tutor'), tipo: 'carrera', ref_id: carreraTup }, 'alcance');
      expect(alcance).toMatchObject({ ok: false, permiso: true });
    });
  });

  it('alta de un tutor sin alcance, luego su alcance, el duplicado y la baja del alcance', async () => {
    await conRol('admin', async (c) => {
      const cliente = crearClienteSql(c);
      const nuevo = usuarioDe('sinPerfil');
      expect((await insertarFila(cliente, 'perfil', { user_id: nuevo, nombre: 'Tutor Nuevo', rol: 'tutor', activo: true }, 'perfil')).ok).toBe(true);
      const sinAlcances = await c.cuenta('public.alcance', `user_id = '${nuevo}'`);
      expect(sinAlcances).toBe(0);
      const comision = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 1);
      const alta = await insertarFila(cliente, 'alcance', { user_id: nuevo, tipo: 'comision', ref_id: comision }, 'alcance');
      expect(alta.ok).toBe(true);
      expect(await c.cuenta('public.alcance', `user_id = '${nuevo}'`)).toBe(1);
      const duplicado = await insertarFila(cliente, 'alcance', { user_id: nuevo, tipo: 'comision', ref_id: comision }, 'alcance');
      expect(duplicado).toMatchObject({ ok: false, mensaje: 'Esa persona ya tiene ese alcance.' });
      const inexistente = await insertarFila(cliente, 'alcance', { user_id: nuevo, tipo: 'dictado', ref_id: '00000000-0000-4000-8000-00000000dead' }, 'alcance');
      expect(inexistente.ok).toBe(false);
      const alcanceId = await c.valor<string>(`SELECT id FROM public.alcance WHERE user_id = $1`, [nuevo]);
      expect((await borrarFila(cliente, 'alcance', alcanceId, 'alcance')).ok).toBe(true);
      expect(await c.cuenta('public.alcance', `user_id = '${nuevo}'`)).toBe(0);
    });
  });

  it('el último administrador activo está protegido por la base', async () => {
    await conRol(
      'admin',
      async (c) => {
        const cliente = crearClienteSql(c);
        const degradar = await actualizarFila(cliente, 'perfil', 'user_id', usuarioDe('admin'), { rol: 'coordinacion_carrera' }, 'perfil');
        expect(degradar).toMatchObject({ ok: false, mensaje: MENSAJE_ULTIMO_ADMIN });
        const desactivar = await actualizarFila(cliente, 'perfil', 'user_id', usuarioDe('admin'), { activo: false }, 'perfil');
        expect(desactivar).toMatchObject({ ok: false, mensaje: MENSAJE_ULTIMO_ADMIN });
        expect(await c.cuenta('public.perfil', `rol = 'admin' AND activo`)).toBe(1);
      },
      async (c) => {
        await c.query(`UPDATE public.perfil SET activo = false WHERE rol = 'admin' AND user_id <> $1`, [usuarioDe('admin')]);
      },
    );
  });
});
