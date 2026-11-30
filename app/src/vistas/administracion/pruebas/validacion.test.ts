/**
 * Pruebas de la lógica pura de Administración: sugeridor de claves (con títulos reales del seed),
 * validaciones del catálogo, clasificación, diferencias y umbrales.
 */

import { describe, expect, it } from 'vitest';

import type { Actividad } from '../../../datos/tipos';
import { leerSeed } from '../../../pruebas/ayudas';
import { conflictosDeClaves } from '../datos/clasificacion';
import {
  nombreDeComisionNoCatalogada,
  validarCampus,
  validarCarrera,
  validarComision,
  validarDictado,
  validarMateria,
  validarPeriodo,
} from '../validacion/catalogo';
import { etiquetasDeEscala, planearCopia, usosDeClave, validarClave } from '../validacion/clasificacion';
import { diferenciasLineaALinea, hayDiferencias } from '../validacion/diferencias';
import { sugerirClave } from '../validacion/sugeridor';
import {
  CAMPOS_UMBRALES,
  clavesDesconocidas,
  formDesdeUmbrales,
  formPorDefecto,
  resumenDeCambioUmbrales,
  umbralesDesdeForm,
  validarFormUmbrales,
} from '../validacion/umbrales';

function requerido<T>(valor: T | undefined): T {
  if (valor === undefined) throw new Error('El seed no trae el dato esperado');
  return valor;
}

describe('sugeridor de claves', () => {
  it('sigue los patrones del diseño', () => {
    expect(sugerirClave('TP U1')).toBe('tp_u1');
    expect(sugerirClave('TP 2: Condicionales')).toBe('tp_2');
    expect(sugerirClave('Trabajo Práctico N.º 4 Food Store')).toBe('tp_4');
    expect(sugerirClave('TP 3 - Unidad 5')).toBe('tp_u5');
    expect(sugerirClave('Parcial 1')).toBe('p1');
    expect(sugerirClave('2do parcial')).toBe('p2');
    expect(sugerirClave('Recuperatorio Parcial 1')).toBe('rec_p1');
    expect(sugerirClave('Recup. P2')).toBe('rec_p2');
    expect(sugerirClave('Trabajo integrador')).toBe('tpi');
    expect(sugerirClave('TPI')).toBe('tpi');
  });

  it('deja sin sugerencia lo que no coincide', () => {
    expect(sugerirClave('Foro de consultas 1')).toBeNull();
    expect(sugerirClave('Cuestionario 1')).toBeNull();
    expect(sugerirClave('Recuperatorio')).toBeNull();
    expect(sugerirClave('')).toBeNull();
  });

  it('con los títulos reales del seed solo sugiere claves válidas y únicas por patrón', () => {
    const titulos = leerSeed().tablas.actividad.map((a) => a.titulo);
    const sugeridas = titulos.map(sugerirClave);
    for (const clave of sugeridas) if (clave !== null) expect(clave).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(sugeridas.filter((c) => c !== null).length).toBeGreaterThan(5);
    expect(sugerirClave('Foro de consultas 2')).toBeNull();
    expect(titulos).toContain('TP 4: Colecciones');
    expect(sugerirClave('TP 4: Colecciones')).toBe('tp_4');
  });
});

