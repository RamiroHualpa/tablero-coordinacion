/**
 * Ayudantes de las pruebas del cálculo de indicadores y alertas (change 7).
 *
 * `construirComision` inserta, con privilegios de dueño, un catálogo mínimo y ficticio (carrera,
 * materia, periodo, campus, dictado, comisión), las actividades, un snapshot aplicado, las
 * inscripciones, la serie de `estado_alumno` y los resultados. Todas las fechas se dan relativas al
 * momento de corte `T` («hace 14 días», «vence en 2 días»), así que cada caso se lee en una línea.
 * Los UUID son deterministas por clave natural y no hay datos personales (todo es ficticio).
 */

import { createHash } from 'node:crypto';

import { uuidDeterminista, type Cliente } from './arnes';

/** Momento de corte por omisión de las pruebas (10:00 en Buenos Aires). */
export const CORTE = '2026-11-20T10:00:00-03:00';

const DIA_MS = 86_400_000;

/** `base` desplazado `dias` días (con decimales); negativo es hacia adelante. Devuelve ISO en UTC. */
export function haceDias(base: string, dias: number): string {
  return new Date(new Date(base).getTime() - dias * DIA_MS).toISOString();
}

/** Fecha (AAAA-MM-DD) de Buenos Aires de un instante, desplazada `dias` días hacia atrás. */
export function diaLocalHace(base: string, dias: number): string {
  return new Date(new Date(base).getTime() - 3 * 3_600_000 - dias * DIA_MS).toISOString().slice(0, 10);
}

export type Acceso = 'registrado' | 'nunca' | 'sin_dato';
export type Entrega = 'entregada' | 'borrador' | 'sin_entrega';

export interface ResultadoSpec {
  entrega: Entrega;
  /** Días antes de `T` en que se entregó (por omisión 60: lejos de cualquier umbral). */
  hace?: number;
  correccion?: 'pendiente' | 'corregida' | 'no_aplica';
}

export interface AlumnoSpec {
  /** Acceso a la materia (por omisión `registrado`). */
  materia?: Acceso;
  /** Días desde el último acceso a la materia, con `materia: 'registrado'` (por omisión 1). */
  abrio?: number;
  /** Acceso al campus (por omisión `registrado`). */
  campus?: Acceso;
  /** Días desde el último acceso al campus (por omisión 1). */
  campusHace?: number;
  /** Resultado por índice de actividad; las que no se indican quedan `sin_entrega`. */
  resultados?: Record<number, Entrega | ResultadoSpec>;
  /** Entregó todas las actividades (hace 60 días salvo que `resultados` diga otra cosa). */
  todoEntregado?: boolean;
  /** La inscripción está en baja. */
  baja?: boolean;
  /** `primera_vez_visto` (por omisión el primer corte). */
  visto?: string;
}

export interface ActividadSpec {
  /** Días hasta el vencimiento respecto de `T` (negativo: ya venció; `null`: sin fecha). Por omisión -7. */
  vence?: number | null;
  tipo?: string;
  modulo?: string;
  incluida?: boolean;
  visible?: boolean;
}

export interface OpcionesDictado {
  /** Clave natural: dos dictados con la misma clave comparten catálogo. */
  clave?: string;
  /** Instante de corte `T` (por omisión `CORTE`). */
  corte?: string;
  /** Días entre el inicio del periodo y `T` (por omisión 60). */
  diasDesdeInicio?: number;
  actividades?: ActividadSpec[];
  umbrales?: Record<string, unknown>;
  estado?: 'activo' | 'cerrado';
  /** Carrera donde cuelga la materia (por omisión `T1`). */
  carrera?: string;
}

export interface DictadoConstruido {
  clave: string;
  corte: string;
  carreraId: string;
  dictadoId: string;
  periodoId: string;
  campusId: string;
  materiaId: string;
  inicio: string;
  actividades: { id: string; cmid: number; vence: string | null }[];
}

export interface OpcionesComision {
  clave?: string;
  alumnos?: AlumnoSpec[];
  /** Si se pasa, la comisión se agrega a ese dictado; si no, se crea uno con `dictado`. */
  contexto?: DictadoConstruido;
  dictado?: OpcionesDictado;
  /** Instante de corte del snapshot (por omisión el del dictado). */
  corte?: string;
  /** Días antes de `T` del primer snapshot (por omisión el mismo corte: un solo snapshot). */
  primerCorteHace?: number;
  estado?: 'activa' | 'cerrada';
}

export interface ComisionConstruida {
  comisionId: string;
  snapshotId: string;
  dictado: DictadoConstruido;
  /** Identificadores de inscripción en el orden de `alumnos`. */
  inscripciones: string[];
}

const hash = (clave: string): string => createHash('sha256').update(clave).digest('hex');

