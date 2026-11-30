import { describe, expect, it } from 'vitest';

import * as api from './index';

describe('contrato', () => {
  it('expone el nombre del contrato', () => {
    expect(api.NOMBRE_CONTRATO).toBe('seguimiento.snapshot');
  });

  it('expone la API pública', () => {
    expect(Object.keys(api).sort()).toEqual([
      'ESQUEMAS',
      'NOMBRE_CONTRATO',
      'VERSIONES_SOPORTADAS',
      'calcularHash',
      'canonizar',
      'validar',
      'validarTexto',
    ]);
    expect(api.VERSIONES_SOPORTADAS).toEqual({ 1: 0 });
  });
});
