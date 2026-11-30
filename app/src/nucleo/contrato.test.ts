import { VERSIONES_SOPORTADAS, calcularHash, canonizar, validar, validarTexto } from '@tablero/contrato';
import type { SeguimientoSnapshot } from '@tablero/contrato';
import { describe, expect, it } from 'vitest';

import minimo from '../../../contrato/ejemplos/validos/minimo.json';

describe('contrato de datos importado desde la app', () => {
  it('expone las versiones soportadas', () => {
    expect(VERSIONES_SOPORTADAS).toEqual({ 1: 0 });
  });

  it('valida un snapshot y verifica su hash con Web Crypto', async () => {
    const resultado = await validar(minimo);
    expect(resultado.errores).toEqual([]);
    expect(resultado.valido).toBe(true);
    expect(await calcularHash(minimo)).toBe(minimo.generado.hash);
  });

  it('rechaza lo que no cumple el contrato', async () => {
    const resultado = await validarTexto(JSON.stringify({ ...minimo, version: '2.0.0' }));
    expect(resultado.errores.map((e) => e.codigo)).toEqual(['VERSION_NO_SOPORTADA']);
  });

  it('exporta los tipos del snapshot derivados del esquema', () => {
    const campus: SeguimientoSnapshot['campus'] = minimo.campus;
    expect(campus.alias).toBe('sede-a');
    expect(canonizar({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });
});