/** Inserta por tandas una consulta `INSERT … VALUES` con parámetros. */
async function insertarFilas(c: Cliente, cabecera: string, filas: unknown[][], tanda = 200): Promise<void> {
  for (let i = 0; i < filas.length; i += tanda) {
    const parte = filas.slice(i, i + tanda);
    const columnas = parte[0]?.length ?? 0;
    const valores = parte
      .map((_, k) => `(${Array.from({ length: columnas }, (_u, j) => `$${String(k * columnas + j + 1)}`).join(', ')})`)
      .join(', ');
    await c.query(`${cabecera} VALUES ${valores}`, parte.flat());
  }
}

/** Catálogo mínimo y actividades de un dictado. Idempotente por `clave`. */
export async function construirDictado(c: Cliente, opciones: OpcionesDictado = {}): Promise<DictadoConstruido> {
  const clave = opciones.clave ?? 'd1';
  const corte = opciones.corte ?? CORTE;
  const carrera = opciones.carrera ?? 'T1';
  const inicio = diaLocalHace(corte, opciones.diasDesdeInicio ?? 60);
  const construido: DictadoConstruido = {
    clave,
    corte,
    carreraId: uuidDeterminista(`ind/carrera/${carrera}`),
    dictadoId: uuidDeterminista(`ind/dictado/${clave}`),
    periodoId: uuidDeterminista(`ind/periodo/${clave}`),
    campusId: uuidDeterminista('ind/campus'),
    materiaId: uuidDeterminista(`ind/materia/${clave}`),
    inicio,
    actividades: [],
  };
  await c.query(`INSERT INTO public.carrera (id, codigo, nombre) VALUES ($1, $2, 'Carrera ficticia') ON CONFLICT DO NOTHING`, [
    construido.carreraId,
    carrera,
  ]);
  await c.query(
    `INSERT INTO public.campus (id, alias, url, sede) VALUES ($1, 'sede-ind', 'https://campus.example.edu', 'Sede ficticia')
     ON CONFLICT DO NOTHING`,
    [construido.campusId],
  );
  await c.query(`INSERT INTO public.periodo (id, codigo, nombre, inicio, fin) VALUES ($1, $2, 'Periodo ficticio', $3, $4)`, [
    construido.periodoId,
    `P-${clave}`,
    inicio,
    diaLocalHace(corte, -120),
  ]);
  await c.query(`INSERT INTO public.materia (id, carrera_id, codigo, nombre) VALUES ($1, $2, $3, 'Materia ficticia')`, [
    construido.materiaId,
    construido.carreraId,
    `M-${clave}`,
  ]);
  await c.query(
    `INSERT INTO public.dictado (id, materia_id, periodo_id, campus_id, moodle_course_id, nombre_curso, umbrales, estado)
     VALUES ($1, $2, $3, $4, $5, 'Curso ficticio', $6::jsonb, $7)`,
    [
      construido.dictadoId,
      construido.materiaId,
      construido.periodoId,
      construido.campusId,
      1 + (parseInt(hash(clave).slice(0, 6), 16) % 900_000),
      JSON.stringify(opciones.umbrales ?? {}),
      opciones.estado ?? 'activo',
    ],
  );
  const actividades = opciones.actividades ?? [{ vence: -7 }];
  const filas = actividades.map((a, i) => {
    const vence = a.vence === undefined ? -7 : a.vence;
    const instante = vence === null ? null : haceDias(corte, -vence);
    const id = uuidDeterminista(`ind/actividad/${clave}/${String(i)}`);
    construido.actividades.push({ id, cmid: 1000 + i, vence: instante });
    return [
      id, construido.dictadoId, 1000 + i, a.modulo ?? 'assign', `Actividad ${String(i)}`, instante, a.tipo ?? 'tp',
      a.incluida ?? true, a.visible ?? true, true,
    ];
  });
  await insertarFilas(
    c,
    'INSERT INTO public.actividad (id, dictado_id, cmid, modulo, titulo, vence, tipo, incluida, visible, clasificada)',
    filas,
  );
  return construido;
}

/**
 * Crea (o reutiliza) el dictado y una comisión con su snapshot aplicado, alumnos, serie y resultados.
 */
