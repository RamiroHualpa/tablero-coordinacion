/**
 * Lógica pura de la ficha de un alumno en un dictado: estado leído (no recalculado), accesos, avance
 * por actividad y condiciones calculadas con el evaluador del change 6.
 */

import { clasificacionVisible, ultimoEstadoPorInscripcion } from '../../../datos/clasificacion';
import type { EtiquetaClasificacion } from '../../../datos/clasificacion';
import type { EstadoReglas } from '../../../datos/evaluarCondiciones';
import type { Dictado, FilasDetalle } from '../../../datos/tipos';
import {
  actividadesDeLaMatriz,
  agruparResultados,
  describirResultado,
  evaluarInscripciones,
  textoDeAcceso,
  textoDeMotivo,
} from '../../comision/datos/armarComision';
import type { CeldaEntrega } from '../../comision/datos/armarComision';

export interface AvanceActividad {
  actividadId: string;
  titulo: string;
  celda: CeldaEntrega;
}

export interface CondicionDeFicha {
  id: string;
  nombre: string;
  cumple: boolean;
  /** Explicación del evaluador (por ejemplo qué falta). */
  texto: string;
}

export interface FichaDeDictado {
  etiqueta: EtiquetaClasificacion;
  textoEstado: string;
  motivos: string[];
  accesoMateria: string;
  accesoCampus: string;
  entregadas: number | null;
  vencidasSinEntregar: number | null;
  diasSinAbrir: number | null;
  /** Último corte del que sale el estado, o `null` si no hay. */
  fechaCorte: string | null;
  avance: AvanceActividad[];
  estadoReglas: EstadoReglas;
  condiciones: CondicionDeFicha[];
  notaFinal: number | null;
  estadoFinal: string | null;
}

/** Ficha de una inscripción dentro del detalle ya cargado de su dictado. */
export function armarFicha(
  dictado: Pick<Dictado, 'reglas'>,
  filas: FilasDetalle,
  inscripcionId: string,
): FichaDeDictado {
  const estado = ultimoEstadoPorInscripcion(filas.estados).get(inscripcionId);
  const visible = clasificacionVisible(estado);
  const evaluacion = evaluarInscripciones(dictado, filas, [inscripcionId]);
  const evaluada = evaluacion.porAlumno.get(inscripcionId);
  const resultados = agruparResultados(filas.resultados).get(inscripcionId);
  return {
    etiqueta: visible.etiqueta,
    textoEstado: visible.texto,
    motivos: (estado?.motivos ?? []).map(textoDeMotivo),
    accesoMateria: textoDeAcceso(estado?.acceso_materia, estado?.ultimo_acceso_materia),
    accesoCampus: textoDeAcceso(estado?.acceso_campus, estado?.ultimo_acceso_campus),
    entregadas: estado?.entregadas ?? null,
    vencidasSinEntregar: estado?.vencidas_sin_entregar ?? null,
    diasSinAbrir: estado?.dias_sin_abrir ?? null,
    fechaCorte: estado?.fecha_corte ?? null,
    avance: actividadesDeLaMatriz(filas.actividades).map((a) => ({
      actividadId: a.id,
      titulo: a.titulo,
      celda: describirResultado(resultados?.get(a.id)),
    })),
    estadoReglas: evaluacion.estado,
    condiciones: evaluacion.condiciones.map((c) => ({
      id: c.id,
      nombre: c.nombre,
      cumple: evaluada?.condiciones[c.id]?.cumple ?? false,
      texto: evaluada?.condiciones[c.id]?.texto ?? '',
    })),
    notaFinal: evaluada?.notaFinal?.valor ?? null,
    estadoFinal: evaluada?.estadoFinal?.etiqueta ?? null,
  };
}

/** Marca como homónimos a los alumnos que repiten apellido y nombres (sin distinguir mayúsculas ni acentos). */
export function idsHomonimos(alumnos: readonly { id: string; apellido: string; nombres: string }[]): Set<string> {
  const clave = (a: { apellido: string; nombres: string }): string =>
    `${a.apellido}|${a.nombres}`.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const cuenta = new Map<string, number>();
  for (const a of alumnos) cuenta.set(clave(a), (cuenta.get(clave(a)) ?? 0) + 1);
  return new Set(alumnos.filter((a) => (cuenta.get(clave(a)) ?? 0) > 1).map((a) => a.id));
}
