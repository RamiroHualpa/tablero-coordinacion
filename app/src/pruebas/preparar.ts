import '@testing-library/jest-dom/vitest';

import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// `findBy*` y `waitFor` esperan hasta 10 s (1 s por defecto): con la suite en paralelo, montar una vista
// con el seed demo puede tardar más de un segundo sin que haya un error.
configure({ asyncUtilTimeout: 10_000 });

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

  // jsdom no implementa scrollIntoView, que Mantine usa al abrir un Select.
  Element.prototype.scrollIntoView = vi.fn();

  afterEach(() => {
    cleanup();
    window.location.hash = '';
  });
}
