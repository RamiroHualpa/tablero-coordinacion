/**
 * Etiqueta de clasificación de un alumno para mostrar. La clasificación (activo, en riesgo, inactivo,
 * baja) la calcula y guarda el cálculo de indicadores (change 7) en `estado_alumno.clasificacion`; el
 * tablero SOLO la lee del último corte de cada inscripción y NUNCA la recalcula en el cliente.
 */

import type { Clasificacion, EstadoAlumno } from './tipos';

export type EtiquetaClasificacion = Clasificacion | 'sin_clasificar' | 'sin_dato_de_acceso';

export interface ClasificacionVisible {
  etiqueta: EtiquetaClasificacion;
  texto: string;
}

const TEXTOS: Record<EtiquetaClasificacion, string> = {
  activo: 'Activo',
  en_riesgo: 'En riesgo',
  inactivo: 'Inactivo',
  baja: 'Baja',
  sin_clasificar: 'Sin clasificar',
  sin_dato_de_acceso: 'Sin dato de acceso',
};

/**
 * Selector de la clasificación guardada: valor nulo → «sin clasificar»; nulo con `acceso_materia =
 * sin_dato` → «sin dato de acceso» (Moodle no informó el acceso, así que no hay base para clasificar).
 */
export function clasificacionVisible(
  estado: Pick<EstadoAlumno, 'clasificacion' | 'acceso_materia'> | null | undefined,
): ClasificacionVisible {
  if (estado === null || estado === undefined) return { etiqueta: 'sin_clasificar', texto: TEXTOS.sin_clasificar };
  if (estado.clasificacion !== null) return { etiqueta: estado.clasificacion, texto: TEXTOS[estado.clasificacion] };
  const etiqueta: EtiquetaClasificacion = estado.acceso_materia === 'sin_dato' ? 'sin_dato_de_acceso' : 'sin_clasificar';
  return { etiqueta, texto: TEXTOS[etiqueta] };
}

/** Último `estado_alumno` de cada inscripción (por `fecha_corte`), indexado por `inscripcion_id`. */
export function ultimoEstadoPorInscripcion(estados: readonly EstadoAlumno[]): Map<string, EstadoAlumno> {
  const resultado = new Map<string, EstadoAlumno>();
  for (const e of estados) {
    const previo = resultado.get(e.inscripcion_id);
    if (previo === undefined || e.fecha_corte > previo.fecha_corte) resultado.set(e.inscripcion_id, e);
  }
  return resultado;
}
