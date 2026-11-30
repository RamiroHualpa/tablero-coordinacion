/**
 * CSV de la tabla: UTF-8 con marca de orden de bytes (para que Excel respete los acentos), formato regional
 * (`;` y coma decimal, por omisión) o estándar (`,` y punto decimal), y neutralización de fórmulas.
 */

import { diaDeInstante } from '../fuentes/derivadas';
import type { OpcionesDePresentacion } from '../pivot/config';
import { numeroParaCsv } from '../pivot/formato';
import type { FormatoCsv } from '../pivot/formato';
import type { Grilla } from './tabla';

export const BOM = String.fromCodePoint(0xfeff);

/**
 * Antepone una comilla simple a un texto que una planilla podría interpretar como fórmula (empieza con `=`,
 * `+`, `-`, `@`, tabulación o retorno de carro). Se aplica a etiquetas de texto, no a números.
 */
export function neutralizarFormula(texto: string): string {
  return /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
}

function celdaCsv(texto: string, separador: string): string {
  return texto.includes(separador) || /["\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

export function aCsv(grilla: Grilla, formato: FormatoCsv, opciones: OpcionesDePresentacion): string {
  const separador = formato === 'regional' ? ';' : ',';
  const linea = (celdas: Grilla['filas'][number]): string =>
    celdas
      .map((c) => {
        if (c.t === 'vacia') return '';
        if (c.t === 'numero') return celdaCsv(numeroParaCsv(c.v, c.formato, opciones, formato), separador);
        return celdaCsv(neutralizarFormula(c.v), separador);
      })
      .join(separador);
  return BOM + [...grilla.encabezados, ...grilla.filas].filter((f) => f.length > 0).map(linea).join('\r\n') + '\r\n';
}

/** Parte del nombre de archivo sin caracteres no válidos ni acentos, con guiones. */
export function sanearNombre(nombre: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 60);
  return limpio === '' ? 'sin-nombre' : limpio;
}

/** `explorador_<nombre-de-la-vista>_<AAAA-MM-DD>.<extension>` */
export function nombreDeArchivo(nombreVista: string, extension: 'csv' | 'xlsx' | 'png', fecha: Date): string {
  return `explorador_${sanearNombre(nombreVista)}_${diaDeInstante(fecha.toISOString()) ?? fecha.toISOString().slice(0, 10)}.${extension}`;
}
