/**
 * Lógica pura de la vista Comisión (sin React): padrón ordenado por apellido, matriz alumno × actividad,
 * condiciones calculadas con el evaluador del change 6 (vía `evaluarCondiciones`) y resumen.
 *
 * La clasificación de cada alumno se LEE de `estado_alumno.clasificacion` del último corte; nunca se
 * recalcula en el cliente. También la usa la vista Alumno (ficha por dictado).
 */

import { clasificacionVisible, ultimoEstadoPorInscripcion } from '../../../datos/clasificacion';
import type { EtiquetaClasificacion } from '../../../datos/clasificacion';
import { evaluarCondiciones } from '../../../datos/evaluarCondiciones';
import type { EvaluacionDeAlumno, ResultadoEvaluarCondiciones } from '../../../datos/evaluarCondiciones';
import type { Actividad, Dictado, EstadoAlumno, FilasDetalle, Resultado } from '../../../datos/tipos';
import { formatearFechaHora } from '../../../ui';

/** Orden de presentación de las etiquetas (para filtros y resumen). */
export const ETIQUETAS_EN_ORDEN: readonly EtiquetaClasificacion[] = [
  'activo',
  'en_riesgo',
  'inactivo',
  'baja',
  'sin_clasificar',
  'sin_dato_de_acceso',
];

export const TEXTO_ETIQUETA: Record<EtiquetaClasificacion, string> = {
  activo: 'Activo',
  en_riesgo: 'En riesgo',
  inactivo: 'Inactivo',
  baja: 'Baja',
  sin_clasificar: 'Sin clasificar',
  sin_dato_de_acceso: 'Sin dato de acceso',
};

const TEXTO_MOTIVO: Record<string, string> = {
  racha: 'Racha de actividades sin entregar',
  sin_abrir_inactivo: 'Muchos días sin abrir la materia',
  campus_sin_materia: 'Entra al campus pero no a la materia',
  mucho_sin_abrir_con_pendiente: 'Muchos días sin abrir y con entregas vencidas',
  nunca_abrio: 'Nunca abrió la materia',
  sin_dato_acceso: 'Moodle no informó el acceso',
};

/** Texto legible de un motivo guardado (si no se conoce, se muestra tal cual). */
export function textoDeMotivo(motivo: string): string {
  return TEXTO_MOTIVO[motivo] ?? motivo;
}

/** «Apellido, Nombres». */
export function nombreCompleto(alumno: { apellido: string; nombres: string }): string {
  return `${alumno.apellido}, ${alumno.nombres}`;
}

/** Orden de padrón: apellido, nombres y, para desempatar de forma estable, id. */
export function compararAlumnos(
  a: { apellido: string; nombres: string; id: string },
  b: { apellido: string; nombres: string; id: string },
): number {
  return a.apellido.localeCompare(b.apellido, 'es') || a.nombres.localeCompare(b.nombres, 'es') || a.id.localeCompare(b.id);
}

/**
 * Actividades de la matriz: solo las incluidas, por fecha de vencimiento (las sin fecha al final) y
 * título.
 */
export function actividadesDeLaMatriz(actividades: readonly Actividad[]): Actividad[] {
  return actividades
    .filter((a) => a.incluida)
    .sort((a, b) => {
      if (a.vence !== b.vence) {
        if (a.vence === null) return 1;
        if (b.vence === null) return -1;
        return a.vence < b.vence ? -1 : 1;
      }
      return a.titulo.localeCompare(b.titulo, 'es', { numeric: true });
    });
}

export type NivelCelda = 'ok' | 'aviso' | 'critica' | 'neutro';

export interface CeldaEntrega {
  simbolo: string;
  /** Texto accesible y filtrable: «Corregida 66,00», «Sin entrega», etc. */
  texto: string;
  nivel: NivelCelda;
}

/** Símbolo y texto de una celda de la matriz (el nivel nunca se comunica solo con color). */
export function describirResultado(
  resultado: Pick<Resultado, 'entrega' | 'correccion' | 'nota' | 'nota_texto'> | undefined,
): CeldaEntrega {
  if (resultado === undefined) return { simbolo: '–', texto: 'Sin dato', nivel: 'neutro' };
  const nota = resultado.nota_texto ?? (resultado.nota === null ? null : new Intl.NumberFormat('es-AR').format(resultado.nota));
  if (resultado.entrega === 'no_aplica') return { simbolo: '–', texto: 'No aplica', nivel: 'neutro' };
  if (resultado.entrega === 'sin_entrega') return { simbolo: '✗', texto: 'Sin entrega', nivel: 'critica' };
  if (resultado.entrega === 'borrador') return { simbolo: '◐', texto: 'Borrador', nivel: 'aviso' };
  if (resultado.correccion === 'corregida') {
    return { simbolo: '✓', texto: nota === null ? 'Corregida' : `Corregida ${nota}`, nivel: 'ok' };
  }
  if (resultado.correccion === 'pendiente') return { simbolo: '✓', texto: 'Entregada, corrección pendiente', nivel: 'aviso' };
  return { simbolo: '✓', texto: 'Entregada', nivel: 'ok' };
}