export async function construirComision(c: Cliente, opciones: OpcionesComision = {}): Promise<ComisionConstruida> {
  const clave = opciones.clave ?? 'c1';
  const dictado = opciones.contexto ?? (await construirDictado(c, opciones.dictado ?? {}));
  const corte = opciones.corte ?? dictado.corte;
  const primerCorte = opciones.primerCorteHace === undefined ? corte : haceDias(corte, opciones.primerCorteHace);
  const comisionId = uuidDeterminista(`ind/comision/${dictado.clave}/${clave}`);
  const snapshotId = uuidDeterminista(`ind/snapshot/${comisionId}/${corte}`);
  const alumnos = opciones.alumnos ?? [];

  await c.query(`INSERT INTO public.comision (id, dictado_id, moodle_group_id, nombre, estado) VALUES ($1, $2, $3, $4, $5)`, [
    comisionId,
    dictado.dictadoId,
    1 + (parseInt(hash(`${dictado.clave}/${clave}`).slice(0, 6), 16) % 900_000),
    `Comisión ${clave}`,
    opciones.estado ?? 'activa',
  ]);
  if (opciones.primerCorteHace !== undefined && opciones.primerCorteHace > 0) {
    await insertarSnapshot(c, dictado, comisionId, uuidDeterminista(`ind/snapshot/${comisionId}/primero`), primerCorte);
  }
  await insertarSnapshot(c, dictado, comisionId, snapshotId, corte);

  const inscripciones: string[] = [];
  const inscripcionFilas: unknown[][] = [];
  const alumnoFilas: unknown[][] = [];
  const estadoFilas: unknown[][] = [];
  const resultadoFilas: unknown[][] = [];
  alumnos.forEach((a, i) => {
    const inscripcionId = uuidDeterminista(`ind/inscripcion/${comisionId}/${String(i)}`);
    const alumnoId = uuidDeterminista(`ind/alumno/${comisionId}/${String(i)}`);
    inscripciones.push(inscripcionId);
    alumnoFilas.push([alumnoId, dictado.campusId, 100_000 + (parseInt(hash(comisionId).slice(0, 4), 16) % 800) * 100 + i, 'Apellido-Prueba', `Nombre${String(i)}`]);
    inscripcionFilas.push([
      inscripcionId, alumnoId, comisionId, a.baja === true ? 'baja' : 'activa', a.baja === true ? 'suspendido_en_moodle' : null,
      a.baja === true ? corte : null, a.visto ?? primerCorte, corte,
    ]);
    const materia = a.materia ?? 'registrado';
    const campus = a.campus ?? 'registrado';
    estadoFilas.push([
      uuidDeterminista(`ind/estado/${inscripcionId}/${corte}`), snapshotId, inscripcionId, comisionId, corte, a.baja !== true,
      materia, materia === 'registrado' ? haceDias(corte, a.abrio ?? 1) : null,
      campus, campus === 'registrado' ? haceDias(corte, a.campusHace ?? 1) : null,
    ]);
    dictado.actividades.forEach((act, k) => {
      const dado = a.resultados?.[k];
      const base: ResultadoSpec | undefined =
        dado === undefined ? (a.todoEntregado === true ? { entrega: 'entregada' } : undefined) : typeof dado === 'string' ? { entrega: dado } : dado;
      const entrega = base?.entrega ?? 'sin_entrega';
      resultadoFilas.push([
        uuidDeterminista(`ind/resultado/${inscripcionId}/${act.id}`), inscripcionId, act.id, comisionId, entrega,
        entrega === 'entregada' || entrega === 'borrador' ? haceDias(corte, base?.hace ?? 60) : null,
        base?.correccion ?? (entrega === 'entregada' ? 'corregida' : 'no_aplica'), snapshotId,
      ]);
    });
  });
  await insertarFilas(c, 'INSERT INTO public.alumno (id, campus_id, moodle_user_id, apellido, nombres)', alumnoFilas);
  await insertarFilas(
    c,
    'INSERT INTO public.inscripcion (id, alumno_id, comision_id, estado, motivo_baja, baja_en, primera_vez_visto, ultima_vez_visto)',
    inscripcionFilas,
  );
  await insertarFilas(
    c,
    `INSERT INTO public.estado_alumno (id, snapshot_id, inscripcion_id, comision_id, fecha_corte, activo_en_moodle,
       acceso_materia, ultimo_acceso_materia, acceso_campus, ultimo_acceso_campus)`,
    estadoFilas,
  );
  await insertarFilas(
    c,
    `INSERT INTO public.resultado (id, inscripcion_id, actividad_id, comision_id, entrega, entregada_en, correccion, snapshot_id)`,
    resultadoFilas,
  );
  return { comisionId, snapshotId, dictado, inscripciones };
}

async function insertarSnapshot(c: Cliente, d: DictadoConstruido, comisionId: string, id: string, corte: string): Promise<void> {
  await c.query(
    `INSERT INTO public.snapshot (id, dictado_id, comision_id, fecha_corte, modo, version_contrato, herramienta, hash, estado)
     VALUES ($1, $2, $3, $4, 'tutor', '1.0.0', 'pruebas', $5, 'aplicado')`,
    [id, d.dictadoId, comisionId, corte, hash(id)],
  );
}

/** Llama a `recalcular_indicadores` con el reloj fijado (como dueño). */
export async function recalcular(c: Cliente, comisionId: string, ahora: string = CORTE): Promise<void> {
  await c.query('SELECT public.recalcular_indicadores($1, $2::timestamptz)', [comisionId, ahora]);
}

