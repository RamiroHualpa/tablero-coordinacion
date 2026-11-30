/**
 * Ayudantes de las pruebas de la ingesta (change 4): registrar el catálogo que un snapshot
 * necesita, escalar un snapshot para las pruebas de volumen, rehacer su hash y llamar a la RPC.
 */

import { readFileSync, readdirSync } from 'node:fs';

import { calcularHash, type SeguimientoSnapshot } from '@tablero/contrato';

import { como, ids, uuidDeterminista, type Cliente, type Db } from './arnes';
import { insertarUsuario } from './catalogo';

/** Documento del contrato; las pruebas lo modifican en memoria. */
export type Documento = SeguimientoSnapshot;

/** Carpeta `contrato/ejemplos/` del repositorio. */
export const CARPETA_EJEMPLOS = new URL('../../contrato/ejemplos/', import.meta.url);

/** Lee un JSON de `contrato/ejemplos/` (por ejemplo `validos/completo.json`). */
export function leerEjemplo(ruta: string): Documento {
  return JSON.parse(readFileSync(new URL(ruta, CARPETA_EJEMPLOS), 'utf8')) as Documento;
}

/** Texto crudo de un ejemplo, tal como lo recibiría PostgREST. */
export function leerEjemploTexto(ruta: string): string {
  return readFileSync(new URL(ruta, CARPETA_EJEMPLOS), 'utf8');
}

/** Rutas relativas (`validos/x.json`) de los ejemplos válidos del contrato. */
export function listarValidos(): string[] {
  return readdirSync(new URL('validos/', CARPETA_EJEMPLOS))
    .filter((n) => n.endsWith('.json'))
    .sort()
    .map((n) => `validos/${n}`);
}

export interface OpcionesCatalogo {
  /** Carrera del dictado cuando el documento no trae `carrera_codigo` (por omisión `TUP`). */
  carrera?: string;
  /** Estado del dictado (por omisión `activo`). */
  estado?: 'activo' | 'cerrado';
  /** Registra también las comisiones del documento (por omisión no). */
  comisiones?: boolean;
}

export interface CatalogoRegistrado {
  dictadoId: string;
  campusId: string;
  carreraId: string;
  materiaId: string;
  periodoId: string;
}

/**
 * Crea (si no existen) la carrera, la materia, el periodo, el campus y el dictado del documento,
 * con identificadores deterministas. No crea actividades ni comisiones: eso lo hace la ingesta.
 * Se puede llamar varias veces y combinar con el catálogo sintético.
 */
export async function registrarCatalogoPara(
  db: Cliente,
  snapshot: Documento,
  opciones: OpcionesCatalogo = {},
): Promise<CatalogoRegistrado> {
  const carrera = snapshot.dictado.carrera_codigo ?? opciones.carrera ?? 'TUP';
  const alias = snapshot.campus.alias;
  const materia = snapshot.dictado.materia_codigo;
  const periodo = snapshot.dictado.periodo;
  const registrado: CatalogoRegistrado = {
    carreraId: ids.carrera(carrera),
    campusId: ids.campus(alias),
    periodoId: ids.periodo(periodo),
    materiaId: ids.materia(materia, carrera),
    dictadoId: uuidDeterminista(`dictado-doc/${alias}/${materia}/${String(snapshot.dictado.moodle_course_id)}`),
  };
  await db.query(
    'INSERT INTO public.carrera (id, codigo, nombre) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
    [registrado.carreraId, carrera, `Carrera ${carrera} (ficticia)`],
  );
  await db.query('INSERT INTO public.campus (id, alias, url, sede) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [
    registrado.campusId,
    alias,
    snapshot.campus.url,
    `Sede ${alias} (ficticia)`,
  ]);
  await db.query(
    `INSERT INTO public.periodo (id, codigo, nombre, inicio, fin) VALUES ($1, $2, $3, '2026-08-01', '2026-12-20')
     ON CONFLICT DO NOTHING`,
    [registrado.periodoId, periodo, `Periodo ${periodo} (ficticio)`],
  );
  await db.query(
    'INSERT INTO public.materia (id, carrera_id, codigo, nombre) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
    [registrado.materiaId, registrado.carreraId, materia, `Materia ${materia} (ficticia)`],
  );
  // Si el catálogo sintético ya registró este dictado con otro identificador, se reutiliza.
  await db.query(
    `INSERT INTO public.dictado (id, materia_id, periodo_id, campus_id, moodle_course_id, nombre_curso, estado)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
    [
      registrado.dictadoId,
      registrado.materiaId,
      registrado.periodoId,
      registrado.campusId,
      snapshot.dictado.moodle_course_id,
      snapshot.dictado.nombre_curso,
      opciones.estado ?? 'activo',
    ],
  );
  registrado.dictadoId = await db.valor<string>(
    'SELECT id::text FROM public.dictado WHERE campus_id = $1 AND moodle_course_id = $2',
    [registrado.campusId, snapshot.dictado.moodle_course_id],
  );
  if (opciones.comisiones === true) {
    for (const c of snapshot.comisiones) {
      await db.query(
        `INSERT INTO public.comision (id, dictado_id, moodle_group_id, nombre) VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [
          uuidDeterminista(`comision-doc/${registrado.dictadoId}/${String(c.moodle_group_id)}`),
          registrado.dictadoId,
          c.moodle_group_id,
          c.nombre,
        ],
      );
    }
  }
  return registrado;
}

