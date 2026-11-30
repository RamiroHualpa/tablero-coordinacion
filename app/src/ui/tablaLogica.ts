import type { ReactNode } from 'react';

export type ValorCelda = string | number | null | Date;

export interface ColumnaTabla<T> {
  id: string;
  titulo: string;
  valor: (fila: T) => ValorCelda;
  formato?: (valor: ValorCelda, fila: T) => string;
  render?: (fila: T) => ReactNode;
  /** Ancho CSS (por ejemplo `160` o `'12rem'`). */
  ancho?: number | string;
  alineacion?: 'left' | 'right' | 'center';
  /** Por omisión `true`. */
  filtrable?: boolean;
  /** Por omisión `true`. */
  ordenable?: boolean;
  tipo?: 'texto' | 'numero' | 'fecha';
}

export interface VistaTabla {
  columnas: { id: string; titulo: string }[];
  filas: Record<string, string | number | null>[];
}

/** Control expuesto por `ref` en `TablaDatos`. */
export interface ControlTabla<T> {
  /** Vista actual (filtrada y ordenada), con TODAS las filas, lista para exportar. */
  obtenerVista: () => VistaTabla;
  /** Filas actuales (filtradas y ordenadas). */
  obtenerFilas: () => readonly T[];
}

/** Ids de columna prohibidos: el tablero no muestra posiciones ni puntajes de personas. */
export const COLUMNAS_PROHIBIDAS = /^(posicion|ranking|puntaje|puesto|orden_mérito|orden_merito)$/i;

export function textoDe<T>(columna: ColumnaTabla<T>, fila: T): string {
  const valor = columna.valor(fila);
  if (columna.formato !== undefined) return columna.formato(valor, fila);
  if (valor === null) return '';
  if (valor instanceof Date) return valor.toISOString();
  return String(valor);
}

export function valorExportable<T>(columna: ColumnaTabla<T>, fila: T): string | number | null {
  const valor = columna.valor(fila);
  if (valor === null) return null;
  if (valor instanceof Date) return valor.toISOString();
  return valor;
}

function numeroDe(valor: ValorCelda): number | null {
  if (valor === null) return null;
  if (valor instanceof Date) return valor.getTime();
  if (typeof valor === 'number') return valor;
  const n = Number(valor);
  return Number.isNaN(n) ? null : n;
}

export function compararValores(a: ValorCelda, b: ValorCelda, tipo: 'texto' | 'numero' | 'fecha'): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1; // los nulos van siempre al final
  if (b === null) return -1;
  if (tipo === 'texto') return String(a).localeCompare(String(b), 'es', { sensitivity: 'base', numeric: true });
  const x = tipo === 'fecha' && !(a instanceof Date) ? new Date(a).getTime() : numeroDe(a);
  const y = tipo === 'fecha' && !(b instanceof Date) ? new Date(b).getTime() : numeroDe(b);
  if (x === null || y === null) return 0;
  return x - y;
}

export function tipoDe<T>(columna: ColumnaTabla<T>): 'texto' | 'numero' | 'fecha' {
  return columna.tipo ?? 'texto';
}

function sinAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/** Aplica filtros por columna (contiene, sin distinguir mayúsculas ni acentos) y orden. */
export function procesarFilas<T>(
  filas: readonly T[],
  columnas: readonly ColumnaTabla<T>[],
  filtros: Readonly<Record<string, string>>,
  orden: { columna: string; direccion: 'asc' | 'desc' } | null,
): T[] {
  let resultado = [...filas];
  for (const columna of columnas) {
    const buscado = (filtros[columna.id] ?? '').trim();
    if (buscado === '') continue;
    const aguja = sinAcentos(buscado);
    resultado = resultado.filter((fila) => sinAcentos(textoDe(columna, fila)).includes(aguja));
  }
  if (orden !== null) {
    const columna = columnas.find((c) => c.id === orden.columna);
    if (columna !== undefined) {
      const signo = orden.direccion === 'asc' ? 1 : -1;
      const tipo = tipoDe(columna);
      resultado.sort((f, g) => {
        const a = columna.valor(f);
        const b = columna.valor(g);
        // Los nulos quedan al final en ambos sentidos.
        if (a === null || b === null) return compararValores(a, b, tipo);
        return signo * compararValores(a, b, tipo);
      });
    }
  }
  return resultado;
}

function celdaCsv(valor: string | number | null): string {
  if (valor === null) return '';
  let texto = String(valor);
  // Evita que una hoja de cálculo interprete la celda como fórmula.
  if (typeof valor === 'string' && /^[=+@\t\r]/.test(texto)) texto = `'${texto}`;
  else if (typeof valor === 'string' && texto.startsWith('-') && Number.isNaN(Number(texto))) texto = `'${texto}`;
  return /[",\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

/** CSV (RFC 4180, saltos CRLF) de una vista exportada. */
export function aCsv(vista: VistaTabla): string {
  const encabezado = vista.columnas.map((c) => celdaCsv(c.titulo)).join(',');
  const cuerpo = vista.filas.map((fila) => vista.columnas.map((c) => celdaCsv(fila[c.id] ?? null)).join(','));
  return [encabezado, ...cuerpo].join('\r\n');
}
