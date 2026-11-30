import { defineConfig } from 'vitest/config';

const COMUN = {
  environment: 'node',
  // Cada archivo crea su propia base PGlite (WASM) y carga el catálogo: el arranque pesa.
  testTimeout: 30_000,
  hookTimeout: 60_000,
} as const;

export default defineConfig({
  test: {
    // Cada archivo levanta su propia base PGlite (WASM): acotar el paralelismo evita que la
    // contención de CPU haga fallar las pruebas de tiempo en equipos con muchos núcleos.
    maxWorkers: 4,
    projects: [
      {
        test: {
          ...COMUN,
          name: 'general',
          include: ['pruebas/**/*.test.ts'],
          exclude: ['pruebas/**/*rendimiento.test.ts'],
          sequence: { groupOrder: 1 },
        },
      },
      {
        // Las pruebas de tiempo corren solas y una por vez, después del resto: con otras bases PGlite
        // compitiendo por la CPU los tiempos medidos se multiplican y la prueba deja de medir la función.
        test: {
          ...COMUN,
          name: 'rendimiento',
          include: ['pruebas/**/*rendimiento.test.ts'],
          fileParallelism: false,
          sequence: { groupOrder: 2 },
        },
      },
    ],
  },
});
