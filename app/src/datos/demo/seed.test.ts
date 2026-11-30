/**
 * Pruebas de los seeds del modo demo: `seed.json` (el de las pruebas de la aplicación) y
 * `seed-presentacion.json` (el del demo publicado, calibrado con cifras agregadas reales). Forma,
 * procedencia sintética (guardia de datos personales), cantidades, cobertura de estados de la interfaz
 * e integridad referencial. Los producen `npm run seed:generar -w app` y
 * `npm run seed:generar:presentacion -w app` (ver `app/scripts/`).
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { validarReglas } from '../../reglas';
import type { ActividadCatalogo } from '../../reglas';
import { NOMBRES_DE_TABLA } from '../tipos';
import type { TablasDatos } from '../tipos';

interface Seed {
  meta: { version: number; generado_por: string; semilla: number; referencia: string; descripcion: string };
  usuarios: { id: string; email: string; nombre: string }[];
  perfiles_demo: { clave: string; user_id: string; etiqueta: string }[];
  tablas: { [N in keyof TablasDatos]: TablasDatos[N][] };
}

const DIA = 86_400_000;

const raiz = resolve(import.meta.dirname, '../../../..');
const fuenteNombres = readFileSync(resolve(raiz, 'herramientas/generador_sintetico/nombres.py'), 'utf8');

function palabras(nombreLista: string): Set<string> {
  const inicio = fuenteNombres.indexOf(`${nombreLista}:`);
  const bloque = fuenteNombres.slice(inicio, fuenteNombres.indexOf(').split()', inicio));
  const cadenas = [...bloque.matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? '');
  return new Set(cadenas.join(' ').split(/\s+/).filter((p) => p !== ''));
}
const APELLIDOS = palabras('APELLIDOS');
const NOMBRES = palabras('NOMBRES');

/** Lo que cambia entre los dos seeds. */
interface Esperado {
  materias: number;
  /** Comisiones por código de materia. */
  comisiones: Record<string, number>;
  /** Rango de alumnos por comisión, por código de materia. */
  alumnos: Record<string, [number, number]>;
  maxActividades: number;
  /** Dictados sin reglas (el seed de prueba muestra ese estado; el de presentación tiene reglas en todos). */
  dictadosSinReglas: number;
}

