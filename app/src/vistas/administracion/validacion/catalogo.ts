/**
 * Validaciones del formulario de catálogo. Son funciones puras: reciben lo escrito y las filas
 * existentes y devuelven un mensaje por campo (vacío = sin errores). La base vuelve a validar todo.
 */

import type { Campus, Carrera, Comision, Dictado, Materia, Periodo } from '../../../datos/tipos';

export type ErroresDeCampos = Record<string, string>;

const PATRON_CODIGO = /^[A-Z0-9][A-Z0-9_-]*$/;
const PATRON_PERIODO = /^\d{4}-[1-9]C$/;
const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;

const vacio = (texto: string): boolean => texto.trim() === '';

function esUrlHttps(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function esEnteroPositivo(texto: string | number): boolean {
  const valor = typeof texto === 'number' ? String(texto) : texto.trim();
  return /^[1-9]\d*$/.test(valor);
}

function validarCodigo(codigo: string, que: string): string | null {
  if (vacio(codigo)) return `El código es obligatorio`;
  if (!PATRON_CODIGO.test(codigo)) return `El código de ${que} va en mayúsculas, sin espacios (por ejemplo PROG1)`;
  return null;
}

export function validarCarrera(
  valores: { codigo: string; nombre: string },
  existentes: readonly Carrera[],
  idActual: string | null,
): ErroresDeCampos {
  const errores: ErroresDeCampos = {};
  const codigo = validarCodigo(valores.codigo, 'la carrera');
  if (codigo !== null) errores.codigo = codigo;
  else if (existentes.some((c) => c.id !== idActual && c.codigo === valores.codigo)) {
    errores.codigo = 'Ya existe una carrera con ese código';
  }
  if (vacio(valores.nombre)) errores.nombre = 'El nombre es obligatorio';
  return errores;
}

export function validarCampus(
  valores: { alias: string; url: string; sede: string },
  existentes: readonly Campus[],
  idActual: string | null,
): ErroresDeCampos {
  const errores: ErroresDeCampos = {};
  if (vacio(valores.alias)) errores.alias = 'El alias es obligatorio';
  else if (/\s/.test(valores.alias)) errores.alias = 'El alias no puede tener espacios';
  else if (existentes.some((c) => c.id !== idActual && c.alias === valores.alias)) {
    errores.alias = 'Ya existe un campus con ese alias';
  }
  if (vacio(valores.sede)) errores.sede = 'La sede es obligatoria';
  if (vacio(valores.url)) errores.url = 'La URL es obligatoria';
  else {
    if (!esUrlHttps(valores.url)) errores.url = 'La URL debe ser válida y empezar con https://';
  }
  return errores;
}

export function validarPeriodo(
  valores: { codigo: string; nombre: string; inicio: string; fin: string },
  existentes: readonly Periodo[],
  idActual: string | null,
): ErroresDeCampos {
  const errores: ErroresDeCampos = {};
  if (vacio(valores.codigo)) errores.codigo = 'El código es obligatorio';
  else if (!PATRON_PERIODO.test(valores.codigo)) errores.codigo = 'Formato AAAA-NC, por ejemplo 2026-2C';
  else if (existentes.some((p) => p.id !== idActual && p.codigo === valores.codigo)) {
    errores.codigo = 'Ya existe un periodo con ese código';
  }
  if (vacio(valores.nombre)) errores.nombre = 'El nombre es obligatorio';
  if (!PATRON_FECHA.test(valores.inicio)) errores.inicio = 'Indicá la fecha de inicio (AAAA-MM-DD)';
  if (!PATRON_FECHA.test(valores.fin)) errores.fin = 'Indicá la fecha de fin (AAAA-MM-DD)';
  if (errores.inicio === undefined && errores.fin === undefined && valores.fin <= valores.inicio) {
    errores.fin = 'El fin debe ser posterior al inicio';
  }
  return errores;
}

export function validarMateria(
  valores: { carrera_id: string; codigo: string; nombre: string; anio_plan: string },
  existentes: readonly Materia[],
  idActual: string | null,
): ErroresDeCampos {
  const errores: ErroresDeCampos = {};
  if (valores.carrera_id === '') errores.carrera_id = 'Elegí la carrera';
  const codigo = validarCodigo(valores.codigo, 'la materia');
  if (codigo !== null) errores.codigo = codigo;
  else if (existentes.some((m) => m.id !== idActual && m.carrera_id === valores.carrera_id && m.codigo === valores.codigo)) {
    errores.codigo = 'Ya existe una materia con ese código';
  }
  if (vacio(valores.nombre)) errores.nombre = 'El nombre es obligatorio';
  if (!vacio(valores.anio_plan) && !esEnteroPositivo(valores.anio_plan)) {
    errores.anio_plan = 'El año del plan es un entero positivo';
  }
  return errores;
}

export interface ResultadoValidarDictado {
  errores: ErroresDeCampos;
  /** Dictado que ya ocupa la combinación materia, periodo y campus (para enlazarlo). */
  existenteId: string | null;
}

export function validarDictado(
  valores: { materia_id: string; periodo_id: string; campus_id: string; moodle_course_id: string; nombre_curso: string },
  existentes: readonly Dictado[],
  idActual: string | null,
): ResultadoValidarDictado {
  const errores: ErroresDeCampos = {};
  let existenteId: string | null = null;
  if (valores.materia_id === '') errores.materia_id = 'Elegí la materia';
  if (valores.periodo_id === '') errores.periodo_id = 'Elegí el periodo';
  if (valores.campus_id === '') errores.campus_id = 'Elegí el campus';
  if (vacio(valores.nombre_curso)) errores.nombre_curso = 'El nombre del curso es obligatorio';
  if (!esEnteroPositivo(valores.moodle_course_id)) {
    errores.moodle_course_id = 'El id del curso en Moodle es un entero positivo';
  } else {
    const usado = existentes.find(
      (d) => d.id !== idActual && d.campus_id === valores.campus_id && String(d.moodle_course_id) === valores.moodle_course_id.trim(),
    );
    if (usado !== undefined) {
      errores.moodle_course_id = `Ese curso de Moodle ya está cargado en el dictado «${usado.nombre_curso}»`;
      existenteId = usado.id;
    }
  }
  if (valores.materia_id !== '' && valores.periodo_id !== '' && valores.campus_id !== '') {
    const repetido = existentes.find(
      (d) =>
        d.id !== idActual &&
        d.materia_id === valores.materia_id &&
        d.periodo_id === valores.periodo_id &&
        d.campus_id === valores.campus_id,
    );
    if (repetido !== undefined) {
      errores.materia_id = `Ya existe un dictado de esa materia, periodo y campus: «${repetido.nombre_curso}»`;
      existenteId = repetido.id;
    }
  }
  return { errores, existenteId };
}

export function validarComision(
  valores: { dictado_id: string; moodle_group_id: string; nombre: string },
  existentes: readonly Comision[],
  idActual: string | null,
): ErroresDeCampos {
  const errores: ErroresDeCampos = {};
  if (valores.dictado_id === '') errores.dictado_id = 'Elegí el dictado';
  if (vacio(valores.nombre)) errores.nombre = 'El nombre es obligatorio';
  if (!esEnteroPositivo(valores.moodle_group_id)) {
    errores.moodle_group_id = 'El id del grupo en Moodle es un entero positivo';
  } else {
    const usada = existentes.find(
      (c) => c.id !== idActual && c.dictado_id === valores.dictado_id && String(c.moodle_group_id) === valores.moodle_group_id.trim(),
    );
    if (usada !== undefined) errores.moodle_group_id = `Ese grupo ya lo usa la comisión «${usada.nombre}» de este dictado`;
  }
  return errores;
}

/** Extrae el nombre de una comisión del aviso de la skill: «comisión no catalogada: M25 C4-16». */
export function nombreDeComisionNoCatalogada(texto: string): string | null {
  const coincidencia = /comisi[oó]n no catalogada:?\s*(.+)$/i.exec(texto.trim());
  const nombre = coincidencia?.[1]?.trim();
  return nombre === undefined || nombre === '' ? null : nombre;
}
