/** Nota final ponderada, redondeo y estado final. */

import { limpiar, porcentaje, redondear } from './normalizar';
import { resultadoDe } from './preparar';
import type { ReglasPreparadas } from './preparar';
import type {
  Componente,
  Entrada,
  EvaluacionCondicion,
  EvaluacionEstadoFinal,
  EvaluacionNotaFinal,
  Faltante,
  NotaFinalReglas,
} from './tipos';

type Porcentaje = { pct: number } | { falta: Faltante };

/** Porcentaje de una actividad sobre su `nota_max`, o el motivo por el que no se puede calcular. */
function porcentajeDe(clave: string, entrada: Entrada, preparadas: ReglasPreparadas): Porcentaje {
  const info = preparadas.actividades.get(clave);
  if (info === undefined || !info.actividad.incluida || info.etiquetas !== null) {
    return { falta: { clave, motivo: 'sin_criterio' } };
  }
  const notaMax = info.actividad.nota_max;
  if (notaMax === null || notaMax <= 0) return { falta: { clave, motivo: 'sin_criterio' } };
  const resultado = resultadoDe(entrada, clave);
  if (resultado.correccion === 'corregida' && resultado.nota !== null) {
    return { pct: porcentaje(resultado.nota, notaMax) };
  }
  return { falta: { clave, motivo: resultado.correccion === 'pendiente' ? 'pendiente_de_correccion' : 'sin_nota' } };
}

function valorDelComponente(
  componente: Componente,
  entrada: Entrada,
  preparadas: ReglasPreparadas,
  faltan: Faltante[],
): number | null {
  const claves = typeof componente === 'string' ? [componente] : componente.promedio;
  let suma = 0;
  let completo = true;
  for (const clave of claves) {
    const valor = porcentajeDe(clave, entrada, preparadas);
    if ('pct' in valor) {
      suma += valor.pct;
    } else {
      completo = false;
      if (!faltan.some((f) => f.clave === valor.falta.clave)) faltan.push(valor.falta);
    }
  }
  return completo ? suma / claves.length : null;
}

/** Calcula la nota final de un alumno. */
export function calcularNotaFinal(
  definicion: NotaFinalReglas,
  entrada: Entrada,
  preparadas: ReglasPreparadas,
): EvaluacionNotaFinal {
  const faltan: Faltante[] = [];
  const modo = definicion.faltantes ?? 'invalida';
  let suma = 0;
  for (const [componente, peso] of definicion.ponderada) {
    const valor = valorDelComponente(componente, entrada, preparadas, faltan);
    if (valor !== null) suma += peso * valor;
  }
  if (faltan.length > 0 && modo === 'invalida') return { valor: null, faltan };
  const sobre = definicion.sobre ?? 100;
  const bruto = limpiar((suma / 100) * sobre);
  return { valor: redondear(bruto, definicion.redondeo ?? 'ninguno'), faltan };
}

/** Primer par `[condición, etiqueta]` cuya condición se cumple; `*` siempre se cumple. */
export function calcularEstadoFinal(
  pares: readonly (readonly [string, string])[],
  condiciones: Readonly<Record<string, EvaluacionCondicion>>,
): EvaluacionEstadoFinal {
  for (const [id, etiqueta] of pares) {
    if (id === '*' || condiciones[id]?.cumple === true) return { etiqueta, condicion: id };
  }
  return { etiqueta: null, condicion: null };
}
