/**
 * Matriz de pruebas por rol: cuántas filas de cada tabla de `public` ve cada rol con el conjunto de
 * datos de `crearBaseDePrueba()`. La prueba de lectura la recorre completa y la auditoría de
 * cobertura falla si una tabla de `public` no figura acá.
 *
 * Conjunto de datos (todo ficticio): carrera TUP con 4 materias, 8 dictados (2 sedes), 19 comisiones
 * y 38 docentes del catálogo sintético; carrera ajena OTR con 1 dictado, 1 comisión y 1 docente;
 * hechos solo en PROG3 de la sede A, comisiones 1 (A) y 2 (B); un agregado de dictado, dos de carrera (una ajena), 5 alertas; 3 notas de bitácora y 3
 * vistas guardadas (una compartida).
 */

import { ids } from './arnes';
import { USUARIOS_EXTRA, CARRERA_AJENA } from './catalogo';

export const ROLES_DE_PRUEBA = [
  'admin',
  'coordinacionCarrera',
  'coordinacionMateria',
  'tutor',
  'lectura',
  'lecturaSinAlcances',
  'sinPerfil',
  'inactivo',
  'coordinacionAjena',
] as const;

export type RolDePrueba = (typeof ROLES_DE_PRUEBA)[number];

/** Usuario concreto que representa cada rol de la matriz. */
export const EMAIL_DE_ROL: Record<RolDePrueba, string> = {
  admin: 'admin@example.edu',
  coordinacionCarrera: 'coord.tup@example.edu',
  coordinacionMateria: 'coord.materia.prog3@example.edu',
  tutor: 'tutor.a3c1@example.edu',
  lectura: 'lectura@example.edu',
  lecturaSinAlcances: USUARIOS_EXTRA.lecturaSinAlcances,
  sinPerfil: USUARIOS_EXTRA.sinPerfil,
  inactivo: USUARIOS_EXTRA.inactivo,
  coordinacionAjena: CARRERA_AJENA.coordinador,
};

export function usuarioDe(rol: RolDePrueba): string {
  return ids.usuario(EMAIL_DE_ROL[rol]);
}

type Fila = readonly [number, number, number, number, number, number, number, number, number];

/** Columnas, en el orden de `ROLES_DE_PRUEBA`. */
export const MATRIZ_DE_LECTURA: Record<string, Fila> = {
  //                      admin coCar coMat tutor lect  lecS  sinP  inac  coAj
  carrera: [2, 1, 1, 1, 1, 0, 0, 0, 1],
  campus: [2, 2, 2, 2, 2, 2, 0, 0, 2],
  periodo: [1, 1, 1, 1, 1, 1, 0, 0, 1],
  materia: [5, 4, 4, 4, 4, 0, 0, 0, 1],
  dictado: [9, 8, 2, 1, 8, 0, 0, 0, 1],
  comision: [20, 19, 5, 1, 19, 0, 0, 0, 1],
  docente_comision: [39, 38, 10, 2, 38, 0, 0, 0, 1],
  actividad: [115, 112, 28, 14, 112, 0, 0, 0, 3],
  perfil: [30, 1, 1, 1, 1, 1, 0, 1, 1],
  alcance: [32, 1, 2, 1, 1, 0, 0, 1, 1],
  rol_capacidad: [10, 10, 10, 10, 10, 10, 0, 0, 10],
  alumno: [5, 5, 5, 3, 5, 0, 0, 0, 0],
  inscripcion: [6, 6, 6, 3, 6, 0, 0, 0, 0],
  snapshot: [2, 2, 2, 1, 2, 0, 0, 0, 0],
  resultado: [18, 18, 18, 9, 18, 0, 0, 0, 0],
  resultado_historial: [1, 1, 1, 1, 1, 0, 0, 0, 0],
  estado_alumno: [6, 6, 6, 3, 6, 0, 0, 0, 0],
  indicador_comision: [2, 2, 2, 1, 2, 0, 0, 0, 0],
  indicador_dictado: [1, 1, 1, 0, 1, 0, 0, 0, 0],
  indicador_carrera: [2, 1, 0, 0, 1, 0, 0, 0, 1],
  alerta: [5, 4, 3, 1, 4, 0, 0, 0, 1],
  bitacora: [3, 3, 2, 1, 3, 0, 0, 0, 0],
  vista_guardada: [1, 2, 1, 2, 1, 1, 0, 0, 1],
};

/** Filas esperadas de `tabla` para `rol`. */
export function esperadas(tabla: string, rol: RolDePrueba): number {
  const fila = MATRIZ_DE_LECTURA[tabla];
  if (fila === undefined) throw new Error(`La tabla ${tabla} no figura en la matriz de pruebas por rol`);
  const valor = fila[ROLES_DE_PRUEBA.indexOf(rol)];
  if (valor === undefined) throw new Error(`Falta la columna de ${rol} para ${tabla}`);
  return valor;
}
