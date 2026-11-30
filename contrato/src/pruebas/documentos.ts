/** Documentos de prueba armados en memoria (los corpus versionados viven en contrato/ejemplos/). */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { calcularHash } from '../canonico';

export type Json = null | boolean | number | string | Json[] | { [clave: string]: Json };
export type JsonObjeto = Record<string, Json>;

export const RAIZ_CONTRATO = fileURLToPath(new URL('../../', import.meta.url));

export function leerTexto(rutaRelativa: string): string {
  return readFileSync(`${RAIZ_CONTRATO}${rutaRelativa}`, 'utf-8');
}

export function leerJson(rutaRelativa: string): unknown {
  return JSON.parse(leerTexto(rutaRelativa));
}

export const CORTE = '2026-11-20T10:00:00-03:00';

export async function conHash(documento: JsonObjeto): Promise<JsonObjeto> {
  const generado = documento.generado as JsonObjeto;
  generado.hash = await calcularHash(documento);
  return documento;
}

export function resultado(cmid: number, cambios: JsonObjeto = {}): JsonObjeto {
  return {
    cmid,
    entrega: 'entregada',
    entregada_en: '2026-09-01T20:00:00-03:00',
    correccion: 'corregida',
    nota: 80,
    nota_texto: '80,00',
    calificada_en: '2026-09-03T10:00:00-03:00',
    ...cambios,
  };
}

export function alumno(identificador: number, cmids: number[], cambios: JsonObjeto = {}): JsonObjeto {
  return {
    moodle_user_id: identificador,
    apellido: 'Ficticio',
    nombres: `Alumno ${String(identificador)}`,
    activo_en_moodle: true,
    acceso_materia: 'registrado',
    ultimo_acceso_materia: '2026-11-19T21:10:00-03:00',
    acceso_campus: 'registrado',
    ultimo_acceso_campus: '2026-11-20T08:00:00-03:00',
    resultados: cmids.map((cmid) => resultado(cmid)),
    ...cambios,
  };
}

const SIN_NOTA = { nota: null, nota_texto: null, calificada_en: null };

/** Snapshot válido: 2 actividades (una con escala), 1 comisión, 1 docente y 2 alumnos. */
export async function documentoBase(): Promise<JsonObjeto> {
  const documento: JsonObjeto = {
    contrato: 'seguimiento.snapshot',
    version: '1.0.0',
    generado: { en: CORTE, herramienta: 'pruebas-contrato 0.1.0', modo: 'tutor', hash: '0'.repeat(64) },
    fecha_corte: CORTE,
    campus: { alias: 'sede-a', url: 'https://campus-a.example.edu' },
    dictado: {
      moodle_course_id: 9001,
      nombre_curso: 'Programación de prueba',
      materia_codigo: 'PROG1',
      periodo: '2026-2C',
    },
    actividades: [
      {
        cmid: 90001,
        modulo: 'assign',
        titulo: 'TP 1 ficticio',
        seccion: 'Unidad 1',
        vence: '2026-09-01T23:59:00-03:00',
        nota_max: 100,
        escala: null,
        visible: true,
      },
      {
        cmid: 90002,
        modulo: 'quiz',
        titulo: 'Cuestionario 1 ficticio',
        seccion: null,
        vence: null,
        nota_max: 3,
        escala: { nombre: 'Concepto', valores: ['Malo', 'Regular', 'Bueno'] },
        visible: true,
      },
    ],
    comisiones: [
      {
        moodle_group_id: 9101,
        nombre: 'Comisión ficticia 1',
        docentes: [{ moodle_user_id: 900001, nombre: 'Docente, Ficticio', rol: 'tutor' }],
        alumnos: [
          alumno(900101, [90001, 90002], {
            resultados: [resultado(90001), resultado(90002, { nota: 2, nota_texto: 'Regular' })],
          }),
          alumno(900102, [90001, 90002], {
            acceso_materia: 'nunca',
            ultimo_acceso_materia: null,
            acceso_campus: 'sin_dato',
            ultimo_acceso_campus: null,
            resultados: [
              resultado(90001, { entrega: 'sin_entrega', entregada_en: null, correccion: 'pendiente', ...SIN_NOTA }),
              resultado(90002, { entrega: 'no_aplica', entregada_en: null, correccion: 'no_aplica', ...SIN_NOTA }),
            ],
          }),
        ],
      },
    ],
  };
  return conHash(documento);
}

/** Copia profunda con cambios `[ruta, valor]` (JSON Pointer) y el hash recalculado. */
export async function modificado(documento: JsonObjeto, ...cambios: [string, Json][]): Promise<JsonObjeto> {
  const copia = structuredClone(documento);
  for (const [ruta, valor] of cambios) {
    const partes = ruta.replace(/^\//, '').split('/');
    let destino: Json = copia;
    for (const parte of partes.slice(0, -1)) {
      destino = Array.isArray(destino) ? (destino[Number(parte)] ?? null) : ((destino as JsonObjeto)[parte] ?? null);
    }
    const ultima = partes[partes.length - 1] ?? '';
    if (Array.isArray(destino)) destino[Number(ultima)] = valor;
    else (destino as JsonObjeto)[ultima] = valor;
  }
  return conHash(copia);
}

/** Snapshot válido de una comisión con la matriz alumno x actividad completa. */
export async function volumen(alumnos: number, actividades: number): Promise<JsonObjeto> {
  const cmids = Array.from({ length: actividades }, (_, i) => 90001 + i);
  const documento = await documentoBase();
  documento.actividades = cmids.map(
    (cmid): JsonObjeto => ({
      cmid,
      modulo: 'assign',
      titulo: `Actividad ${String(cmid)}`,
      seccion: 'Unidad 1',
      vence: '2026-09-01T23:59:00-03:00',
      nota_max: 100,
      escala: null,
      visible: true,
    }),
  );
  const comision = (documento.comisiones as JsonObjeto[])[0];
  if (comision === undefined) throw new Error('documento base sin comisiones');
  comision.alumnos = Array.from({ length: alumnos }, (_, i) => alumno(900101 + i, cmids));
  return conHash(documento);
}
