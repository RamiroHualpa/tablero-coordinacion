/**
 * Cálculo puro de la vista Materia: comparativa y demora por comisión (desde los indicadores ya
 * calculados), curva de entregas por actividad y avance del curso (desde el detalle del dictado) y tabla
 * de actividades. Ninguna salida numera posiciones ni arma rankings: el orden por defecto es el nombre.
 */

import type { Actividad, Comision, IndicadorComision, Inscripcion, Resultado, TipoActividadFila } from '../../datos/tipos';
import { porNombre } from '../_lectura/fechas';

export type MedidaComparativa = 'desercion' | 'entregas' | 'riesgo';
export type OrdenComparativa = 'nombre' | 'valor';

export const ETIQUETA_COMPARATIVA: Record<MedidaComparativa, string> = {
  desercion: 'Deserción',
  entregas: 'Entregas al día',
  riesgo: 'Alumnos en riesgo',
};

export interface FilaComparativa {
  /** Id de la comisión (valor de la selección cruzada `comision`). */
  comision: string;
  nombre: string;
  /** Porcentaje 0..100; `null` sin datos (no cuenta como 0 %). */
  valor: number | null;
  matriculados: number | null;
}

function fraccionDe(i: IndicadorComision, medida: MedidaComparativa): number | null {
  if (medida === 'desercion') return i.tasa_desercion;
  if (medida === 'entregas') return i.entregas_al_dia;
  return i.matriculados > 0 ? i.en_riesgo / i.matriculados : null;
}

/**
 * Una fila por comisión con la medida elegida. Por omisión van por nombre de comisión; el orden por
 * valor (de mayor a menor, los «sin datos» al final) solo se aplica si el usuario lo pide.
 */
export function filasComparativa(
  comisiones: readonly Comision[],
  ultimos: ReadonlyMap<string, IndicadorComision>,
  medida: MedidaComparativa,
  orden: OrdenComparativa,
): FilaComparativa[] {
  const filas = [...comisiones]
    .sort((a, b) => porNombre(a.nombre, b.nombre))
    .map((c): FilaComparativa => {
      const indicador = ultimos.get(c.id);
      const fraccion = indicador === undefined ? null : fraccionDe(indicador, medida);
      return {
        comision: c.id,
        nombre: c.nombre,
        valor: fraccion === null ? null : fraccion * 100,
        matriculados: indicador?.matriculados ?? null,
      };
    });
  if (orden === 'valor') {
    filas.sort((a, b) => (a.valor === null ? 1 : b.valor === null ? -1 : b.valor - a.valor));
  }
  return filas;
}

export interface FilaDemora {
  comision: string;
  nombre: string;
  /** Espera máxima en días; `null` si no hay entregas por corregir. */
  espera: number | null;
  pendientes: number | null;
}

/** Demora de corrección por comisión (espera máxima y entregas pendientes del último corte). */
export function filasDemora(comisiones: readonly Comision[], ultimos: ReadonlyMap<string, IndicadorComision>): FilaDemora[] {
  return [...comisiones]
    .sort((a, b) => porNombre(a.nombre, b.nombre))
    .map((c) => {
      const i = ultimos.get(c.id);
      return { comision: c.id, nombre: c.nombre, espera: i?.espera_max_dias ?? null, pendientes: i?.correccion_pendiente ?? null };
    });
}

/** Una actividad cuenta en los gráficos y porcentajes si está incluida y visible. */
export const cuentaEnGraficos = (a: Actividad): boolean => a.incluida && a.visible;

function porVencimiento(a: Actividad, b: Actividad): number {
  if (a.vence === b.vence) return porNombre(a.titulo, b.titulo);
  if (a.vence === null) return 1;
  if (b.vence === null) return -1;
  return a.vence < b.vence ? -1 : 1;
}

export interface ActividadCurva {
  id: string;
  titulo: string;
  /** Etiqueta del eje: el título, con «(sin clasificar)» si todavía no se clasificó. */
  etiqueta: string;
  vence: string | null;
  vencida: boolean;
  clasificada: boolean;
}

export interface CurvaEntregas {
  actividades: ActividadCurva[];
  /** `actividadId|comisionId` → porcentaje 0..100 de entregas sobre los matriculados activos; `null` si no corresponde. */
  valores: Map<string, number | null>;
  /** Matriculados activos de cada comisión. */
  activos: Map<string, number>;
  /** `actividadId|comisionId` → entregas recibidas (recuento). */
  entregadas: Map<string, number>;
}

export const claveCurva = (actividadId: string, comisionId: string): string => `${actividadId}|${comisionId}`;

/**
 * Porcentaje de entregas por actividad y comisión sobre los matriculados activos (inscripciones
 * `activa`). Solo actividades incluidas y visibles, por fecha de vencimiento. Una actividad que todavía
 * no venció no tiene valor (no se muestra como 0 %); una comisión sin matriculados activos, tampoco.
 */
