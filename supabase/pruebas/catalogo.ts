/**
 * Carga del catálogo sintético del change 2 (`contrato/ejemplos/sinteticos/catalogo.json`) en la
 * base de pruebas, con privilegios de dueño y UUID deterministas por clave natural.
 */

import { readFileSync } from 'node:fs';

import { ids, uuidDeterminista, type Cliente } from './arnes';

export interface CampusCatalogo {
  alias: string;
  url: string;
  nombre: string;
}

export interface MateriaCatalogo {
  codigo: string;
  nombre: string;
  orden: number;
}

export interface ActividadCatalogo {
  cmid: number;
  titulo: string;
  tipo: string;
  obligatoria: boolean;
  vence: string;
}

export interface DictadoCatalogo {
  campus_alias: string;
  materia_codigo: string;
  moodle_course_id: number;
  nombre_curso: string;
  periodo: string;
  carrera_codigo: string;
  actividades: ActividadCatalogo[];
}

export interface ComisionCatalogo {
  clave: string;
  campus_alias: string;
  materia_codigo: string;
  moodle_course_id: number;
  moodle_group_id: number;
  nombre: string;
  alumnos: number;
  docentes: number[];
}

export interface DocenteCatalogo {
  campus_alias: string;
  moodle_user_id: number;
  nombre: string;
  rol: string;
}

export interface AlcanceCatalogo {
  tipo: 'carrera' | 'dictado' | 'comision';
  carrera_codigo?: string;
  campus_alias?: string;
  materia_codigo?: string;
  moodle_course_id?: number;
  moodle_group_id?: number;
}

export interface UsuarioCatalogo {
  email: string;
  nombre: string;
  rol: string;
  alcances: AlcanceCatalogo[];
}

export interface Catalogo {
  version: number;
  carrera: { codigo: string; nombre: string };
  periodo: string;
  campus: CampusCatalogo[];
  materias: MateriaCatalogo[];
  dictados: DictadoCatalogo[];
  comisiones: ComisionCatalogo[];
  docentes: DocenteCatalogo[];
  usuarios: UsuarioCatalogo[];
}

/** Lee el catálogo sintético versionado en `contrato/ejemplos/sinteticos/`. */
export function leerCatalogo(): Catalogo {
  const ruta = new URL('../../contrato/ejemplos/sinteticos/catalogo.json', import.meta.url);
  return JSON.parse(readFileSync(ruta, 'utf8')) as Catalogo;
}

function moduloDe(actividad: ActividadCatalogo): string {
  if (actividad.tipo === 'cuestionario') return 'quiz';
  if (actividad.titulo.startsWith('Foro')) return 'forum';
  return 'assign';
}

function idAlcance(catalogo: Catalogo, alcance: AlcanceCatalogo): string {
  if (alcance.tipo === 'carrera') return ids.carrera(alcance.carrera_codigo ?? catalogo.carrera.codigo);
  if (alcance.tipo === 'dictado') {
    return ids.dictado(alcance.materia_codigo ?? '', alcance.campus_alias ?? '');
  }
  const comision = catalogo.comisiones.find(
    (c) => c.campus_alias === alcance.campus_alias && c.moodle_group_id === alcance.moodle_group_id,
  );
  if (comision === undefined) throw new Error('Alcance de comisión sin comisión en el catálogo');
  return ids.comisionPorClave(comision.clave);
}

/** Inserta un usuario de `auth.users`, su perfil y sus alcances (con privilegios de dueño). */
export async function insertarUsuario(
  db: Cliente,
  usuario: { email: string; nombre: string; rol: string; activo?: boolean },
  alcances: { tipo: string; ref_id: string }[],
): Promise<string> {
  const id = ids.usuario(usuario.email);
  await db.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [id, usuario.email]);
  await db.query('INSERT INTO public.perfil (user_id, nombre, rol, activo) VALUES ($1, $2, $3, $4)', [
    id,
    usuario.nombre,
    usuario.rol,
    usuario.activo ?? true,
  ]);
  for (const alcance of alcances) {
    await db.query('INSERT INTO public.alcance (user_id, tipo, ref_id) VALUES ($1, $2, $3)', [
      id,
      alcance.tipo,
      alcance.ref_id,
    ]);
  }
  return id;
}

/**
 * Inserta carrera, campus, periodo, materias, dictados, comisiones, docentes, actividades y los
 * usuarios con perfil y alcance del catálogo sintético. Cada fila lleva un UUID derivado de su
 * clave natural: dos bases distintas dan los mismos identificadores.
 */
