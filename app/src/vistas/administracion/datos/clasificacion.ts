/**
 * Escrituras de la clasificación de actividades. La base solo permite actualizar actividades con una
 * sentencia por fila (sin funciones en lote), así que:
 *  - un mismo valor para N actividades = una sola sentencia `update … in (ids)` (atómica);
 *  - valores distintos por fila = una sentencia por fila con compensación: si una falla se restauran las
 *    ya aplicadas a sus valores previos y se informa exactamente qué quedó distinto.
 */

import type { ClienteDatos } from '../../../datos/cliente';
import type { Actividad } from '../../../datos/tipos';
import { clasificacionDe } from '../validacion/clasificacion';
import type { Clasificacion } from '../validacion/clasificacion';
import { fallo, sinPermiso } from './errores';
import type { ResultadoEscritura } from './errores';
import { actualizarFila } from './escritura';

export type CambioMasivo = Partial<Pick<Actividad, 'tipo' | 'obligatoria' | 'aprobacion_min' | 'incluida'>>;

/** Mismo valor para todas las filas: una sola sentencia, se aplica completa o no se aplica. */
export async function aplicarCambioMasivo(
  cliente: ClienteDatos,
  ids: readonly string[],
  cambio: CambioMasivo,
): Promise<ResultadoEscritura<number>> {
  if (ids.length === 0) return { ok: true, datos: 0 };
  const respuesta = await cliente
    .from('actividad')
    .update({ ...cambio, clasificada: true })
    .in('id', ids)
    .select('id');
  if (respuesta.error !== null) return fallo(respuesta.error, 'clasificacion');
  const aplicadas = respuesta.data?.length ?? 0;
  if (aplicadas !== ids.length) return sinPermiso();
  return { ok: true, datos: aplicadas };
}

/** Clasificación de una sola actividad (marca `clasificada = true`). */
export function guardarClasificacion(cliente: ClienteDatos, id: string, valores: Clasificacion): Promise<ResultadoEscritura<Actividad>> {
  return actualizarFila(cliente, 'actividad', 'id', id, { ...valores, clasificada: true }, 'clasificacion');
}

export interface CambioPorFila {
  id: string;
  titulo: string;
  previo: Clasificacion & { clasificada: boolean };
  nuevo: Clasificacion;
}

export function cambioPorFila(actividad: Actividad, nuevo: Clasificacion): CambioPorFila {
  return {
    id: actividad.id,
    titulo: actividad.titulo,
    previo: { ...clasificacionDe(actividad), clasificada: actividad.clasificada },
    nuevo,
  };
}

export type ResultadoPorFila =
  | { estado: 'aplicado'; aplicadas: number }
  | { estado: 'revertido'; fallo: { id: string; titulo: string; mensaje: string }; restauradas: number }
  | {
      estado: 'incompleto';
      fallo: { id: string; titulo: string; mensaje: string };
      /** Filas que no se pudieron devolver a su valor previo y quedaron con el valor nuevo. */
      sinRestaurar: { id: string; titulo: string; mensaje: string }[];
      restauradas: number;
    };

/**
 * Aplica los cambios fila por fila. Ante la primera falla restaura (en orden inverso) las ya aplicadas
 * con sus valores previos; las que no se pueden restaurar se informan para reintentar.
 */
export async function aplicarPorFila(cliente: ClienteDatos, cambios: readonly CambioPorFila[]): Promise<ResultadoPorFila> {
  const aplicadas: CambioPorFila[] = [];
  for (const cambio of cambios) {
    const resultado = await actualizarFila(cliente, 'actividad', 'id', cambio.id, { ...cambio.nuevo, clasificada: true }, 'clasificacion');
    if (resultado.ok) {
      aplicadas.push(cambio);
      continue;
    }
    const problema = { id: cambio.id, titulo: cambio.titulo, mensaje: resultado.mensaje };
    const sinRestaurar: { id: string; titulo: string; mensaje: string }[] = [];
    let restauradas = 0;
    for (const previa of [...aplicadas].reverse()) {
      const vuelta = await actualizarFila(cliente, 'actividad', 'id', previa.id, { ...previa.previo }, 'clasificacion');
      if (vuelta.ok) restauradas += 1;
      else sinRestaurar.push({ id: previa.id, titulo: previa.titulo, mensaje: vuelta.mensaje });
    }
    if (sinRestaurar.length === 0) return { estado: 'revertido', fallo: problema, restauradas };
    return { estado: 'incompleto', fallo: problema, sinRestaurar, restauradas };
  }
  return { estado: 'aplicado', aplicadas: aplicadas.length };
}

/**
 * Claves finales que quedarían duplicadas si se aplicaran las propuestas (id → clave). Devuelve, por id
 * de actividad, el mensaje del conflicto; las propuestas sin conflicto no figuran.
 */
export function conflictosDeClaves(
  actividades: readonly Actividad[],
  propuestas: ReadonlyMap<string, string | null>,
): Map<string, string> {
  const finales = new Map<string, string | null>(actividades.map((a) => [a.id, propuestas.has(a.id) ? (propuestas.get(a.id) ?? null) : a.clave]));
  const porClave = new Map<string, string[]>();
  for (const [id, clave] of finales) {
    if (clave === null || clave === '') continue;
    porClave.set(clave, [...(porClave.get(clave) ?? []), id]);
  }
  const conflictos = new Map<string, string>();
  for (const id of propuestas.keys()) {
    const clave = finales.get(id) ?? null;
    if (clave === null || clave === '') continue;
    const iguales = porClave.get(clave) ?? [];
    if (iguales.length > 1) {
      const otra = actividades.find((a) => a.id !== id && iguales.includes(a.id));
      conflictos.set(id, `La clave ${clave} también la tendría «${otra?.titulo ?? 'otra actividad'}»`);
    }
  }
  return conflictos;
}
