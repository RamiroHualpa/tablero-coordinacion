import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { it } from 'vitest';

import { codigoDeValidadores } from '../src/validadores/codigo';

/** Regenera `src/validadores/generados/*.js`: `npm run validadores:generar -w app`. */
it('escribe los validadores precompilados', () => {
  const carpeta = join(import.meta.dirname, '..', 'src', 'validadores', 'generados');
  for (const [archivo, codigo] of Object.entries(codigoDeValidadores())) {
    writeFileSync(join(carpeta, archivo), codigo, 'utf8');
  }
});