/** Estado de una inscripción en el último snapshot: lo que guarda `estado_alumno`. */
export interface Clasificado {
  clasificacion: string | null;
  motivos: string[] | null;
  es_activo: boolean | null;
  es_en_riesgo: boolean | null;
  es_inactivo: boolean | null;
  nunca_abrio: boolean | null;
  racha_sin_entregar: number | null;
  dias_sin_abrir: number | null;
}

/** Clasificación guardada de las inscripciones dadas (en el orden pedido). */
export async function clasificados(c: Cliente, inscripciones: string[]): Promise<Clasificado[]> {
  const filas = await c.query<Clasificado & { inscripcion_id: string }>(
    `SELECT inscripcion_id::text, clasificacion, motivos, es_activo, es_en_riesgo, es_inactivo, nunca_abrio,
            racha_sin_entregar, dias_sin_abrir
       FROM public.estado_alumno WHERE inscripcion_id = ANY ($1::uuid[])`,
    [inscripciones],
  );
  return inscripciones.map((id) => {
    const fila = filas.find((f) => f.inscripcion_id === id);
    if (fila === undefined) throw new Error('Inscripción sin fila de estado_alumno');
    return fila;
  });
}

/** Clasificación de un solo alumno construido con `AlumnoSpec`. */
export async function clasificar(
  c: Cliente,
  alumno: AlumnoSpec,
  opciones: Omit<OpcionesComision, 'alumnos'> = {},
): Promise<Clasificado> {
  const comision = await construirComision(c, { ...opciones, alumnos: [alumno] });
  await recalcular(c, comision.comisionId);
  const [fila] = await clasificados(c, comision.inscripciones);
  if (fila === undefined) throw new Error('Sin clasificación');
  return fila;
}

/** Fila más reciente de `indicador_comision` con los números convertidos a JavaScript. */
export interface IndicadorFila {
  fecha: string;
  fecha_corte: string;
  matriculados: number;
  activos: number;
  en_riesgo: number;
  inactivos: number;
  bajas: number;
  sin_dato_acceso: number;
  base_inicial: number;
  desertores: number;
  base_tardia: boolean;
  tasa_desercion: number | null;
  entregas_esperadas: number;
  entregas_hechas: number;
  entregas_al_dia: number | null;
  correccion_pendiente: number;
  espera_max_dias: number | null;
  frescura_horas: number | null;
}

const COLUMNAS_INDICADOR = `fecha::text, fecha_corte::text, matriculados, activos, en_riesgo, inactivos, bajas, sin_dato_acceso,
  base_inicial, desertores, base_tardia, tasa_desercion::float8 AS tasa_desercion, entregas_esperadas, entregas_hechas,
  entregas_al_dia::float8 AS entregas_al_dia, correccion_pendiente, espera_max_dias::float8 AS espera_max_dias,
  frescura_horas::float8 AS frescura_horas`;

export async function indicadorDe(c: Cliente, comisionId: string): Promise<IndicadorFila> {
  const [fila] = await c.query<IndicadorFila>(
    `SELECT ${COLUMNAS_INDICADOR} FROM public.indicador_comision WHERE comision_id = $1 ORDER BY fecha DESC LIMIT 1`,
    [comisionId],
  );
  if (fila === undefined) throw new Error('La comisión no tiene fila de indicador_comision');
  return fila;
}

export interface AlertaFila {
  id: string;
  clave: string;
  tipo: string;
  nivel: string;
  ambito: string;
  ambito_id: string;
  valor: number | null;
  umbral: number | null;
  estado: string;
  responsable_id: string | null;
  notas: string | null;
  abierta_en: string;
  cerrada_en: string | null;
  detalle: Record<string, unknown> | null;
  condicion_vigente: boolean;
  evaluada_en: string | null;
  cerrada_automaticamente: boolean;
}

/** Alertas (de todos los estados) con una clave que empieza por el prefijo, de la más antigua a la más nueva. */
export function alertasDe(c: Cliente, prefijo: string): Promise<AlertaFila[]> {
  return c.query<AlertaFila>(
    `SELECT id::text, clave, tipo, nivel, ambito, ambito_id::text, valor::float8 AS valor, umbral::float8 AS umbral, estado,
            responsable_id::text, notas, abierta_en::text, cerrada_en::text, detalle, condicion_vigente,
            evaluada_en::text, cerrada_automaticamente
       FROM public.alerta WHERE clave LIKE $1 ORDER BY abierta_en, creado_en, id`,
    [`${prefijo}%`],
  );
}

/** Instante ISO `dias` días después de `T`: el «ahora» de las pruebas de frescura. */
export function despuesDeCorte(dias: number, corte: string = CORTE): string {
  return haceDias(corte, -dias);
}
