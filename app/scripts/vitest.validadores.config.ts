import { defineConfig } from 'vitest/config';

/** Config aparte para regenerar los validadores precompilados: `npm run validadores:generar -w app`. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/generar-validadores.test.ts'],
  },
});
