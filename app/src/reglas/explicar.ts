/** Redacción de las explicaciones: por qué una condición es falsa. */

import type { ReglasPreparadas } from './preparar';
import type { Expr, Faltante, Motivo } from './tipos';

const TEXTO_DE_MOTIVO: Readonly<Record<Motivo, string>> = {
  sin_entrega: 'sin entrega',
  borrador: 'borrador',
  pendiente_de_correccion: 'pendiente de corrección',
  sin_nota: 'sin nota',
  nota_insuficiente: 'nota insuficiente',
  sin_criterio: 'sin criterio de aprobación',
  condicion_no_cumplida: 'condición no cumplida',
};

/** «tp_u4 (sin entrega), tp_u5 (pendiente de corrección)» */
export function listarFaltantes(faltan: readonly Faltante[]): string {
  return faltan.map((f) => `${f.clave} (${TEXTO_DE_MOTIVO[f.motivo]})`).join(', ');
}

/** Resultado intermedio que el evaluador le pasa a la redacción. */
export interface ResultadoNodo {
  ok: boolean;
  faltan: Faltante[];
  /** Verdaderos de `al_menos` o aprobadas de `cantidad_aprobadas`. */
  n?: number;
  /** Texto heredado de otra condición (nodo `condicion`). */
  texto?: string;
}

/** Descripción corta de una expresión, para «Se cumple «…» y no debía cumplirse». */
export function describir(expr: Expr, preparadas: ReglasPreparadas): string {
  if ('condicion' in expr) return preparadas.condicionPorId.get(expr.condicion)?.nombre ?? expr.condicion;
  if ('aprobada' in expr) return `${expr.aprobada} aprobada`;
  if ('desaprobada' in expr) return `${expr.desaprobada} desaprobada`;
  if ('entregada' in expr) return `${expr.entregada} entregada`;
  if ('nota_min' in expr) return `${expr.nota_min[0]} con al menos ${String(expr.nota_min[1])} %`;
  if ('cantidad_aprobadas' in expr) {
    return `${String(expr.cantidad_aprobadas.min)} ${expr.cantidad_aprobadas.tipo} aprobados`;
  }
  return 'condición compuesta';
}

/** Frase en español para la raíz de una condición. */
export function textoDeCondicion(
  raiz: Expr | null,
  vacia: boolean,
  resultado: ResultadoNodo,
  preparadas: ReglasPreparadas,
): string {
  if (raiz === null) return 'Sin requisitos vigentes';
  if (resultado.ok) return vacia ? 'Sin requisitos vigentes' : 'Cumple';
  if ('todas' in raiz) {
    // Sin faltantes: una lista anidada que quedó vacía tras excluir actividades.
    return resultado.faltan.length === 0
      ? 'No hay alternativas vigentes'
      : `Le falta: ${listarFaltantes(resultado.faltan)}`;
  }
  if ('alguna' in raiz) {
    return raiz.alguna.length === 0
      ? 'No hay alternativas vigentes'
      : `Le falta al menos una de: ${listarFaltantes(resultado.faltan)}`;
  }
  if ('al_menos' in raiz) {
    if (raiz.al_menos[1].length === 0) return 'No hay alternativas vigentes';
    if (resultado.faltan.length === 0) return 'Quedan menos alternativas vigentes que las exigidas';
    const faltan = raiz.al_menos[0] - (resultado.n ?? 0);
    return `Le faltan ${String(faltan)} de: ${listarFaltantes(resultado.faltan)}`;
  }
  if ('no' in raiz) return `Se cumple «${describir(raiz.no, preparadas)}» y no debía cumplirse`;
  if ('cantidad_aprobadas' in raiz) {
    const { tipo, min } = raiz.cantidad_aprobadas;
    const tiene = resultado.n ?? 0;
    return `Tiene ${String(tiene)} de ${String(min)} ${tipo} aprobados; le faltan ${String(min - tiene)}`;
  }
  if ('condicion' in raiz) return resultado.texto ?? 'Condición no cumplida';
  return `Le falta: ${listarFaltantes(resultado.faltan)}`;
}
