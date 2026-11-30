/**
 * Envoltorio sobre el evaluador de reglas del change 6 (`app/src/reglas/`). Arma el catálogo desde las
 * filas de `actividad` y los resultados por `clave`, valida las reglas del dictado y evalúa a todos los
 * alumnos de una vez. Nunca reimplementa el lenguaje: si cambian los nombres del evaluador, solo se
 * ajusta este archivo. Si las reglas son inválidas o el dictado no tiene reglas, informa el motivo y
 * el tablero sigue funcionando sin condiciones.
 */

import { evaluarVarios, soloErrores, validarReglas } from '../reglas';
import type {
  ActividadCatalogo,
  Entrada,
  Evaluacion,
  EvaluacionCondicion,
  EvaluacionEstadoFinal,
  EvaluacionNotaFinal,
  Hallazgo,
  Reglas,
  Resultado as ResultadoReglas,
} from '../reglas';
import type { Actividad, Resultado } from './tipos';

export type EstadoReglas = 'ok' | 'sin_reglas' | 'invalidas';

export interface AlumnoParaEvaluar {
  /** Identificador con que se devuelve la evaluación (por ejemplo, `inscripcion_id`). */
  id: string;
  /** Filas de `resultado` del alumno (una por actividad). */
  resultados: readonly Pick<Resultado, 'actividad_id' | 'entrega' | 'correccion' | 'nota' | 'nota_texto'>[];
}

export interface CondicionDefinida {
  id: string;
  nombre: string;
}

export interface EvaluacionDeAlumno {
  /** Por id de condición: `{ cumple, faltan, texto }`. */
  condiciones: Record<string, EvaluacionCondicion>;
  notaFinal: EvaluacionNotaFinal | null;
  estadoFinal: EvaluacionEstadoFinal | null;
}

export interface ResultadoEvaluarCondiciones {
  estado: EstadoReglas;
  /** Errores y avisos de `validarReglas` (vacío si el dictado no tiene reglas). */
  hallazgos: Hallazgo[];
  /** Condiciones definidas por el dictado (vacío si no hay reglas válidas). */
  condiciones: CondicionDefinida[];
  /** Evaluación por `AlumnoParaEvaluar.id` (vacío si no hay reglas válidas). */
  porAlumno: Map<string, EvaluacionDeAlumno>;
}

/** Catálogo de actividades con `clave` en el formato del evaluador. */
export function catalogoDeReglas(actividades: readonly Actividad[]): ActividadCatalogo[] {
  return actividades
    .filter((a): a is Actividad & { clave: string } => a.clave !== null)
    .map((a) => ({
      clave: a.clave,
      tipo: a.tipo,
      incluida: a.incluida,
      obligatoria: a.obligatoria,
      nota_max: a.nota_max,
      aprobacion_min: a.aprobacion_min,
      aprobacion_etiquetas: a.aprobacion_etiquetas,
      titulo: a.titulo,
    }));
}

/** `true` si el documento de reglas está vacío (`null`, `{}` o sin condiciones ni versión). */
export function esReglasVacias(reglas: unknown): boolean {
  if (reglas === null || reglas === undefined) return true;
  if (typeof reglas !== 'object') return false;
  return Object.keys(reglas).length === 0;
}

function aEvaluacion(evaluacion: Evaluacion): EvaluacionDeAlumno {
  return {
    condiciones: evaluacion.condiciones,
    notaFinal: evaluacion.nota_final,
    estadoFinal: evaluacion.estado_final,
  };
}

/**
 * Evalúa las condiciones del dictado para cada alumno.
 *
 * - `reglas` vacías → `estado: 'sin_reglas'`, sin evaluaciones.
 * - reglas con errores de validación → `estado: 'invalidas'` con los hallazgos, sin evaluaciones.
 * - reglas válidas → `estado: 'ok'` y la evaluación de cada alumno (`condiciones`, nota final y estado final).
 */
export function evaluarCondiciones(
  dictado: { reglas: unknown },
  actividades: readonly Actividad[],
  alumnos: readonly AlumnoParaEvaluar[],
): ResultadoEvaluarCondiciones {
  if (esReglasVacias(dictado.reglas)) {
    return { estado: 'sin_reglas', hallazgos: [], condiciones: [], porAlumno: new Map() };
  }
  const catalogo = catalogoDeReglas(actividades);
  const hallazgos = validarReglas(dictado.reglas, catalogo);
  if (soloErrores(hallazgos).length > 0) {
    return { estado: 'invalidas', hallazgos, condiciones: [], porAlumno: new Map() };
  }
  const claveDeActividad = new Map(actividades.filter((a) => a.clave !== null).map((a) => [a.id, a.clave ?? '']));
  const entradas: Entrada[] = alumnos.map((alumno) => {
    const entrada: Record<string, ResultadoReglas | undefined> = {};
    for (const r of alumno.resultados) {
      const clave = claveDeActividad.get(r.actividad_id);
      if (clave === undefined) continue;
      entrada[clave] = { entrega: r.entrega, correccion: r.correccion, nota: r.nota, nota_texto: r.nota_texto };
    }
    return entrada;
  });
  const evaluaciones = evaluarVarios(dictado.reglas, catalogo, entradas);
  const porAlumno = new Map<string, EvaluacionDeAlumno>();
  alumnos.forEach((alumno, i) => {
    const evaluacion = evaluaciones[i];
    if (evaluacion !== undefined) porAlumno.set(alumno.id, aEvaluacion(evaluacion));
  });
  const condiciones = (dictado.reglas as Reglas).condiciones.map((c) => ({ id: c.id, nombre: c.nombre }));
  return { estado: 'ok', hallazgos, condiciones, porAlumno };
}