function probarSeed(archivo: string, esperado: Esperado): void {
const RUTA_SEED = resolve(import.meta.dirname, archivo);
const seed = JSON.parse(readFileSync(RUTA_SEED, 'utf8')) as Seed;
const T = seed.tablas;
const referencia = new Date(seed.meta.referencia).getTime();

function ids(tabla: keyof TablasDatos): Set<string> {
  return new Set((T[tabla] as { id: string }[]).map((f) => f.id));
}

describe(`seed del modo demo (${archivo})`, () => {
  it('trae la metadata y todas las tablas', () => {
    expect(seed.meta).toMatchObject({ version: 1, generado_por: 'generador-sintetico', semilla: 20261129 });
    expect(Number.isNaN(referencia)).toBe(false);
    for (const tabla of NOMBRES_DE_TABLA) {
      expect(Array.isArray(T[tabla]), tabla).toBe(true);
    }
    // vista_guardada es de otro change: puede estar vacía.
    for (const tabla of NOMBRES_DE_TABLA.filter((t) => t !== 'vista_guardada')) {
      expect(T[tabla].length, tabla).toBeGreaterThan(0);
    }
  });

  it('es sintético: emails solo @example.edu y nombres del generador', () => {
    const texto = readFileSync(RUTA_SEED, 'utf8');
    const emails = texto.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g) ?? [];
    expect(emails.length).toBeGreaterThan(0);
    for (const e of emails) expect(e, e).toMatch(/@example\.edu$/);
    for (const a of T.alumno) {
      for (const p of a.apellido.split(/\s+/)) expect(APELLIDOS.has(p), `apellido ${p}`).toBe(true);
      for (const p of a.nombres.split(/\s+/)) expect(NOMBRES.has(p), `nombre ${p}`).toBe(true);
    }
    for (const d of T.docente_comision) {
      const [apellido = '', nombres = ''] = d.nombre.split(', ');
      expect(APELLIDOS.has(apellido), `docente ${apellido}`).toBe(true);
      for (const p of nombres.split(/\s+/)) expect(NOMBRES.has(p), `docente ${p}`).toBe(true);
    }
    for (const s of T.snapshot) expect(s.herramienta).toMatch(/^generador-sintetico/);
  });

  it('tiene las cantidades de la spec', () => {
    expect(T.materia).toHaveLength(esperado.materias);
    expect(T.dictado).toHaveLength(esperado.materias);
    const codigoDe = new Map(T.materia.map((m) => [m.id, m.codigo]));
    const materiaDe = new Map(T.dictado.map((d) => [d.id, codigoDe.get(d.materia_id) ?? '']));
    for (const d of T.dictado) {
      const codigo = materiaDe.get(d.id) ?? '';
      expect(T.comision.filter((c) => c.dictado_id === d.id), codigo).toHaveLength(esperado.comisiones[codigo] ?? -1);
      expect(T.actividad.filter((a) => a.dictado_id === d.id).length).toBeLessThanOrEqual(esperado.maxActividades);
    }
    // La comisión que nunca cargó no tiene padrón.
    for (const c of T.comision.filter((x) => T.snapshot.some((s) => s.comision_id === x.id))) {
      const n = T.inscripcion.filter((i) => i.comision_id === c.id).length;
      const [minimo, maximo] = esperado.alumnos[materiaDe.get(c.dictado_id) ?? ''] ?? [-1, -1];
      expect(n, c.nombre).toBeGreaterThanOrEqual(minimo);
      expect(n, c.nombre).toBeLessThanOrEqual(maximo);
    }
    const fechas = new Set(T.indicador_comision.map((i) => i.fecha));
    expect(fechas.size).toBe(10);
    expect(seed.perfiles_demo.length).toBe(3);
    expect(seed.perfiles_demo.map((p) => p.clave).sort()).toEqual(['admin', 'coordinacion', 'tutor']);
  });

  it('las fechas son coherentes con la referencia', () => {
    for (const s of T.snapshot) {
      expect(new Date(s.fecha_corte).getTime(), s.id).toBeLessThanOrEqual(referencia);
      expect(new Date(s.subido_en).getTime(), s.id).toBeLessThanOrEqual(referencia);
      expect(new Date(s.subido_en).getTime(), s.id).toBeGreaterThanOrEqual(new Date(s.fecha_corte).getTime());
    }
    const ultimo = Math.max(...T.snapshot.map((s) => new Date(s.fecha_corte).getTime()));
    expect(referencia - ultimo).toBeLessThanOrEqual(2 * DIA);
    for (const a of T.alerta) expect(new Date(a.abierta_en).getTime(), a.id).toBeLessThanOrEqual(referencia);
  });

  it('muestra todos los estados de la interfaz', () => {
    const ultimos = new Map<string, (typeof T.indicador_comision)[number]>();
    for (const i of T.indicador_comision) {
      const previo = ultimos.get(i.comision_id);
      if (previo === undefined || previo.fecha < i.fecha) ultimos.set(i.comision_id, i);
    }
    const criticas = [...ultimos.values()].filter((i) => (i.tasa_desercion ?? 0) > 0.15);
    expect(criticas.length).toBeGreaterThanOrEqual(2);
    const desactualizadas = [...ultimos.values()].filter(
      (i) => i.fecha_corte !== null && referencia - new Date(i.fecha_corte).getTime() > 7 * DIA,
    );
    expect(desactualizadas.length).toBeGreaterThanOrEqual(2);
    const sinSnapshot = T.comision.filter((c) => !T.snapshot.some((s) => s.comision_id === c.id));
    expect(sinSnapshot).toHaveLength(1);

    expect(T.alerta.some((a) => a.estado === 'abierta' && a.nivel === 'critica')).toBe(true);
    expect(T.alerta.some((a) => a.estado === 'en_revision' && a.responsable_id !== null && a.notas !== null)).toBe(true);
    expect(T.alerta.some((a) => a.estado === 'resuelta')).toBe(true);
    expect(new Set(T.alerta.map((a) => a.tipo)).size).toBeGreaterThanOrEqual(3);

    const rechazado = T.snapshot.find((s) => s.estado === 'rechazado');
    expect(rechazado?.errores).toBeTruthy();
    expect(JSON.stringify(rechazado?.errores)).not.toMatch(/apellido|nombres|moodle_user_id/);
    expect(new Set(T.snapshot.map((s) => s.modo))).toEqual(new Set(['tutor', 'materia', 'coordinacion']));

    const porAlumno = new Map<string, number>();
    for (const i of T.inscripcion) porAlumno.set(i.alumno_id, (porAlumno.get(i.alumno_id) ?? 0) + 1);
    expect([...porAlumno.values()].some((n) => n >= 2)).toBe(true);
    expect(T.inscripcion.some((i) => i.estado === 'baja')).toBe(true);
  });

  it('la clasificación está completa salvo los casos sin dato', () => {
    const porInscripcion = new Map<string, number>();
    for (const e of T.estado_alumno) porInscripcion.set(e.inscripcion_id, (porInscripcion.get(e.inscripcion_id) ?? 0) + 1);
    expect([...porInscripcion.values()].every((n) => n === 1)).toBe(true);
    const nulas = T.estado_alumno.filter((e) => e.clasificacion === null);
    expect(nulas.length).toBeGreaterThan(0);
    expect(nulas.length).toBeLessThan(T.estado_alumno.length / 10);
    expect(T.estado_alumno.some((e) => e.acceso_materia === 'sin_dato')).toBe(true);
    for (const e of T.estado_alumno) {
      if (e.clasificacion === null) continue;
      expect(['activo', 'en_riesgo', 'inactivo', 'baja']).toContain(e.clasificacion);
    }
    // Las inscripciones en baja aparecen como tales en la clasificación guardada.
    const bajas = new Set(T.inscripcion.filter((i) => i.estado === 'baja').map((i) => i.id));
    for (const e of T.estado_alumno) {
      if (bajas.has(e.inscripcion_id)) expect(e.clasificacion, e.id).toBe('baja');
    }
  });

  it('los dictados con reglas las tienen válidas', () => {
    const conReglas = T.dictado.filter((d) => JSON.stringify(d.reglas) !== '{}');
    const sinReglas = T.dictado.filter((d) => JSON.stringify(d.reglas) === '{}');
    expect(conReglas.length).toBeGreaterThanOrEqual(1);
    expect(sinReglas.length).toBe(esperado.dictadosSinReglas);
    for (const d of conReglas) {
      const catalogo: ActividadCatalogo[] = T.actividad
        .filter((a) => a.dictado_id === d.id && a.clave !== null)
        .map((a) => ({
          clave: a.clave ?? '',
          tipo: a.tipo,
          incluida: a.incluida,
          obligatoria: a.obligatoria,
          nota_max: a.nota_max,
          aprobacion_min: a.aprobacion_min,
          aprobacion_etiquetas: a.aprobacion_etiquetas,
        }));
      expect(validarReglas(d.reglas, catalogo).filter((h) => h.nivel === 'error')).toEqual([]);
    }
  });

  it('tiene integridad referencial', () => {
    const existe = (tabla: keyof TablasDatos, id: string | null, donde: string): void => {
      if (id === null) return;
      expect(ids(tabla).has(id), donde).toBe(true);
    };
    for (const m of T.materia) existe('carrera', m.carrera_id, 'materia.carrera');
    for (const d of T.dictado) {
      existe('materia', d.materia_id, 'dictado.materia');
      existe('periodo', d.periodo_id, 'dictado.periodo');
      existe('campus', d.campus_id, 'dictado.campus');
    }
    for (const c of T.comision) existe('dictado', c.dictado_id, 'comision.dictado');
    for (const d of T.docente_comision) existe('comision', d.comision_id, 'docente.comision');
    for (const a of T.actividad) existe('dictado', a.dictado_id, 'actividad.dictado');
    for (const a of T.alumno) existe('campus', a.campus_id, 'alumno.campus');
    for (const i of T.inscripcion) {
      existe('alumno', i.alumno_id, 'inscripcion.alumno');
      existe('comision', i.comision_id, 'inscripcion.comision');
    }
    for (const s of T.snapshot) {
      existe('dictado', s.dictado_id, 'snapshot.dictado');
      existe('comision', s.comision_id, 'snapshot.comision');
    }
    const usuarios = new Set(seed.usuarios.map((u) => u.id));
    for (const s of T.snapshot) if (s.subido_por !== null) expect(usuarios.has(s.subido_por)).toBe(true);
    const inscripcionDe = new Map(T.inscripcion.map((i) => [i.id, i.comision_id]));
    for (const r of T.resultado) {
      expect(inscripcionDe.get(r.inscripcion_id), 'resultado.inscripcion').toBe(r.comision_id);
      existe('actividad', r.actividad_id, 'resultado.actividad');
      existe('snapshot', r.snapshot_id, 'resultado.snapshot');
    }
    for (const e of T.estado_alumno) {
      expect(inscripcionDe.get(e.inscripcion_id), 'estado.inscripcion').toBe(e.comision_id);
      existe('snapshot', e.snapshot_id, 'estado.snapshot');
    }
    for (const i of T.indicador_comision) {
      existe('comision', i.comision_id, 'indicador.comision');
      existe('snapshot', i.snapshot_id, 'indicador.snapshot');
    }
    for (const i of T.indicador_dictado) existe('dictado', i.dictado_id, 'indicador.dictado');
    for (const i of T.indicador_carrera) existe('carrera', i.carrera_id, 'indicador.carrera');
    const perfiles = new Set(T.perfil.map((p) => p.user_id));
    for (const p of T.perfil) expect(usuarios.has(p.user_id)).toBe(true);
    for (const a of T.alcance) expect(perfiles.has(a.user_id)).toBe(true);
    for (const p of seed.perfiles_demo) expect(perfiles.has(p.user_id)).toBe(true);
    for (const a of T.alerta) {
      existe(a.ambito, a.ambito_id, `alerta.${a.ambito}`);
      if (a.responsable_id !== null) expect(perfiles.has(a.responsable_id)).toBe(true);
    }
    for (const b of T.bitacora) {
      existe(b.ambito, b.ambito_id, 'bitacora.ambito');
      expect(perfiles.has(b.autor_id)).toBe(true);
      existe('alerta', b.alerta_id, 'bitacora.alerta');
    }
    for (const a of T.alcance) existe(a.tipo, a.ref_id, 'alcance.ref');
  });

  it('el perfil de tutor cubre una sola comisión', () => {
    const tutor = seed.perfiles_demo.find((p) => p.clave === 'tutor');
    const alcances = T.alcance.filter((a) => a.user_id === tutor?.user_id);
    expect(alcances.map((a) => a.tipo)).toEqual(['comision']);
    expect(T.perfil.find((p) => p.user_id === tutor?.user_id)?.rol).toBe('tutor');
  });
});
}

