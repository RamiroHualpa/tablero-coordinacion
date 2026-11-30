/**
 * Tipado de filas por tabla (esquema `public` de `supabase/migrations/`). Solo las columnas que usa
 * el tablero. Las fechas llegan como texto ISO (`timestamptz`) o `AAAA-MM-DD` (`date`); los `numeric`
 * llegan como número (PostgREST los serializa como JSON numérico).
 */

export type Uuid = string;
export type FechaHora = string;
export type Fecha = string;

export type Rol = 'admin' | 'coordinacion_carrera' | 'coordinacion_materia' | 'tutor' | 'lectura';
export type Capacidad = 'ingestar' | 'catalogo_escribir' | 'gestion_escribir' | 'usuarios_administrar';
export type TipoActividadFila =
  | 'tp'
  | 'parcial'
  | 'recuperatorio'
  | 'tpi'
  | 'cierre_unidad'
  | 'cuestionario'
  | 'otro';
export type Clasificacion = 'activo' | 'en_riesgo' | 'inactivo' | 'baja';
export type AccesoMoodle = 'registrado' | 'nunca' | 'sin_dato';

export interface Carrera {
  id: Uuid;
  codigo: string;
  nombre: string;
}

export interface Campus {
  id: Uuid;
  alias: string;
  url: string;
  sede: string;
}

export interface Periodo {
  id: Uuid;
  codigo: string;
  nombre: string;
  inicio: Fecha;
  fin: Fecha;
}

export interface Materia {
  id: Uuid;
  carrera_id: Uuid;
  codigo: string;
  nombre: string;
  anio_plan: number | null;
}

export interface Dictado {
  id: Uuid;
  materia_id: Uuid;
  periodo_id: Uuid;
  campus_id: Uuid;
  moodle_course_id: number;
  nombre_curso: string;
  reglas: unknown;
  umbrales: Record<string, unknown>;
  estado: 'activo' | 'cerrado';
}

export interface Comision {
  id: Uuid;
  dictado_id: Uuid;
  moodle_group_id: number;
  nombre: string;
  estado: 'activa' | 'cerrada';
}

export interface DocenteComision {
  id: Uuid;
  comision_id: Uuid;
  moodle_user_id: number;
  nombre: string;
  rol: 'tutor' | 'profesor' | 'coordinador' | 'otro';
}

export interface Actividad {
  id: Uuid;
  dictado_id: Uuid;
  cmid: number;
  modulo: 'assign' | 'quiz' | 'forum' | 'lesson' | 'workshop' | 'otro';
  titulo: string;
  seccion: string | null;
  vence: FechaHora | null;
  nota_max: number | null;
  escala: unknown;
  visible: boolean;
  clave: string | null;
  tipo: TipoActividadFila;
  obligatoria: boolean;
  aprobacion_min: number | null;
  aprobacion_etiquetas: string[] | null;
  incluida: boolean;
  clasificada: boolean;
}

export interface Alumno {
  id: Uuid;
  campus_id: Uuid;
  moodle_user_id: number;
  apellido: string;
  nombres: string;
}

export interface Inscripcion {
  id: Uuid;
  alumno_id: Uuid;
  comision_id: Uuid;
  estado: 'activa' | 'baja';
  motivo_baja: 'suspendido_en_moodle' | 'ausente_del_snapshot' | null;
  baja_en: FechaHora | null;
  primera_vez_visto: FechaHora;
  ultima_vez_visto: FechaHora;
}

export interface Snapshot {
  id: Uuid;
  dictado_id: Uuid;
  comision_id: Uuid;
  fecha_corte: FechaHora;
  modo: 'tutor' | 'materia' | 'coordinacion';
  subido_por: Uuid | null;
  subido_en: FechaHora;
  version_contrato: string;
  herramienta: string;
  hash: string;
  resumen: Record<string, unknown>;
  errores: unknown;
  estado: 'aplicado' | 'rechazado';
}

export interface Resultado {
  id: Uuid;
  inscripcion_id: Uuid;
  actividad_id: Uuid;
  comision_id: Uuid;
  entrega: 'entregada' | 'borrador' | 'sin_entrega' | 'no_aplica';
  entregada_en: FechaHora | null;
  correccion: 'corregida' | 'pendiente' | 'no_aplica';
  nota: number | null;
  nota_texto: string | null;
  calificada_en: FechaHora | null;
  snapshot_id: Uuid;
}

export interface EstadoAlumno {
  id: Uuid;
  snapshot_id: Uuid;
  inscripcion_id: Uuid;
  comision_id: Uuid;
  fecha_corte: FechaHora;
  activo_en_moodle: boolean;
  acceso_materia: AccesoMoodle;
  ultimo_acceso_materia: FechaHora | null;
  acceso_campus: AccesoMoodle;
  ultimo_acceso_campus: FechaHora | null;
  entregadas: number;
  vencidas_sin_entregar: number;
  dias_sin_abrir: number | null;
  /** Calculada y guardada por el change 7; `null` = «sin clasificar». El cliente nunca la recalcula. */
  clasificacion: Clasificacion | null;
  motivos: string[] | null;
}

