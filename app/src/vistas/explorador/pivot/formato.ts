/** Formato de los valores de la tabla (pantalla y exportación). */

import type { OpcionesDePresentacion } from './config';
import type { FormatoMedida } from './calcular';

const formatos = new Map<string, Intl.NumberFormat>();

function formatoNumerico(decimales: number): Intl.NumberFormat {
  const clave = String(decimales);
  let f = formatos.get(clave);
  if (f === undefined) {
    f = new Intl.NumberFormat('es-AR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
    formatos.set(clave, f);
  }
  return f;
}

/** Decimales con los que se muestra una medida. */
export function decimalesDe(formato: FormatoMedida, opciones: OpcionesDePresentacion): number {
  if (formato === 'entero') return 0;
  if (formato === 'porcentaje' && opciones.porcentaje === '0-1') return Math.max(opciones.decimales, 2);
  return opciones.decimales;
}

/** Valor ya convertido a la escala que se muestra (los porcentajes viajan como 0–100). */
export function valorMostrado(valor: number, formato: FormatoMedida, opciones: OpcionesDePresentacion): number {
  return formato === 'porcentaje' && opciones.porcentaje === '0-1' ? valor / 100 : valor;
}

/** Texto de una celda para la pantalla: `1.234,5`, `45,2 %`, `0,45` o `—` si no hay dato. */
export function formatearValor(valor: number | null, formato: FormatoMedida, opciones: OpcionesDePresentacion): string {
  if (valor === null) return '—';
  const texto = formatoNumerico(decimalesDe(formato, opciones)).format(valorMostrado(valor, formato, opciones));
  return formato === 'porcentaje' && opciones.porcentaje === '0-100' ? `${texto} %` : texto;
}

export type FormatoCsv = 'regional' | 'estandar';

/** Número para un CSV: sin separador de miles; coma decimal en el formato regional, punto en el estándar. */
export function numeroParaCsv(valor: number, formato: FormatoMedida, opciones: OpcionesDePresentacion, csv: FormatoCsv): string {
  const texto = valorMostrado(valor, formato, opciones).toFixed(decimalesDe(formato, opciones));
  return csv === 'regional' ? texto.replace('.', ',') : texto;
}

/** Número redondeado como se ve en pantalla (para el XLSX). */
export function numeroRedondeado(valor: number, formato: FormatoMedida, opciones: OpcionesDePresentacion): number {
  return Number(valorMostrado(valor, formato, opciones).toFixed(decimalesDe(formato, opciones)));
}

/** Formato de número de Excel de una medida. */
export function formatoExcel(formato: FormatoMedida, opciones: OpcionesDePresentacion): string {
  const decimales = decimalesDe(formato, opciones);
  const ceros = decimales === 0 ? '0' : `0.${'0'.repeat(decimales)}`;
  if (formato === 'porcentaje') return opciones.porcentaje === '0-100' ? `${ceros}" %"` : ceros;
  return ceros;
}
