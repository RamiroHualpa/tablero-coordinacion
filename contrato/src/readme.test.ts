import { describe, expect, it } from 'vitest';

import { leerJson, leerTexto } from './pruebas/documentos';
import { validarTexto } from './validador';

describe('README del contrato', () => {
  it('el ejemplo mínimo es el archivo ejemplos/validos/minimo.json y es válido', async () => {
    const readme = leerTexto('README.md');
    const bloque = /<!-- ejemplo-minimo:inicio -->\s*```json\n([\s\S]*?)```\s*<!-- ejemplo-minimo:fin -->/.exec(readme)?.[1];
    expect(bloque).toBeDefined();
    const resultado = await validarTexto(bloque ?? '');
    expect(resultado.errores).toEqual([]);
    expect(JSON.parse(bloque ?? '')).toEqual(leerJson('ejemplos/validos/minimo.json'));
  });
});
