import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['pruebas/**/*.test.ts'],
    // Cada archivo levanta su propia base PGlite (WASM): acotar el paralelismo evita que la
    // contención de CPU haga fallar las pruebas de tiempo en equipos con muchos núcleos.
    maxWorkers: 4,
    // Cada archivo crea su propia base PGlite (WASM) y carga el catálogo: el arranque pesa.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