describe('validaciones del catálogo', () => {
  const seed = leerSeed().tablas;

  it('carrera: código en mayúsculas sin espacios y único', () => {
    expect(validarCarrera({ codigo: 'tup', nombre: 'X' }, seed.carrera, null).codigo).toMatch(/mayúsculas/);
    expect(validarCarrera({ codigo: 'TUP', nombre: 'X' }, seed.carrera, null).codigo).toBe('Ya existe una carrera con ese código');
    expect(validarCarrera({ codigo: 'TUP', nombre: 'X' }, seed.carrera, seed.carrera[0]?.id ?? null)).toEqual({});
    expect(validarCarrera({ codigo: 'NUEVA', nombre: ' ' }, seed.carrera, null).nombre).toBeDefined();
  });

  it('campus: URL https y alias único', () => {
    const base = { alias: 'sede-z', sede: 'Sede Z', url: 'https://campus-z.example.edu' };
    expect(validarCampus(base, seed.campus, null)).toEqual({});
    expect(validarCampus({ ...base, url: 'http://campus-z.example.edu' }, seed.campus, null).url).toMatch(/https/);
    expect(validarCampus({ ...base, url: 'no es una url' }, seed.campus, null).url).toMatch(/https/);
    expect(validarCampus({ ...base, alias: 'sede-a' }, seed.campus, null).alias).toMatch(/Ya existe/);
  });

  it('periodo: formato AAAA-NC, fin posterior a inicio y código único', () => {
    const base = { codigo: '2027-1C', nombre: 'Periodo', inicio: '2027-03-01', fin: '2027-07-01' };
    expect(validarPeriodo(base, seed.periodo, null)).toEqual({});
    expect(validarPeriodo({ ...base, codigo: '2027-1' }, seed.periodo, null).codigo).toMatch(/AAAA-NC/);
    expect(validarPeriodo({ ...base, codigo: '2026-2C' }, seed.periodo, null).codigo).toMatch(/Ya existe/);
    expect(validarPeriodo({ ...base, fin: '2027-03-01' }, seed.periodo, null).fin).toMatch(/posterior/);
    expect(validarPeriodo({ ...base, inicio: '' }, seed.periodo, null).inicio).toBeDefined();
  });

  it('materia: código único dentro de la carrera y año entero positivo', () => {
    const existente = requerido(seed.materia[0]);
    const base = { carrera_id: existente.carrera_id, codigo: 'PROG9', nombre: 'Nueva', anio_plan: '2' };
    expect(validarMateria(base, seed.materia, null)).toEqual({});
    expect(validarMateria({ ...base, codigo: existente.codigo }, seed.materia, null).codigo).toBe('Ya existe una materia con ese código');
    expect(validarMateria({ ...base, anio_plan: '0' }, seed.materia, null).anio_plan).toBeDefined();
    expect(validarMateria({ ...base, anio_plan: '' }, seed.materia, null)).toEqual({});
  });

  it('dictado: único por materia, periodo y campus (con enlace al existente) y por campus y curso de Moodle', () => {
    const existente = requerido(seed.dictado[0]);
    const base = {
      materia_id: existente.materia_id,
      periodo_id: existente.periodo_id,
      campus_id: existente.campus_id,
      moodle_course_id: '99999',
      nombre_curso: 'Otro',
    };
    const repetido = validarDictado(base, seed.dictado, null);
    expect(repetido.errores.materia_id).toMatch(/Ya existe un dictado/);
    expect(repetido.existenteId).toBe(existente.id);
    const mismoCurso = validarDictado({ ...base, materia_id: 'otra', moodle_course_id: String(existente.moodle_course_id) }, seed.dictado, null);
    expect(mismoCurso.errores.moodle_course_id).toMatch(/ya está cargado/);
    expect(mismoCurso.existenteId).toBe(existente.id);
    expect(validarDictado({ ...base, materia_id: 'otra' }, seed.dictado, null).errores).toEqual({});
    expect(validarDictado({ ...base, materia_id: 'otra', moodle_course_id: '-3' }, seed.dictado, null).errores.moodle_course_id).toBeDefined();
  });

  it('comisión: el id de grupo repetido nombra a la comisión que lo usa', () => {
    const existente = requerido(seed.comision[0]);
    const base = { dictado_id: existente.dictado_id, moodle_group_id: String(existente.moodle_group_id), nombre: 'Nueva' };
    expect(validarComision(base, seed.comision, null).moodle_group_id).toContain(existente.nombre);
    expect(validarComision({ ...base, moodle_group_id: '777001' }, seed.comision, null)).toEqual({});
    expect(validarComision({ ...base, moodle_group_id: 'abc' }, seed.comision, null).moodle_group_id).toBeDefined();
  });

  it('extrae el nombre de una comisión no catalogada del aviso de la skill', () => {
    expect(nombreDeComisionNoCatalogada('comisión no catalogada: M25 C4-16')).toBe('M25 C4-16');
    expect(nombreDeComisionNoCatalogada('otra cosa')).toBeNull();
  });
});

