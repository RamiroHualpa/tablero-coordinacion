import { defineConfig } from 'vitest/config';

/** Regenera el seed del demo PUBLICADO (`seed-presentacion.json`): `npm run seed:generar:presentacion -w app`. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/generar-seed.test.ts'],
    env: { SEED_CONJUNTO: 'presentacion' },
    testTimeout: 1_800_000,
    hookTimeout: 1_800_000,
  },
});