export async function cargarCatalogo(db: Cliente, catalogo: Catalogo): Promise<void> {
  const carreraId = ids.carrera(catalogo.carrera.codigo);
  await db.query('INSERT INTO public.carrera (id, codigo, nombre) VALUES ($1, $2, $3)', [
    carreraId,
    catalogo.carrera.codigo,
    catalogo.carrera.nombre,
  ]);
  for (const campus of catalogo.campus) {
    await db.query('INSERT INTO public.campus (id, alias, url, sede) VALUES ($1, $2, $3, $4)', [
      ids.campus(campus.alias),
      campus.alias,
      campus.url,
      campus.nombre,
    ]);
  }
  await db.query('INSERT INTO public.periodo (id, codigo, nombre, inicio, fin) VALUES ($1, $2, $3, $4, $5)', [
    ids.periodo(catalogo.periodo),
    catalogo.periodo,
    `Periodo ${catalogo.periodo} (ficticio)`,
    '2026-08-01',
    '2026-12-20',
  ]);
  for (const materia of catalogo.materias) {
    await db.query(
      'INSERT INTO public.materia (id, carrera_id, codigo, nombre, anio_plan) VALUES ($1, $2, $3, $4, $5)',
      [ids.materia(materia.codigo, catalogo.carrera.codigo), carreraId, materia.codigo, materia.nombre, materia.orden <= 2 ? 1 : 2],
    );
  }
  for (const dictado of catalogo.dictados) {
    const dictadoId = ids.dictado(dictado.materia_codigo, dictado.campus_alias);
    await db.query(
      `INSERT INTO public.dictado (id, materia_id, periodo_id, campus_id, moodle_course_id, nombre_curso)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        dictadoId,
        ids.materia(dictado.materia_codigo, dictado.carrera_codigo),
        ids.periodo(dictado.periodo),
        ids.campus(dictado.campus_alias),
        dictado.moodle_course_id,
        dictado.nombre_curso,
      ],
    );
    const filas = dictado.actividades.map((a) => ({
      id: ids.actividad(dictado.materia_codigo, dictado.campus_alias, a.cmid),
      cmid: a.cmid,
      modulo: moduloDe(a),
      titulo: a.titulo,
      vence: a.vence,
      tipo: a.tipo,
      obligatoria: a.obligatoria,
    }));
    await db.query(
      `INSERT INTO public.actividad (id, dictado_id, cmid, modulo, titulo, vence, nota_max, tipo, obligatoria, incluida, clasificada)
       SELECT t.id, $1, t.cmid, t.modulo, t.titulo, t.vence, 100, t.tipo, t.obligatoria, true, true
         FROM jsonb_to_recordset($2::jsonb)
           AS t(id uuid, cmid int, modulo text, titulo text, vence timestamptz, tipo text, obligatoria boolean)`,
      [dictadoId, JSON.stringify(filas)],
    );
  }
  for (const comision of catalogo.comisiones) {
    const comisionId = ids.comisionPorClave(comision.clave);
    await db.query(
      'INSERT INTO public.comision (id, dictado_id, moodle_group_id, nombre) VALUES ($1, $2, $3, $4)',
      [comisionId, ids.dictado(comision.materia_codigo, comision.campus_alias), comision.moodle_group_id, comision.nombre],
    );
    for (const moodleUserId of comision.docentes) {
      const docente = catalogo.docentes.find(
        (d) => d.campus_alias === comision.campus_alias && d.moodle_user_id === moodleUserId,
      );
      if (docente === undefined) throw new Error(`Docente ${String(moodleUserId)} sin datos en el catálogo`);
      await db.query(
        'INSERT INTO public.docente_comision (id, comision_id, moodle_user_id, nombre, rol) VALUES ($1, $2, $3, $4, $5)',
        [
          uuidDeterminista(`docente/${comision.clave}/${String(moodleUserId)}`),
          comisionId,
          moodleUserId,
          docente.nombre,
          docente.rol,
        ],
      );
    }
  }
  for (const usuario of catalogo.usuarios) {
    await insertarUsuario(
      db,
      usuario,
      usuario.alcances.map((a) => ({ tipo: a.tipo, ref_id: idAlcance(catalogo, a) })),
    );
  }
}

/** Datos de la carrera ajena que agrega `agregarCarreraAjena`, con sus UUID. */
export const CARRERA_AJENA = {
  codigo: 'OTR',
  materia: 'OTR1',
  campus: 'sede-a',
  moodleCourseId: 9500,
  moodleGroupId: 95001,
  actividades: [750000, 750001, 750002],
  coordinador: 'coord.otra@example.edu',
  tutor: 'tutor.otra@example.edu',
} as const;

/**
 * Agrega una segunda carrera (ficticia) con su materia, dictado, comisión, docente, actividades, un
 * coordinador de carrera y un tutor, para probar aislamiento entre carreras.
 */
export async function agregarCarreraAjena(db: Cliente, catalogo: Catalogo): Promise<void> {
  const a = CARRERA_AJENA;
  const carreraId = ids.carrera(a.codigo);
  const dictadoId = ids.dictado(a.materia, a.campus);
  const comisionId = ids.comision(a.materia, a.campus, 1);
  await db.query('INSERT INTO public.carrera (id, codigo, nombre) VALUES ($1, $2, $3)', [
    carreraId,
    a.codigo,
    'Carrera ajena (ficticia)',
  ]);
  await db.query('INSERT INTO public.materia (id, carrera_id, codigo, nombre, anio_plan) VALUES ($1, $2, $3, $4, 1)', [
    ids.materia(a.materia, a.codigo),
    carreraId,
    a.materia,
    'Materia ajena (ficticia)',
  ]);
  await db.query(
    `INSERT INTO public.dictado (id, materia_id, periodo_id, campus_id, moodle_course_id, nombre_curso)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      dictadoId,
      ids.materia(a.materia, a.codigo),
      ids.periodo(catalogo.periodo),
      ids.campus(a.campus),
      a.moodleCourseId,
      'Materia ajena (Sede A, ficticia)',
    ],
  );
  await db.query('INSERT INTO public.comision (id, dictado_id, moodle_group_id, nombre) VALUES ($1, $2, $3, $4)', [
    comisionId,
    dictadoId,
    a.moodleGroupId,
    'Comisión 1',
  ]);
  await db.query(
    `INSERT INTO public.docente_comision (id, comision_id, moodle_user_id, nombre, rol)
     VALUES ($1, $2, 950001, 'Ajeno-Prueba, Docente', 'tutor')`,
    [uuidDeterminista('docente/ajena/950001'), comisionId],
  );
  for (const cmid of a.actividades) {
    await db.query(
      `INSERT INTO public.actividad (id, dictado_id, cmid, modulo, titulo, nota_max)
       VALUES ($1, $2, $3, 'assign', $4, 100)`,
      [ids.actividad(a.materia, a.campus, cmid), dictadoId, cmid, `Actividad ajena ${String(cmid)}`],
    );
  }
  await insertarUsuario(
    db,
    { email: a.coordinador, nombre: 'Coordinación ajena Ficticia', rol: 'coordinacion_carrera' },
    [{ tipo: 'carrera', ref_id: carreraId }],
  );
  await insertarUsuario(db, { email: a.tutor, nombre: 'Tutor ajeno Ficticio', rol: 'tutor' }, [
    { tipo: 'comision', ref_id: comisionId },
  ]);
}

/** Correos de los usuarios extra que agrega `agregarUsuariosDePrueba`. */
export const USUARIOS_EXTRA = {
  sinPerfil: 'sin.perfil@example.edu',
  inactivo: 'inactivo@example.edu',
  lecturaSinAlcances: 'lectura.sin@example.edu',
} as const;

/**
 * Agrega un usuario sin perfil, un tutor con perfil inactivo (alcance sobre la comisión 1 de PROG3
 * en la sede A) y un usuario de lectura sin alcances.
 */
export async function agregarUsuariosDePrueba(db: Cliente): Promise<void> {
  await db.query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [
    ids.usuario(USUARIOS_EXTRA.sinPerfil),
    USUARIOS_EXTRA.sinPerfil,
  ]);
  await insertarUsuario(
    db,
    { email: USUARIOS_EXTRA.inactivo, nombre: 'Tutor inactivo Ficticio', rol: 'tutor', activo: false },
    [{ tipo: 'comision', ref_id: ids.comision('PROG3', 'sede-a', 1) }],
  );
  await insertarUsuario(
    db,
    { email: USUARIOS_EXTRA.lecturaSinAlcances, nombre: 'Lectura sin alcances Ficticia', rol: 'lectura' },
    [],
  );
}
