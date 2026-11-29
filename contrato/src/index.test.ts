import { describe, expect, it } from 'vitest';

import { NOMBRE_CONTRATO } from './index';

describe('contrato', () => {
  it('expone el nombre del contrato', () => {
    expect(NOMBRE_CONTRATO).toBe('seguimiento.snapshot');
  });
});