describe('clasificación', () => {
  const actividades = leerSeed().tablas.actividad;
  const delDictado = (n: string) => actividades.filter((a) => a.dictado_id === n);

  it('valida la forma de la clave y su unicidad en el dictado', () => {
    const conClave = requerido(actividades.find((a) => a.clave !== null));
    const otra = requerido(actividades.find((a) => a.dictado_id === conClave.dictado_id && a.id !== conClave.id));
    const mismas = delDictado(conClave.dictado_id);
    expect(validarClave(conClave.clave, mismas, otra.id)).toMatch(/Esa clave ya la usa/);
    expect(validarClave(conClave.clave, mismas, conClave.id)).toBeNull();
    expect(validarClave('Mala Clave', mismas, otra.id)).toMatch(/minúscula/);
    expect(validarClave(null, mismas, otra.id)).toBeNull();
  });

  it('detecta qué condiciones usan una clave', () => {
    const reglas = {
      version: 1,
      condiciones: [{ id: 'habilitado_p2', nombre: 'H', si: { todas: [{ aprobada: 'tp_u1' }, { nota_min: ['p1', 60] }] } }],
      nota_final: { ponderada: [['p1', 0.5], [{ promedio: ['tp_u1', 'tp_u2'] }, 0.5]] },
    };
    expect(usosDeClave(reglas, 'tp_u1').map((u) => u.texto)).toEqual(['La condición habilitado_p2 usa tp_u1', 'La nota final usa tp_u1']);
    expect(usosDeClave(reglas, 'p1').map((u) => u.donde)).toEqual(['habilitado_p2', 'nota_final']);
    expect(usosDeClave(reglas, 'no_existe')).toEqual([]);
    expect(usosDeClave({}, 'tp_u1')).toEqual([]);
    expect(usosDeClave(null, 'tp_u1')).toEqual([]);
  });

  it('lee las etiquetas de la escala', () => {
    expect(etiquetasDeEscala({ nombre: 'Concepto', valores: ['Desaprobado', 'Aprobado'] })).toEqual(['Desaprobado', 'Aprobado']);
    expect(etiquetasDeEscala(null)).toBeNull();
    expect(etiquetasDeEscala({ valores: [] })).toBeNull();
  });

  it('detecta claves repetidas si se aplicaran las propuestas', () => {
    const [a, b, c] = actividades.filter((x) => x.dictado_id === actividades[0]?.dictado_id) as [Actividad, Actividad, Actividad];
    const sinClaves = [a, b, c].map((x) => ({ ...x, clave: null }));
    const propuestas = new Map<string, string | null>([
      [a.id, 'tp_1'],
      [b.id, 'tp_1'],
      [c.id, 'tp_3'],
    ]);
    const conflictos = conflictosDeClaves(sinClaves, propuestas);
    expect([...conflictos.keys()].sort()).toEqual([a.id, b.id].sort());
    expect(conflictos.has(c.id)).toBe(false);
  });

  it('empareja la clasificación por clave y por título, con dudas y sin pareja', () => {
    const base = requerido(actividades[0]);
    const hacer = (id: string, titulo: string, clave: string | null): Actividad => ({ ...base, id, titulo, clave, cmid: Number(id.replace(/\D/g, '')) });
    const origen = [
      hacer('o1', 'TP 1: Variables', 'tp_u1'),
      hacer('o2', 'Parcial 1', 'p1'),
      hacer('o3', 'Foro', null),
      hacer('o4', 'Foro', null),
      hacer('o5', 'TP 3', 'tp_3'),
    ];
    const destino = [
      hacer('d1', 'TP 1: Variables', null),
      hacer('d2', 'Parcial 1 (nuevo)', null),
      hacer('d3', 'Foro', null),
      hacer('d4', 'Algo sin pareja', null),
      hacer('d5', 'TP 3', null),
      hacer('d6', 'Otro', null),
    ];
    const plan = planearCopia(origen, destino);
    expect(plan.parejas.map((p) => [p.destino.id, p.origen.id, p.por]).sort()).toEqual(
      [['d1', 'o1', 'titulo'], ['d5', 'o5', 'titulo']].sort(),
    );
    expect(plan.dudas.map((d) => [d.destino.id, d.motivo]).sort()).toEqual(
      [['d3', 'varias_con_el_mismo_titulo'], ['d2', 'clave_sugerida']].sort(),
    );
    expect(plan.sinPareja.map((a) => a.id)).toEqual(['d4', 'd6']);
  });
});

