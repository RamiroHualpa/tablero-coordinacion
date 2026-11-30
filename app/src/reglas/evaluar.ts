/** Evaluador de condiciones: puro, determinista y sin dependencias. */

import { textoDeCondicion } from './explicar';
import type { ResultadoNodo } from './explicar';
import { mayorOIgual, normalizarTexto, porcentaje } from './normalizar';
import { calcularEstadoFinal, calcularNotaFinal } from './nota_final';
import { prepararReglas, resultadoDe } from './preparar';
import type { InfoActividad, ReglasPreparadas } from './preparar';
import type {
  ActividadCatalogo,
  Entrada,
  Evaluacion,
  EvaluacionCondicion,
  Expr,
  Faltante,
  Motivo,
  OpcionesEvaluacion,
  Resultado,
} from './tipos';

/** Estado de una evaluación en curso para un alumno. */
interface Contexto {
  readonly preparadas: ReglasPreparadas;
  readonly entrada: Entrada;
  readonly memo: Map<string, ResultadoCondicion>;
}

interface ResultadoCondicion extends ResultadoNodo {
  texto: string;
}

const VERDADERO: ResultadoNodo = Object.freeze({ ok: true, faltan: Object.freeze([]) as unknown as Faltante[] });

// --- Criterios sobre una actividad ---------------------------------------------------------

type Veredicto = Motivo | null;

/** Por qué un resultado que no está corregido no cuenta. */
function motivoSinCorregir(resultado: Resultado): Motivo {
  if (resultado.entrega === 'sin_entrega') return 'sin_entrega';
  if (resultado.entrega === 'borrador') return 'borrador';
  if (resultado.correccion === 'pendiente') return 'pendiente_de_correccion';
  return 'sin_nota';
}

/** Criterio de aprobación de un resultado corregido: `null` si aprueba. */
function criterioDeAprobacion(info: InfoActividad, resultado: Resultado): Veredicto {
  if (info.etiquetas !== null) {
    if (resultado.nota_texto === null) return 'sin_nota';
    return info.etiquetas.has(normalizarTexto(resultado.nota_texto)) ? null : 'nota_insuficiente';
  }
  const minimo = info.actividad.aprobacion_min;
  if (minimo === null) return 'sin_criterio';
  if (resultado.nota === null) return 'sin_nota';
  return mayorOIgual(resultado.nota, minimo) ? null : 'nota_insuficiente';
}

/** `null` si la actividad está aprobada; si no, el motivo. */
function motivoAprobada(info: InfoActividad | undefined, resultado: Resultado): Veredicto {
  if (info === undefined) return 'sin_criterio';
  if (resultado.correccion !== 'corregida') return motivoSinCorregir(resultado);
  return criterioDeAprobacion(info, resultado);
}

function motivoDesaprobada(info: InfoActividad | undefined, resultado: Resultado): Veredicto {
  if (info === undefined) return 'sin_criterio';
  if (resultado.correccion !== 'corregida') return motivoSinCorregir(resultado);
  const criterio = criterioDeAprobacion(info, resultado);
  if (criterio === 'sin_criterio') return 'sin_criterio';
  return criterio === null ? 'condicion_no_cumplida' : null;
}

function motivoEntregada(info: InfoActividad | undefined, resultado: Resultado): Veredicto {
  if (info === undefined) return 'sin_criterio';
  if (resultado.entrega === 'entregada') return null;
  return resultado.entrega === 'borrador' ? 'borrador' : 'sin_entrega';
}

function motivoNotaMin(info: InfoActividad | undefined, resultado: Resultado, minimo: number): Veredicto {
  if (info === undefined) return 'sin_criterio';
  if (info.etiquetas !== null) return 'sin_criterio';
  const notaMax = info.actividad.nota_max;
  if (notaMax === null || notaMax <= 0) return 'sin_criterio';
  if (resultado.correccion === 'pendiente') return 'pendiente_de_correccion';
  if (resultado.correccion !== 'corregida' || resultado.nota === null) return 'sin_nota';
  return mayorOIgual(porcentaje(resultado.nota, notaMax), minimo) ? null : 'nota_insuficiente';
}

// --- Árbol ---------------------------------------------------------------------------------

function atomo(clave: string, motivo: Veredicto): ResultadoNodo {
  return motivo === null ? VERDADERO : { ok: false, faltan: [{ clave, motivo }] };
}

/** Une listas de faltantes sin repetir `clave` + `motivo`. */
function unir(listas: readonly (readonly Faltante[])[]): Faltante[] {
  const unidas: Faltante[] = [];
  for (const lista of listas) {
    for (const faltante of lista) {
      if (!unidas.some((u) => u.clave === faltante.clave && u.motivo === faltante.motivo)) unidas.push(faltante);
    }
  }
  return unidas;
}