/** Identificador de la comisión `moodle_group_id` del dictado (por clave natural). */
export function idComisionDeDocumento(dictadoId: string, moodleGroupId: number): string {
  return uuidDeterminista(`comision-doc/${dictadoId}/${String(moodleGroupId)}`);
}

/** Recalcula `generado.hash` con el contrato (SHA-256 del JSON canónico sin `generado`). */
export async function rehacerHash(snapshot: Documento): Promise<Documento> {
  const copia = structuredClone(snapshot);
  copia.generado.hash = await calcularHash(copia as unknown as Record<string, unknown>);
  return copia;
}

/** Copia con cambios (función que muta la copia) y el hash recalculado. */
export async function variante(snapshot: Documento, cambiar: (copia: Documento) => void): Promise<Documento> {
  const copia = structuredClone(snapshot);
  cambiar(copia);
  return rehacerHash(copia);
}

export interface OpcionesEscala {
  /** Cantidad de actividades del resultado (por omisión las del documento). */
  actividades?: number;
  /** Identificador base de los alumnos replicados (por omisión 700000). */
  primerAlumno?: number;
}

/**
 * Replica los alumnos de la primera comisión hasta tener `alumnos`, con identificadores
 * desplazados (`primerAlumno + k`), y, si se pide, las actividades hasta tener `actividades` con
 * cmid desplazados. Cada alumno recibe un resultado por actividad, a partir de los del alumno
 * original. Rehace el hash.
 */
export async function escalarSnapshot(
  snapshot: Documento,
  alumnos: number,
  opciones: OpcionesEscala = {},
): Promise<Documento> {
  const copia = structuredClone(snapshot);
  const comision = copia.comisiones[0];
  const base = comision.alumnos;
  if (base.length === 0) throw new Error('escalarSnapshot necesita al menos un alumno de partida');
  const cmidsBase = copia.actividades.map((a) => a.cmid);
  const total = opciones.actividades ?? copia.actividades.length;
  if (total !== copia.actividades.length) {
    const molde = copia.actividades.map((a) => ({ ...a }));
    copia.actividades = Array.from({ length: total }, (_, k) => {
      const origen = molde[k % molde.length];
      if (origen === undefined) throw new Error('documento sin actividades de partida');
      return { ...origen, cmid: 800000 + k, titulo: `Actividad escalada ${String(k)}` };
    });
  }
  const cmids = copia.actividades.map((a) => a.cmid);
  const primero = opciones.primerAlumno ?? 700000;
  comision.alumnos = Array.from({ length: alumnos }, (_, k) => {
    const origen = base[k % base.length];
    if (origen === undefined) throw new Error('alumno de partida inexistente');
    const resultados = cmids.map((cmid, j) => {
      const r = origen.resultados.find((x) => x.cmid === cmidsBase[j % cmidsBase.length]) ?? origen.resultados[0];
      if (r === undefined) throw new Error('alumno de partida sin resultados');
      return { ...r, cmid };
    });
    return { ...origen, moodle_user_id: primero + k, apellido: 'Escalado-Prueba', nombres: `Alumno ${String(k)}`, resultados };
  });
  return rehacerHash(copia);
}

/** Respuesta de la RPC (la forma exacta está en `docs/ingesta.md`). */
export interface RespuestaIngesta {
  ok: boolean;
  version_rpc: number;
  duplicado?: boolean;
  snapshots?: {
    snapshot_id: string;
    comision_id: string;
    moodle_group_id: number;
    duplicado: boolean;
    resumen: Resumen;
  }[];
  avisos?: { codigo: string; mensaje: string; [clave: string]: unknown }[];
  codigo?: string;
  mensaje?: string;
  detalles?: unknown;
}

