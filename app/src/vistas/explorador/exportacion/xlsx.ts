/**
 * XLSX con las hojas «Tabla», «Filtros» y «Notas». La biblioteca (`write-excel-file`, MIT, sin dependencias
 * propias salvo `fflate`) queda detrás de `escribirXlsx(libro)`: cambiarla no toca el resto. Se carga con
 * `import()` dinámico para no engordar el paquete inicial. Todo ocurre en el navegador, sin red.
 */

import type { OpcionesDePresentacion } from '../pivot/config';
import { formatoExcel, numeroRedondeado } from '../pivot/formato';
import type { Grilla } from './tabla';

export type CeldaLibro =
  | { t: 'texto'; v: string; negrita?: boolean }
  | { t: 'numero'; v: number; formato?: string }
  | { t: 'vacia' };

export interface HojaLibro {
  nombre: string;
  filas: CeldaLibro[][];
  /** Filas de encabezado (en negrita y con fondo). */
  encabezados?: number;
  /** Ancho de cada columna, en caracteres; si falta, se calcula del contenido. */
  anchos?: number[];
}

export interface LibroXlsx {
  hojas: HojaLibro[];
}

const FONDO_ENCABEZADO = '#E7ECF3';

function anchoDe(fila: readonly CeldaLibro[][], columna: number): number {
  let ancho = 8;
  for (const f of fila) {
    const c = f[columna];
    if (c === undefined || c.t === 'vacia') continue;
    const largo = c.t === 'texto' ? c.v.length : String(c.v).length + 2;
    ancho = Math.max(ancho, Math.min(largo + 2, 48));
  }
  return ancho;
}

/** Escribe el libro y devuelve el archivo. No hace ninguna petición de red. */
export async function escribirXlsx(libro: LibroXlsx): Promise<Blob> {
  const { default: escribir } = await import('write-excel-file/universal');
  const hojas = libro.hojas.map((hoja) => {
    const encabezados = hoja.encabezados ?? 0;
    const columnas = Math.max(...hoja.filas.map((f) => f.length), 0);
    const data = hoja.filas.map((fila, i) =>
      fila.map((c) => {
        const esEncabezado = i < encabezados;
        if (c.t === 'vacia') return esEncabezado ? { value: '', backgroundColor: FONDO_ENCABEZADO } : null;
        if (c.t === 'numero') return { value: c.v, type: Number, ...(c.formato === undefined ? {} : { format: c.formato }) };
        return {
          value: c.v,
          type: String,
          ...(esEncabezado || c.negrita === true ? { fontWeight: 'bold' as const } : {}),
          ...(esEncabezado ? { backgroundColor: FONDO_ENCABEZADO } : {}),
        };
      }),
    );
    const anchos = hoja.anchos ?? Array.from({ length: columnas }, (_v, i) => anchoDe(hoja.filas, i));
    return {
      data,
      sheet: hoja.nombre,
      columns: anchos.map((width) => ({ width })),
      ...(encabezados > 0 ? { stickyRowsCount: encabezados } : {}),
    };
  });
  return escribir(hojas).toBlob();
}

/** Hoja «Tabla» desde la grilla: números numéricos con su formato y encabezados en negrita. */
export function hojaDeTabla(grilla: Grilla, opciones: OpcionesDePresentacion): HojaLibro {
  const convertir = (fila: Grilla['filas'][number]): CeldaLibro[] =>
    fila.map((c): CeldaLibro => {
      if (c.t === 'vacia') return { t: 'vacia' };
      if (c.t === 'numero') return { t: 'numero', v: numeroRedondeado(c.v, c.formato, opciones), formato: formatoExcel(c.formato, opciones) };
      return { t: 'texto', v: c.v };
    });
  const encabezados = grilla.encabezados.filter((f) => f.length > 0).map(convertir);
  return { nombre: 'Tabla', filas: [...encabezados, ...grilla.filas.map(convertir)], encabezados: encabezados.length };
}

/** Hoja de dos columnas (concepto y valor) para «Filtros» y «Notas». */
export function hojaDeLista(nombre: string, filas: readonly (readonly [string, string])[]): HojaLibro {
  return {
    nombre,
    filas: filas.map(([a, b]) => [{ t: 'texto', v: a, negrita: b === '' }, b === '' ? { t: 'vacia' } : { t: 'texto', v: b }]),
    anchos: [34, 90],
  };
}
