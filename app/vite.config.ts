import { readFileSync } from 'node:fs';

import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const paquete = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

// `base: './'` mantiene relativas las URL de la compilación: el tablero se sirve bajo
// https://<usuario>.github.io/tablero-coordinacion/ (real) o bajo /demo/ (demostración) sin fijar la
// ruta. `VITE_BASE` permite fijarla (por ejemplo `/tablero-coordinacion/demo/`).
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // El modo demo se decide al compilar: `--mode demo` o `VITE_MODO=demo`. Al fijarlo como constante, el
  // import dinámico de la rama contraria desaparece del bundle (el real no trae el seed y el demo no
  // trae supabase-js). En las pruebas no se fija para poder simularlo con `vi.stubEnv`.
  const esDemo = mode === 'demo' || (env.VITE_MODO ?? process.env.VITE_MODO) === 'demo';
  return {
    base: process.env.VITE_BASE ?? env.VITE_BASE ?? './',
    plugins: [react()],
    define: {
      __VERSION_APP__: JSON.stringify(paquete.version),
      // También en `vite --mode demo` (script `dev:demo`); las pruebas corren con mode `test` y no lo fijan.
      ...(command === 'build' || esDemo ? { 'import.meta.env.VITE_MODO': JSON.stringify(esDemo ? 'demo' : '') } : {}),
    },
    build: {
      chunkSizeWarningLimit: 1200,
    },
    test: {
      environment: 'jsdom',
      globals: false,
      setupFiles: ['./src/pruebas/preparar.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      // Las pruebas de vistas montan la aplicación con el seed demo: con toda la suite en paralelo una
      // prueba puede tardar varios segundos sin que haya un error (la espera de `findBy` sube en preparar.ts).
      testTimeout: 30_000,
      // Con un worker por núcleo, las ~65 pruebas con jsdom saturan la máquina y las mediciones de
      // rendimiento (evaluador, explorador, simulador) fallan sin que el código sea lento.
      maxWorkers: '50%',
    },
  };
});