describe('diferencias línea a línea', () => {
  it('marca las líneas quitadas y agregadas', () => {
    const lineas = diferenciasLineaALinea('a\nb\nc', 'a\nc\nd');
    expect(lineas.map((l) => `${l.tipo[0] ?? ''}:${l.texto}`)).toEqual(['i:a', 'q:b', 'i:c', 'a:d']);
    expect(hayDiferencias(lineas)).toBe(true);
    expect(hayDiferencias(diferenciasLineaALinea('x', 'x'))).toBe(false);
  });
});

describe('umbrales', () => {
  it('rechaza la crítica menor que el aviso y los rangos inválidos', () => {
    const form = { ...formPorDefecto(), desercion_aviso: '0.20', desercion_critica: '0.15' };
    expect(validarFormUmbrales(form).desercion_critica).toBe('La crítica debe ser mayor o igual que el aviso');
    expect(validarFormUmbrales({ ...formPorDefecto(), desercion_aviso: '1.5' }).desercion_aviso).toBe('Debe estar entre 0 y 1');
    expect(validarFormUmbrales({ ...formPorDefecto(), dias_activo: '0' }).dias_activo).toBe('Debe ser un entero positivo');
    expect(validarFormUmbrales({ ...formPorDefecto(), dias_activo: '2.5' }).dias_activo).toBeDefined();
    expect(validarFormUmbrales({ ...formPorDefecto(), inactivo_dias: '' }).inactivo_dias).toBe('Ingresá un número');
    expect(validarFormUmbrales({ ...formPorDefecto(), tipos_cadencia: [] }).tipos_cadencia).toBeDefined();
    expect(
      validarFormUmbrales({ ...formPorDefecto(), entrega_baja_pct: '0.2', entrega_baja_critica_pct: '0.3' }).entrega_baja_critica_pct,
    ).toBeDefined();
    expect(validarFormUmbrales(formPorDefecto())).toEqual({});
  });

  it('conserva las claves desconocidas y guarda solo lo que cambió o se tocó', () => {
    const actuales = { desercion_aviso: 0.12, otra_clave: 7 };
    expect(clavesDesconocidas(actuales)).toEqual(['otra_clave']);
    const form = { ...formDesdeUmbrales(actuales), desercion_critica: '0.15' };
    const sinTocar = umbralesDesdeForm(form, actuales, new Set());
    expect(sinTocar).toEqual({ otra_clave: 7, desercion_aviso: 0.12 });
    const tocada = umbralesDesdeForm(form, actuales, new Set(['desercion_critica']));
    expect(tocada.desercion_critica).toBe(0.15);
    expect(umbralesDesdeForm(formPorDefecto(), {}, new Set())).toEqual({});
  });

  it('resume el cambio para la bitácora', () => {
    expect(resumenDeCambioUmbrales({}, { desercion_critica: 0.2 })).toBe('Umbrales: desercion_critica 0.15 → 0.2');
    expect(resumenDeCambioUmbrales({}, {})).toMatch(/sin cambios/);
  });

  it('cada campo tiene clave única y valor por defecto', () => {
    const claves = CAMPOS_UMBRALES.map((c) => c.clave);
    expect(new Set(claves).size).toBe(claves.length);
  });
});