export function calcularCurva(entrada: {
  actividades: readonly Actividad[];
  inscripciones: readonly Inscripcion[];
  resultados: readonly Resultado[];
  comisiones: readonly string[];
  ahora: Date;
}): CurvaEntregas {
  const { ahora } = entrada;
  const incluidas = entrada.actividades.filter(cuentaEnGraficos).sort(porVencimiento);
  const comisiones = new Set(entrada.comisiones);
  const comisionDeInscripcion = new Map<string, string>();
  const activos = new Map<string, number>(entrada.comisiones.map((c) => [c, 0]));
  for (const i of entrada.inscripciones) {
    if (i.estado !== 'activa' || !comisiones.has(i.comision_id)) continue;
    comisionDeInscripcion.set(i.id, i.comision_id);
    activos.set(i.comision_id, (activos.get(i.comision_id) ?? 0) + 1);
  }
  const idsActividad = new Set(incluidas.map((a) => a.id));
  const entregadas = new Map<string, number>();
  for (const r of entrada.resultados) {
    if (r.entrega !== 'entregada' || !idsActividad.has(r.actividad_id)) continue;
    const comision = comisionDeInscripcion.get(r.inscripcion_id);
    if (comision === undefined) continue;
    const clave = claveCurva(r.actividad_id, comision);
    entregadas.set(clave, (entregadas.get(clave) ?? 0) + 1);
  }
  const actividades = incluidas.map(
    (a): ActividadCurva => ({
      id: a.id,
      titulo: a.titulo,
      etiqueta: a.clasificada ? a.titulo : `${a.titulo} (sin clasificar)`,
      vence: a.vence,
      vencida: a.vence !== null && new Date(a.vence).getTime() <= ahora.getTime(),
      clasificada: a.clasificada,
    }),
  );
  const valores = new Map<string, number | null>();
  for (const a of actividades) {
    for (const c of entrada.comisiones) {
      const total = activos.get(c) ?? 0;
      const clave = claveCurva(a.id, c);
      valores.set(clave, !a.vencida || total === 0 ? null : ((entregadas.get(clave) ?? 0) / total) * 100);
    }
  }
  return { actividades, valores, activos, entregadas };
}

/** Entregas de las comisiones elegidas en una actividad (suma de recuentos sobre la suma de activos). */
export function entregasDeActividad(curva: CurvaEntregas, actividadId: string, comisiones: readonly string[]): number | null {
  const actividad = curva.actividades.find((a) => a.id === actividadId);
  if (!actividad?.vencida) return null;
  let total = 0;
  let hechas = 0;
  for (const c of comisiones) {
    const activos = curva.activos.get(c) ?? 0;
    if (activos === 0) continue;
    total += activos;
    hechas += curva.entregadas.get(claveCurva(actividadId, c)) ?? 0;
  }
  return total === 0 ? null : (hechas / total) * 100;
}

export interface AvanceCurso {
  /** Actividades incluidas y visibles. */
  total: number;
  /** De esas, las que ya vencieron. */
  vencidas: number;
  /** Sin fecha de vencimiento (no cuentan como vencidas). */
  sinFecha: number;
  fraccion: number | null;
}

/** Avance del curso: actividades vencidas sobre el total de las que cuentan. */
export function avanceDelCurso(actividades: readonly Actividad[], ahora: Date): AvanceCurso {
  const cuentan = actividades.filter(cuentaEnGraficos);
  const vencidas = cuentan.filter((a) => a.vence !== null && new Date(a.vence).getTime() <= ahora.getTime()).length;
  return {
    total: cuentan.length,
    vencidas,
    sinFecha: cuentan.filter((a) => a.vence === null).length,
    fraccion: cuentan.length === 0 ? null : vencidas / cuentan.length,
  };
}

export type EstadoActividad = 'incluida' | 'excluida' | 'sin_clasificar';

export interface FilaActividad {
  id: string;
  titulo: string;
  clave: string | null;
  tipo: TipoActividadFila;
  seccion: string | null;
  vence: string | null;
  obligatoria: boolean;
  estado: EstadoActividad;
  /** Está oculta en Moodle (no cuenta en los gráficos aunque esté incluida). */
  oculta: boolean;
}

export const ETIQUETA_TIPO: Record<TipoActividadFila, string> = {
  tp: 'TP',
  parcial: 'Parcial',
  recuperatorio: 'Recuperatorio',
  tpi: 'TPI',
  cierre_unidad: 'Cierre de unidad',
  cuestionario: 'Cuestionario',
  otro: 'Otro',
};

export const ETIQUETA_ESTADO_ACTIVIDAD: Record<EstadoActividad, string> = {
  incluida: 'Incluida',
  excluida: 'Excluida',
  sin_clasificar: 'Sin clasificar',
};

/** Actividades del dictado por vencimiento, con su estado (incluida, excluida o sin clasificar). */
export function filasDeActividades(actividades: readonly Actividad[]): FilaActividad[] {
  return [...actividades].sort(porVencimiento).map((a) => ({
    id: a.id,
    titulo: a.titulo,
    clave: a.clave,
    tipo: a.tipo,
    seccion: a.seccion,
    vence: a.vence,
    obligatoria: a.obligatoria,
    estado: !a.clasificada ? 'sin_clasificar' : a.incluida ? 'incluida' : 'excluida',
    oculta: !a.visible,
  }));
}
