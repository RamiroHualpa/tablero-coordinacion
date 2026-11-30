/**
 * Lógica pura de la clasificación de actividades: unicidad de claves, uso de una clave por las reglas
 * y emparejamiento para copiar la clasificación de otro dictado.
 */

import type { Actividad } from '../../../datos/tipos';
import { normalizarTitulo, PATRON_CLAVE, sugerirClave } from './sugeridor';

/** Campos de clasificación (los únicos que la coordinación puede escribir en `actividad`). */
export interface Clasificacion {
  clave: string | null;
  tipo: Actividad['tipo'];
  obligatoria: boolean;
  aprobacion_min: number | null;
  aprobacion_etiquetas: string[] | null;
  incluida: boolean;
}

export function clasificacionDe(a: Actividad): Clasificacion {
  return {
    clave: a.clave,
    tipo: a.tipo,
    obligatoria: a.obligatoria,
    aprobacion_min: a.aprobacion_min,
    aprobacion_etiquetas: a.aprobacion_etiquetas === null ? null : [...a.aprobacion_etiquetas],
    incluida: a.incluida,
  };
}

/** Mensaje de error de una clave, o `null` si es válida y no la usa otra actividad del dictado. */
export function validarClave(clave: string | null, actividades: readonly Actividad[], idActual: string): string | null {
  if (clave === null || clave === '') return null;
  if (!PATRON_CLAVE.test(clave)) {
    return 'La clave debe empezar con una letra minúscula y usar solo minúsculas, números y guion bajo';
  }
  const otra = actividades.find((a) => a.id !== idActual && a.clave === clave);
  if (otra !== undefined) return `Esa clave ya la usa la actividad «${otra.titulo}» (cmid ${String(otra.cmid)})`;
  return null;
}

/** Etiquetas de escala de una actividad (`escala.valores`), o `null` si no tiene escala. */
export function etiquetasDeEscala(escala: unknown): string[] | null {
  if (escala === null || typeof escala !== 'object') return null;
  const valores = (escala as { valores?: unknown }).valores;
  if (!Array.isArray(valores)) return null;
  const textos = (valores as unknown[]).filter((v): v is string => typeof v === 'string');
  return textos.length === 0 ? null : textos;
}

export interface UsoDeClave {
  /** Id de la condición, o `nota_final`. */
  donde: string;
  /** Texto para el usuario: «La condición habilitado_p2 usa tp_u1». */
  texto: string;
}

function usaEnExpresion(nodo: unknown, clave: string): boolean {
  if (Array.isArray(nodo)) return (nodo as unknown[]).some((n) => usaEnExpresion(n, clave));
  if (nodo === null || typeof nodo !== 'object') return false;
  for (const [operador, valor] of Object.entries(nodo)) {
    if ((operador === 'aprobada' || operador === 'desaprobada' || operador === 'entregada') && valor === clave) return true;
    if (operador === 'nota_min' && Array.isArray(valor) && (valor as unknown[])[0] === clave) return true;
    if (usaEnExpresion(valor, clave)) return true;
  }
  return false;
}

function usaEnNotaFinal(reglas: object, clave: string): boolean {
  const ponderada = (reglas as { nota_final?: { ponderada?: unknown } }).nota_final?.ponderada;
  if (!Array.isArray(ponderada)) return false;
  return (ponderada as unknown[]).some((par) => {
    const componente: unknown = Array.isArray(par) ? (par as unknown[])[0] : undefined;
    if (componente === clave) return true;
    const promedio = (componente as { promedio?: unknown } | undefined)?.promedio;
    return Array.isArray(promedio) && (promedio as unknown[]).includes(clave);
  });
}

/** Condiciones (y nota final) de las reglas que usan la clave. Tolera reglas vacías o mal formadas. */
export function usosDeClave(reglas: unknown, clave: string): UsoDeClave[] {
  if (reglas === null || typeof reglas !== 'object') return [];
  const usos: UsoDeClave[] = [];
  const condiciones = (reglas as { condiciones?: unknown }).condiciones;
  if (Array.isArray(condiciones)) {
    for (const condicion of condiciones as unknown[]) {
      if (condicion === null || typeof condicion !== 'object') continue;
      const { id, si } = condicion as { id?: unknown; si?: unknown };
      if (typeof id === 'string' && usaEnExpresion(si, clave)) {
        usos.push({ donde: id, texto: `La condición ${id} usa ${clave}` });
      }
    }
  }
  if (usaEnNotaFinal(reglas, clave)) usos.push({ donde: 'nota_final', texto: `La nota final usa ${clave}` });
  return usos;
}

// --- Copiar la clasificación de otro dictado -------------------------------------------------

export interface ParejaCopia {
  destino: Actividad;
  origen: Actividad;
  /** Cómo se emparejó: misma clave o mismo título normalizado. */
  por: 'clave' | 'titulo';
}

export interface DudaCopia {
  destino: Actividad;
  candidatas: Actividad[];
  motivo: 'varias_con_el_mismo_titulo' | 'clave_sugerida';
}

export interface PlanDeCopia {
  parejas: ParejaCopia[];
  dudas: DudaCopia[];
  sinPareja: Actividad[];
}

/**
 * Empareja las actividades del dictado destino con las del origen: primero por `clave` y, si no la
 * tienen, por título normalizado. Una pareja es exacta si hay una sola candidata libre; si hay varias
 * con el mismo título o solo coincide la clave que sugiere el título, queda como duda.
 */
export function planearCopia(origen: readonly Actividad[], destino: readonly Actividad[]): PlanDeCopia {
  const usadas = new Set<string>();
  const parejas: ParejaCopia[] = [];
  const dudas: DudaCopia[] = [];
  const sinPareja: Actividad[] = [];

  const origenesPorClave = new Map<string, Actividad>();
  for (const o of origen) if (o.clave !== null) origenesPorClave.set(o.clave, o);

  const pendientes: Actividad[] = [];
  for (const d of destino) {
    const porClave = d.clave === null ? undefined : origenesPorClave.get(d.clave);
    if (porClave !== undefined && !usadas.has(porClave.id)) {
      usadas.add(porClave.id);
      parejas.push({ destino: d, origen: porClave, por: 'clave' });
    } else pendientes.push(d);
  }

  for (const d of pendientes) {
    const titulo = normalizarTitulo(d.titulo);
    const mismas = origen.filter((o) => !usadas.has(o.id) && normalizarTitulo(o.titulo) === titulo);
    const unica = mismas[0];
    if (mismas.length === 1 && unica !== undefined) {
      usadas.add(unica.id);
      parejas.push({ destino: d, origen: unica, por: 'titulo' });
      continue;
    }
    if (mismas.length > 1) {
      dudas.push({ destino: d, candidatas: mismas, motivo: 'varias_con_el_mismo_titulo' });
      continue;
    }
    const sugerida = sugerirClave(d.titulo);
    const porSugerencia = sugerida === null ? undefined : origenesPorClave.get(sugerida);
    if (porSugerencia !== undefined && !usadas.has(porSugerencia.id)) {
      dudas.push({ destino: d, candidatas: [porSugerencia], motivo: 'clave_sugerida' });
    } else sinPareja.push(d);
  }
  return { parejas, dudas, sinPareja };
}