export interface Resumen {
  alumnos: { total: number; nuevos: number; bajas_nuevas: number; reincorporados: number };
  resultados: { total: number; nuevos: number; cambiados: number; sin_cambios: number };
  actividades: { total: number; nuevas: number; actualizadas: number; sin_clasificar: number };
  docentes: number;
  comision_nueva: boolean;
  avisos: { codigo: string; [clave: string]: unknown }[];
  duracion_ms: number;
}

/** Llama a la RPC dentro de la transacción abierta de `cliente` y devuelve el objeto de respuesta. */
export async function ingestar(
  cliente: Cliente,
  snapshot: unknown,
  opciones?: Record<string, unknown>,
): Promise<RespuestaIngesta> {
  const texto = typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot);
  const respuesta = await cliente.valor<RespuestaIngesta>(`SELECT public.ingestar_snapshot($1::jsonb, $2::jsonb) AS r`, [
    texto,
    JSON.stringify(opciones ?? {}),
  ]);
  return respuesta;
}

/**
 * Llamada de una sola vez: abre una transacción como `usuario`, ejecuta la RPC y la revierte. Sirve
 * para comprobar la respuesta; para mirar lo que escribió, usar `ingestar` dentro de `como`.
 */
export function llamarIngesta(
  db: Db,
  usuario: string | null,
  snapshot: unknown,
  opciones?: Record<string, unknown>,
  preparar?: (cliente: Cliente) => Promise<void>,
): Promise<RespuestaIngesta> {
  return como(db, usuario, (c) => ingestar(c, snapshot, opciones), preparar);
}

/** Cantidad de filas de las tablas de hechos y registro (con privilegios de dueño). */
export async function contarHechos(cliente: Cliente): Promise<Record<string, number>> {
  const tablas = [
    'alumno',
    'inscripcion',
    'resultado',
    'resultado_historial',
    'estado_alumno',
    'snapshot',
    'actividad',
    'comision',
    'docente_comision',
  ];
  const cuentas: Record<string, number> = {};
  for (const tabla of tablas) cuentas[tabla] = await cliente.cuenta(`public.${tabla}`);
  return cuentas;
}

export interface OpcionesEscenario {
  /** Rol del usuario creado (por omisión `tutor`). */
  rol?: string;
  /** Dónde tiene alcance: una o más comisiones del documento, el dictado, la carrera o ninguno. */
  alcance?: 'comision' | 'dictado' | 'carrera' | 'ninguno';
  /** Grupos de Moodle con alcance cuando `alcance` es `comision` (por omisión todos los del documento). */
  grupos?: number[];
  /** Correo del usuario (por omisión según el rol). */
  email?: string;
  /** Registra las comisiones del documento de antemano (por omisión sí con alcance de comisión). */
  comisiones?: boolean;
  catalogo?: OpcionesCatalogo;
}

/**
 * Prepara, con privilegios de dueño, el catálogo del documento y un usuario con perfil y alcance.
 * Devuelve el identificador del usuario para `como`.
 */
export async function escenario(
  db: Cliente,
  snapshot: Documento,
  opciones: OpcionesEscenario = {},
): Promise<{ usuario: string; catalogo: CatalogoRegistrado }> {
  const alcance = opciones.alcance ?? 'comision';
  const rol = opciones.rol ?? 'tutor';
  const catalogo = await registrarCatalogoPara(db, snapshot, {
    ...opciones.catalogo,
    comisiones: opciones.comisiones ?? alcance === 'comision',
  });
  const alcances: { tipo: string; ref_id: string }[] = [];
  if (alcance === 'comision') {
    for (const c of snapshot.comisiones) {
      if (opciones.grupos === undefined || opciones.grupos.includes(c.moodle_group_id)) {
        alcances.push({ tipo: 'comision', ref_id: idComisionDeDocumento(catalogo.dictadoId, c.moodle_group_id) });
      }
    }
  } else if (alcance === 'dictado') {
    alcances.push({ tipo: 'dictado', ref_id: catalogo.dictadoId });
  } else if (alcance === 'carrera') {
    alcances.push({ tipo: 'carrera', ref_id: catalogo.carreraId });
  }
  const email = opciones.email ?? `${rol}.prueba@example.edu`;
  const usuario = await insertarUsuario(db, { email, nombre: `Usuario ${rol} Ficticio`, rol }, alcances);
  return { usuario, catalogo };
}

/** Valor obligatorio: falla con un mensaje claro si falta (las pruebas no usan el operador `!`). */
export function req<T>(valor: T | null | undefined, que = 'valor'): T {
  if (valor === undefined || valor === null) throw new Error(`Falta un ${que} que la prueba da por existente`);
  return valor;
}
