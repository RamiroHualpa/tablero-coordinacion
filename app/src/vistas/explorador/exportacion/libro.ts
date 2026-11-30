/** Arma el libro de XLSX completo: la tabla, los filtros aplicados y las notas de alcance. */

import { hojaDeLista, hojaDeTabla } from './xlsx';
import type { LibroXlsx } from './xlsx';
import { lineasDeFiltros, lineasDeNotas } from './documentacion';
import type { DatosDocumentacion } from './documentacion';
import type { Grilla } from './tabla';

export function armarLibro(grilla: Grilla, documentacion: DatosDocumentacion): LibroXlsx {
  return {
    hojas: [
      hojaDeTabla(grilla, documentacion.config.opciones),
      hojaDeLista('Filtros', lineasDeFiltros(documentacion)),
      hojaDeLista('Notas', lineasDeNotas(documentacion)),
    ],
  };
}