/** Texto del último acceso a la materia a partir de lo guardado en el estado. */
export function textoDeAcceso(
  acceso: EstadoAlumno['acceso_materia'] | undefined,
  ultimo: string | null | undefined,
): string {
  if (acceso === undefined || acceso === 'sin_dato') return 'Sin dato';
  if (acceso === 'nunca') return 'Nunca ingresó';
  return ultimo === null || ultimo === undefined ? 'Sin fecha' : formatearFechaHora(ultimo);
}

export interface FilaPadron {
  /** `inscripcion_id`. */
  id: string;
  alumnoId: string;
  apellido: string;
  nombres: string;
  nombre: string;
  etiqueta: EtiquetaClasificacion;
  textoEstado: string;
  motivos: string[];
  accesoMateria: string;
  entregadas: number | null;
  vencidasSinEntregar: number | null;
  /** Por id de condición: `true`/`false`; vacío si el dictado no tiene reglas válidas. */
  condiciones: Record<string, boolean>;
  estadoFinal: string | null;
}

export interface ComisionArmada {
  padron: FilaPadron[];
  actividades: Actividad[];
  /** Resultado por inscripción y actividad. */
  resultados: ReadonlyMap<string, ReadonlyMap<string, Resultado>>;
  evaluacion: ResultadoEvaluarCondiciones;
}

export function agruparResultados(resultados: readonly Resultado[]): Map<string, Map<string, Resultado>> {
  const mapa = new Map<string, Map<string, Resultado>>();
  for (const r of resultados) {
    const deAlumno = mapa.get(r.inscripcion_id) ?? new Map<string, Resultado>();
    deAlumno.set(r.actividad_id, r);
    mapa.set(r.inscripcion_id, deAlumno);
  }
  return mapa;
}

/** Evalúa las condiciones del dictado para las inscripciones dadas. */
export function evaluarInscripciones(
  dictado: Pick<Dictado, 'reglas'>,
  filas: Pick<FilasDetalle, 'actividades' | 'resultados'>,
  inscripcionIds: readonly string[],
): ResultadoEvaluarCondiciones {
  const porInscripcion = agruparResultados(filas.resultados);
  return evaluarCondiciones(
    dictado,
    filas.actividades,
    inscripcionIds.map((id) => ({ id, resultados: [...(porInscripcion.get(id)?.values() ?? [])] })),
  );
}

function condicionesDe(evaluacion: EvaluacionDeAlumno | undefined): Record<string, boolean> {
  if (evaluacion === undefined) return {};
  return Object.fromEntries(Object.entries(evaluacion.condiciones).map(([id, c]) => [id, c.cumple]));
}

/** Arma el padrón y la matriz de una comisión a partir del detalle del dictado. */
export function armarComision(dictado: Pick<Dictado, 'reglas'>, filas: FilasDetalle, comisionId: string): ComisionArmada {
  const inscripciones = filas.inscripciones.filter((i) => i.comision_id === comisionId);
  const alumnoPorId = new Map(filas.alumnos.map((a) => [a.id, a]));
  const estados = ultimoEstadoPorInscripcion(filas.estados);
  const evaluacion = evaluarInscripciones(
    dictado,
    filas,
    inscripciones.map((i) => i.id),
  );
  const padron: FilaPadron[] = [];
  for (const inscripcion of inscripciones) {
    const alumno = alumnoPorId.get(inscripcion.alumno_id);
    if (alumno === undefined) continue;
    const estado = estados.get(inscripcion.id);
    const visible = clasificacionVisible(estado);
    const evaluada = evaluacion.porAlumno.get(inscripcion.id);
    padron.push({
      id: inscripcion.id,
      alumnoId: alumno.id,
      apellido: alumno.apellido,
      nombres: alumno.nombres,
      nombre: nombreCompleto(alumno),
      etiqueta: visible.etiqueta,
      textoEstado: visible.texto,
      motivos: (estado?.motivos ?? []).map(textoDeMotivo),
      accesoMateria: textoDeAcceso(estado?.acceso_materia, estado?.ultimo_acceso_materia),
      entregadas: estado?.entregadas ?? null,
      vencidasSinEntregar: estado?.vencidas_sin_entregar ?? null,
      condiciones: condicionesDe(evaluada),
      estadoFinal: evaluada?.estadoFinal?.etiqueta ?? null,
    });
  }
  padron.sort((a, b) => compararAlumnos({ ...a, id: a.alumnoId }, { ...b, id: b.alumnoId }));
  return {
    padron,
    actividades: actividadesDeLaMatriz(filas.actividades),
    resultados: agruparResultados(filas.resultados.filter((r) => r.comision_id === comisionId)),
    evaluacion,
  };
}

export interface ResumenComision {
  total: number;
  porEtiqueta: Record<EtiquetaClasificacion, number>;
  /** Cuántos cumplen cada condición. */
  porCondicion: { id: string; nombre: string; cumplen: number }[];
}

export function resumirComision(padron: readonly FilaPadron[], evaluacion: ResultadoEvaluarCondiciones): ResumenComision {
  const porEtiqueta = Object.fromEntries(ETIQUETAS_EN_ORDEN.map((e) => [e, 0])) as Record<EtiquetaClasificacion, number>;
  for (const fila of padron) porEtiqueta[fila.etiqueta] += 1;
  return {
    total: padron.length,
    porEtiqueta,
    porCondicion: evaluacion.condiciones.map((c) => ({
      id: c.id,
      nombre: c.nombre,
      cumplen: padron.filter((f) => f.condiciones[c.id] === true).length,
    })),
  };
}
