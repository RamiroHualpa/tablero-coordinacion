import '@mantine/core/styles.css';

import { MantineProvider, localStorageColorSchemeManager } from '@mantine/core';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { crearClienteDeConsultas } from './clienteConsultas';
import { prefijoDeAlmacenamiento } from './prefijo';
import { tema } from './tema';

interface Props {
  children: ReactNode;
  /** Para las pruebas: cliente de consultas propio (por ejemplo sin reintentos). */
  clienteDeConsultas?: QueryClient;
}

/**
 * Esquema `auto`: respeta `prefers-color-scheme` y permite fijarlo a mano; la elección se recuerda por
 * navegador en `localStorage` con una clave propia (con `demo-` en el build demo, para no mezclarse con el real).
 */
export function Proveedores({ children, clienteDeConsultas }: Props) {
  const [porDefecto] = useState(crearClienteDeConsultas);
  const [gestorDeEsquema] = useState(() =>
    localStorageColorSchemeManager({ key: `${prefijoDeAlmacenamiento()}tablero-esquema-de-color` }),
  );
  return (
    <MantineProvider theme={tema} defaultColorScheme="auto" colorSchemeManager={gestorDeEsquema}>
      <QueryClientProvider client={clienteDeConsultas ?? porDefecto}>{children}</QueryClientProvider>
    </MantineProvider>
  );
}