probarSeed('seed.json', {
  materias: 3,
  comisiones: { PROG1: 4, PROG2: 4, PROG3: 4 },
  alumnos: { PROG1: [18, 22], PROG2: [18, 22], PROG3: [18, 22] },
  maxActividades: 12,
  dictadosSinReglas: 2,
});

// Calibrado con cifras agregadas reales (docs/demo-presentacion.md); el padrón puede superar el máximo
// sorteado por los alumnos compartidos con la materia vecina.
probarSeed('seed-presentacion.json', {
  materias: 4,
  comisiones: { PROG1: 4, PROG2: 4, PROG3: 3, PROG4: 6 },
  alumnos: { PROG1: [45, 53], PROG2: [32, 36], PROG3: [30, 34], PROG4: [22, 25] },
  maxActividades: 12,
  dictadosSinReglas: 0,
});

describe('seed del demo publicado (seed-presentacion.json)', () => {
  const seed = JSON.parse(readFileSync(resolve(import.meta.dirname, 'seed-presentacion.json'), 'utf8')) as Seed;
  const T = seed.tablas;

  it('reproduce el contraste real: Programación I con deserción alta y las demás bajas', () => {
    const codigoDe = new Map(T.materia.map((m) => [m.id, m.codigo]));
    const materiaDe = new Map(T.dictado.map((d) => [d.id, codigoDe.get(d.materia_id) ?? '']));
    const ultimo = new Map<string, (typeof T.indicador_dictado)[number]>();
    for (const i of T.indicador_dictado) {
      const previo = ultimo.get(i.dictado_id);
      if (previo === undefined || previo.fecha < i.fecha) ultimo.set(i.dictado_id, i);
    }
    const tasa = (codigo: string): number =>
      [...ultimo.values()].find((i) => materiaDe.get(i.dictado_id) === codigo)?.tasa_desercion ?? -1;
    expect(tasa('PROG1')).toBeGreaterThan(0.15);
    for (const codigo of ['PROG2', 'PROG3', 'PROG4']) expect(tasa(codigo), codigo).toBeLessThan(tasa('PROG1'));
  });
});
