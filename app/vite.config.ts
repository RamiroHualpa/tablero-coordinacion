import { readFileSync } from 'node:fs';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const paquete = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

// `base: './'` mantiene relativas las URL de la compilación: el tablero se sirve bajo
// https://<usuario>.github.io/tablero-coordinacion/ sin fijar el nombre del repositorio.
export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    __VERSION_APP__: JSON.stringify(paquete.version),
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/pruebas/preparar.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
