import { MantineProvider } from '@mantine/core';
import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';

import { tema } from '../nucleo/tema';

/** Renderiza dentro del `MantineProvider` con el tema del tablero. */
export function renderizar(elemento: ReactElement): RenderResult {
  return render(elemento, {
    wrapper: ({ children }) => (
      <MantineProvider theme={tema} defaultColorScheme="light">
        {children}
      </MantineProvider>
    ),
  });
}
