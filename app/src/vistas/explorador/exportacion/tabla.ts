/**
 * La tabla «tal como se ve» pasada a una grilla de celdas de texto o número, lista para CSV y XLSX. Los
 * encabezados de columna se repiten en cada columna (sin celdas combinadas) para que cualquier programa de
 * planillas pueda ordenarla y filtrarla.
 */

import { campoDe } from '../fuentes/campos';
import { CELDAS_MAXIMAS_EXPORTACION } from '../pivot/config';
import type { ConfigPivot } from '../pivot/config';
import type { FormatoMedida, ResultadoPivot } from '../pivot/calcular';

export type CeldaGrilla =
  | { t: 'texto'; v: string }
  | { t: 'numero'; v: number; formato: FormatoMedida }
  | { t: 'vacia' };

export interface Grilla {
  encabezados: CeldaGrilla[][];
  filas: CeldaGrilla[][];
  /** Cantidad de columnas de la grilla (todas las filas tienen esa cantidad). */
  columnas: number;
  /** Celdas de la tabla (sin contar los encabezados). */
  celdas: number;
}

const texto = (v: string): CeldaGrilla => ({ t: 'texto', v });
const VACIA: CeldaGrilla = { t: 'vacia' };

export function construirGrilla(resultado: ResultadoPivot, config: ConfigPivot): Grilla {
  const R = resultado.filasDim.length;
  const C = resultado.columnasDim.length;
  const izquierda = Math.max(R, 1);
  const conFilaDeMedidas = C === 0 || resultado.medidas.length > 1;
  const nEncabezados = C + (conFilaDeMedidas ? 1 : 0);
  const nombreDe = (id: string): string => campoDe(config.fuente, id)?.etiqueta ?? id;

  const encabezados: CeldaGrilla[][] = [];
  for (let n = 0; n < nEncabezados; n++) {
    const esUltima = n === nEncabezados - 1;
    const fila: CeldaGrilla[] = [];
    for (let i = 0; i < izquierda; i++) fila.push(esUltima && i < R ? texto(nombreDe(resultado.filasDim[i] ?? '')) : VACIA);
    for (const columna of resultado.columnas) {
      const medida = resultado.medidas[columna.medida];
      if (n < C) fila.push(texto(columna.total ? (n === 0 ? 'Total' : '') : (columna.ruta[n] ?? '')));
      else fila.push(texto(columna.total ? `Total · ${medida?.etiqueta ?? ''}` : medida?.etiqueta ?? ''));
    }
    encabezados.push(fila);
  }
  if (nEncabezados === 0) encabezados.push([]);

  const filas: CeldaGrilla[][] = resultado.filas.map((f) => {
    const fila: CeldaGrilla[] = [];
    const k = f.ruta.length;
    for (let i = 0; i < izquierda; i++) {
      if (f.tipo === 'total') fila.push(texto(i === 0 ? f.etiqueta : ''));
      else if (f.tipo === 'subtotal') fila.push(i < k - 1 ? texto(f.ruta[i] ?? '') : i === k - 1 ? texto(f.etiqueta) : VACIA);
      else if (f.tipo === 'colapsada') fila.push(i < k ? texto(f.ruta[i] ?? '') : VACIA);
      else fila.push(i < k ? texto(f.ruta[i] ?? '') : VACIA);
    }
    f.celdas.forEach((valor, i) => {
      const columna = resultado.columnas[i];
      const formato = resultado.medidas[columna?.medida ?? 0]?.formato ?? 'decimal';
      fila.push(valor === null ? VACIA : { t: 'numero', v: valor, formato });
    });
    return fila;
  });

  const ancho = izquierda + resultado.columnas.length;
  return { encabezados, filas, columnas: ancho, celdas: resultado.filas.length * resultado.columnas.length };
}

/** Motivo por el que una tabla no se puede exportar (demasiadas celdas), o `null` si se puede. */
export function motivoDeRechazo(celdas: number): string | null {
  if (celdas <= CELDAS_MAXIMAS_EXPORTACION) return null;
  return `La tabla tiene ${celdas.toLocaleString('es-AR')} celdas y se pueden exportar hasta ${CELDAS_MAXIMAS_EXPORTACION.toLocaleString('es-AR')}. Agregá filtros o quitá una dimensión para reducirla.`;
}