function evaluarNodo(expr: Expr, ctx: Contexto): ResultadoNodo {
  const { entrada, preparadas } = ctx;

  if ('aprobada' in expr) {
    const clave = expr.aprobada;
    return atomo(clave, motivoAprobada(preparadas.actividades.get(clave), resultadoDe(entrada, clave)));
  }
  if ('entregada' in expr) {
    const clave = expr.entregada;
    return atomo(clave, motivoEntregada(preparadas.actividades.get(clave), resultadoDe(entrada, clave)));
  }
  if ('desaprobada' in expr) {
    const clave = expr.desaprobada;
    return atomo(clave, motivoDesaprobada(preparadas.actividades.get(clave), resultadoDe(entrada, clave)));
  }
  if ('nota_min' in expr) {
    const [clave, minimo] = expr.nota_min;
    return atomo(clave, motivoNotaMin(preparadas.actividades.get(clave), resultadoDe(entrada, clave), minimo));
  }
  if ('todas' in expr) {
    const falsos: Faltante[][] = [];
    for (const hijo of expr.todas) {
      const resultado = evaluarNodo(hijo, ctx);
      if (!resultado.ok) falsos.push(resultado.faltan);
    }
    return falsos.length === 0 ? VERDADERO : { ok: false, faltan: unir(falsos) };
  }
  if ('alguna' in expr) {
    if (expr.alguna.length === 0) return { ok: false, faltan: [] };
    const falsos: Faltante[][] = [];
    for (const hijo of expr.alguna) {
      const resultado = evaluarNodo(hijo, ctx);
      if (resultado.ok) return VERDADERO;
      falsos.push(resultado.faltan);
    }
    return { ok: false, faltan: unir(falsos) };
  }
  if ('al_menos' in expr) {
    const [n, lista] = expr.al_menos;
    let verdaderos = 0;
    const falsos: Faltante[][] = [];
    for (const hijo of lista) {
      const resultado = evaluarNodo(hijo, ctx);
      if (resultado.ok) verdaderos += 1;
      else falsos.push(resultado.faltan);
    }
    return verdaderos >= n ? VERDADERO : { ok: false, faltan: unir(falsos), n: verdaderos };
  }
  if ('no' in expr) {
    const interno = evaluarNodo(expr.no, ctx);
    if (!interno.ok) return VERDADERO;
    return { ok: false, faltan: [{ clave: claveDeNegacion(expr.no), motivo: 'condicion_no_cumplida' }] };
  }
  if ('cantidad_aprobadas' in expr) {
    const { tipo, min } = expr.cantidad_aprobadas;
    let aprobadas = 0;
    const faltan: Faltante[] = [];
    for (const info of preparadas.porTipo.get(tipo) ?? []) {
      const clave = info.actividad.clave;
      const motivo = motivoAprobada(info, resultadoDe(entrada, clave));
      if (motivo === null) aprobadas += 1;
      else faltan.push({ clave, motivo });
    }
    return aprobadas >= min ? VERDADERO : { ok: false, faltan, n: aprobadas };
  }
  const referida = evaluarCondicion(expr.condicion, ctx);
  return referida.ok ? VERDADERO : { ok: false, faltan: referida.faltan, texto: referida.texto };
}

/** Clave que identifica en `faltan` a una negación que no se cumplió. */
function claveDeNegacion(operando: Expr): string {
  if ('condicion' in operando) return operando.condicion;
  if ('aprobada' in operando) return operando.aprobada;
  if ('desaprobada' in operando) return operando.desaprobada;
  if ('entregada' in operando) return operando.entregada;
  if ('nota_min' in operando) return operando.nota_min[0];
  return 'no';
}

function evaluarCondicion(id: string, ctx: Contexto): ResultadoCondicion {
  const guardado = ctx.memo.get(id);
  if (guardado !== undefined) return guardado;
  const condicion = ctx.preparadas.condicionPorId.get(id);
  if (condicion === undefined) throw new RangeError(`Condición inexistente: ${id}`);
  const raiz = condicion.raiz;
  // Una raíz descartada (todas sus actividades están excluidas) no exige nada.
  const nodo: ResultadoNodo = raiz === null ? VERDADERO : evaluarNodo(raiz, ctx);
  const resultado: ResultadoCondicion = {
    ...nodo,
    texto: textoDeCondicion(raiz, condicion.vacia, nodo, ctx.preparadas),
  };
  ctx.memo.set(id, resultado);
  return resultado;
}

// --- API -----------------------------------------------------------------------------------

/** Evalúa un alumno con reglas ya preparadas (validadas y podadas). */
export function evaluarPreparadas(preparadas: ReglasPreparadas, entrada: Entrada): Evaluacion {
  const ctx: Contexto = { preparadas, entrada, memo: new Map() };
  const condiciones: Record<string, EvaluacionCondicion> = {};
  for (const condicion of preparadas.condiciones) {
    const resultado = evaluarCondicion(condicion.id, ctx);
    condiciones[condicion.id] = {
      cumple: resultado.ok,
      faltan: resultado.ok ? [] : resultado.faltan,
      texto: resultado.texto,
    };
  }
  const { nota_final: notaFinal, estado_final: estadoFinal } = preparadas.reglas;
  return {
    condiciones,
    nota_final: notaFinal === undefined ? null : calcularNotaFinal(notaFinal, entrada, preparadas),
    estado_final: estadoFinal === undefined ? null : calcularEstadoFinal(estadoFinal, condiciones),
  };
}

/**
 * Evalúa las reglas para un alumno.
 *
 * @throws ReglasInvalidas si las reglas no pasan `validarReglas` (salvo `tolerante`).
 */
export function evaluar(
  reglas: unknown,
  catalogo: readonly ActividadCatalogo[],
  entrada: Entrada,
  opciones: OpcionesEvaluacion = {},
): Evaluacion {
  return evaluarPreparadas(prepararReglas(reglas, catalogo, opciones), entrada);
}

/** Evalúa muchos alumnos validando y podando las reglas una sola vez. */
export function evaluarVarios(
  reglas: unknown,
  catalogo: readonly ActividadCatalogo[],
  alumnos: readonly Entrada[],
  opciones: OpcionesEvaluacion = {},
): Evaluacion[] {
  const preparadas = prepararReglas(reglas, catalogo, opciones);
  return alumnos.map((entrada) => evaluarPreparadas(preparadas, entrada));
}
