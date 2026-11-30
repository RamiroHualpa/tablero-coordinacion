import { defineConfig } from 'vitest/config';

/** Config aparte para regenerar el seed del modo demo: `npm run seed:generar -w app`. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/generar-seed.test.ts'],
    testTimeout: 600_000,
    hookTimeout: 600_000,
  },
});