interface IndicadoresBase {
  fecha: Fecha;
  matriculados: number;
  activos: number;
  en_riesgo: number;
  inactivos: number;
  bajas: number;
  sin_dato_acceso: number;
  base_inicial: number | null;
  desertores: number | null;
  base_tardia: boolean | null;
  tasa_desercion: number | null;
  entregas_esperadas: number | null;
  entregas_hechas: number | null;
  entregas_al_dia: number | null;
  correccion_pendiente: number | null;
  espera_max_dias: number | null;
  frescura_horas: number | null;
}

export interface IndicadorComision extends IndicadoresBase {
  id: Uuid;
  comision_id: Uuid;
  snapshot_id: Uuid | null;
  fecha_corte: FechaHora | null;
}

export interface IndicadorDictado extends IndicadoresBase {
  id: Uuid;
  dictado_id: Uuid;
  comisiones_con_datos: number;
  comisiones_totales: number;
}

export interface IndicadorCarrera extends IndicadoresBase {
  id: Uuid;
  carrera_id: Uuid;
  comisiones_con_datos: number;
  comisiones_totales: number;
}

export type EstadoAlerta = 'abierta' | 'en_revision' | 'resuelta' | 'descartada';
export type AmbitoAlerta = 'comision' | 'dictado' | 'carrera';

export interface Alerta {
  id: Uuid;
  clave: string;
  tipo: string;
  nivel: 'aviso' | 'critica';
  ambito: AmbitoAlerta;
  ambito_id: Uuid;
  valor: number | null;
  umbral: number | null;
  estado: EstadoAlerta;
  responsable_id: Uuid | null;
  notas: string | null;
  detalle: unknown;
  abierta_en: FechaHora;
  cerrada_en: FechaHora | null;
}

export interface Bitacora {
  id: Uuid;
  ambito: AmbitoAlerta;
  ambito_id: Uuid;
  fecha: Fecha;
  texto: string;
  autor_id: Uuid;
  alerta_id: Uuid | null;
  automatica: boolean;
}

export interface VistaGuardada {
  id: Uuid;
  usuario_id: Uuid;
  nombre: string;
  definicion: unknown;
  compartida: boolean;
}

export interface Perfil {
  user_id: Uuid;
  nombre: string;
  rol: Rol;
  activo: boolean;
}

export interface Alcance {
  id: Uuid;
  user_id: Uuid;
  tipo: 'carrera' | 'dictado' | 'comision';
  ref_id: Uuid;
}

export interface RolCapacidad {
  rol: Rol;
  capacidad: Capacidad;
}

/** Respuesta de la función `perfiles_del_alcance()`. */
export interface PerfilVisible {
  user_id: Uuid;
  nombre: string;
  rol: Rol;
}

/** Tablas que el tablero lee o escribe, con el tipo de su fila. */
export interface TablasDatos {
  carrera: Carrera;
  campus: Campus;
  periodo: Periodo;
  materia: Materia;
  dictado: Dictado;
  comision: Comision;
  docente_comision: DocenteComision;
  actividad: Actividad;
  alumno: Alumno;
  inscripcion: Inscripcion;
  snapshot: Snapshot;
  resultado: Resultado;
  estado_alumno: EstadoAlumno;
  indicador_comision: IndicadorComision;
  indicador_dictado: IndicadorDictado;
  indicador_carrera: IndicadorCarrera;
  alerta: Alerta;
  bitacora: Bitacora;
  vista_guardada: VistaGuardada;
  perfil: Perfil;
  alcance: Alcance;
  rol_capacidad: RolCapacidad;
}

export type NombreTabla = keyof TablasDatos;

export const NOMBRES_DE_TABLA = [
  'carrera',
  'campus',
  'periodo',
  'materia',
  'dictado',
  'comision',
  'docente_comision',
  'actividad',
  'alumno',
  'inscripcion',
  'snapshot',
  'resultado',
  'estado_alumno',
  'indicador_comision',
  'indicador_dictado',
  'indicador_carrera',
  'alerta',
  'bitacora',
  'vista_guardada',
  'perfil',
  'alcance',
  'rol_capacidad',
] as const satisfies readonly NombreTabla[];

/** Filas del detalle de un dictado (lo que carga `useDetalleDictado`). */
export interface FilasDetalle {
  alumnos: Alumno[];
  inscripciones: Inscripcion[];
  actividades: Actividad[];
  resultados: Resultado[];
  /** `estado_alumno` del último corte de cada inscripción (un registro por inscripción). */
  estados: EstadoAlumno[];
}
