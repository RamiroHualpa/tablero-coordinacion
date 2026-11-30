import { VisuallyHidden } from '@mantine/core';
import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';

import { ContextoAnuncios } from './useAnunciar';

/** Provee la región `aria-live="polite"` única de la aplicación. */
export function ProveedorAnuncios({ children }: { children: ReactNode }) {
  const [mensaje, setMensaje] = useState('');
  const anunciar = useCallback((nuevo: string) => {
    // Vaciar primero obliga a releer un mensaje repetido.
    setMensaje('');
    setTimeout(() => {
      setMensaje(nuevo);
    }, 20);
  }, []);
  return (
    <ContextoAnuncios.Provider value={anunciar}>
      {children}
      <VisuallyHidden>
        <div role="status" aria-live="polite" aria-atomic="true" data-testid="region-anuncios">
          {mensaje}
        </div>
      </VisuallyHidden>
    </ContextoAnuncios.Provider>
  );
}
