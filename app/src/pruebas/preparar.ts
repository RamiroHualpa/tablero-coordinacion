import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Algunas pruebas corren en entorno `node` (por ejemplo la paridad con PGlite): sin DOM no hay nada que preparar.
if (typeof window !== 'undefined') {
  // jsdom no implementa matchMedia ni ResizeObserver, que Mantine necesita.
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (consulta: string) => ({
      matches: false,
      media: consulta,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }),
  });

  class ResizeObserverFalso {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  }
  vi.stubGlobal('ResizeObserver', ResizeObserverFalso);

  afterEach(() => {
    cleanup();
    window.location.hash = '';
  });
}
