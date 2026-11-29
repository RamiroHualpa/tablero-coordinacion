import '@mantine/core/styles.css';

import { MantineProvider } from '@mantine/core';
import type { ReactNode } from 'react';

import { tema } from './tema';

/** Esquema `auto`: respeta `prefers-color-scheme` y permite fijarlo a mano (se guarda en el navegador). */
export function Proveedores({ children }: { children: ReactNode }) {
  return (
    <MantineProvider theme={tema} defaultColorScheme="auto">
      {children}
    </MantineProvider>
  );
}
