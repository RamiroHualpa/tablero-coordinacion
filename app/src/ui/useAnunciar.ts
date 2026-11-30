import { createContext, useContext } from 'react';

export type Anunciar = (mensaje: string) => void;

export const ContextoAnuncios = createContext<Anunciar>(() => undefined);

/** Devuelve `anunciar(mensaje)`: lo lee un lector de pantalla desde la región `aria-live`. Sin proveedor no hace nada. */
export function useAnunciar(): Anunciar {
  return useContext(ContextoAnuncios);
}
