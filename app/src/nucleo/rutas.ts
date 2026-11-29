import type { ComponentType } from 'react';

import { PaginaEnConstruccion } from './paginas/PaginaEnConstruccion';

export interface EntradaDeRuta {
  /** Ruta del `HashRouter`, por ejemplo `/` o `/materia/:id`. */
  ruta: string;
  titulo: string;
  elemento: ComponentType;
  /** Si aparece en el menú de navegación. */
  menu: boolean;
}

/**
 * Registro de rutas del tablero. Cada vista exporta su entrada y se agrega acá con una línea:
 * es el único punto de conflicto de fusión entre los changes 8 a 12.
 */
export const rutas: readonly EntradaDeRuta[] = [
  { ruta: '/', titulo: 'Inicio', elemento: PaginaEnConstruccion, menu: false },
];
