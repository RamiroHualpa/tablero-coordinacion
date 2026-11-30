import { describe, expect, it } from 'vitest';

import { redondear } from './normalizar';
import { calcularEstadoFinal } from './nota_final';

describe('redondear', () => {
  it('medio_arriba sube desde la mitad exacta y no antes', () => {
    expect(redondear(6.5, 'medio_arriba')).toBe(7);
    expect(redondear(6.49, 'medio_arriba')).toBe(6);
    expect(redondear(6.4999, 'medio_arriba')).toBe(6);
    expect(redondear(6, 'medio_arriba')).toBe(6);
  });

  it('medio_arriba es inmune al error de coma flotante', () => {
    const acumulado = (0.3 * 2 + 0.7 * 92) / 100 * 10;
    expect(acumulado).not.toBe(6.5);
    expect(acumulado).toBeLessThan(6.5);
    expect(redondear(acumulado, 'medio_arriba')).toBe(7);
    expect(redondear(6.499999999999999, 'medio_arriba')).toBe(7);
  });

  it('arriba y abajo respetan los enteros exactos aunque lleguen con ruido', () => {
    expect(redondear(7.000000000000001, 'abajo')).toBe(7);
    expect(redondear(6.000000000000001, 'arriba')).toBe(6);
    expect(redondear(6.9, 'abajo')).toBe(6);
    expect(redondear(6.1, 'arriba')).toBe(7);
  });

  it('ninguno informa el valor limpio a 6 decimales', () => {
    expect(redondear(6.499999999999999, 'ninguno')).toBe(6.5);
    expect(redondear(6.1234567891, 'ninguno')).toBe(6.123457);
  });
});

describe('calcularEstadoFinal', () => {
  const cumple = { cumple: true, faltan: [], texto: 'Cumple' };
  const noCumple = { cumple: false, faltan: [], texto: 'x' };

  it('devuelve el primer par que se cumple', () => {
    const condiciones = { a: cumple, b: cumple };
    expect(calcularEstadoFinal([['a', 'A'], ['b', 'B'], ['*', 'Z']], condiciones)).toEqual({ etiqueta: 'A', condicion: 'a' });
  });

  it('usa el comodín y, sin comodín, devuelve nulo', () => {
    const condiciones = { a: noCumple };
    expect(calcularEstadoFinal([['a', 'A'], ['*', 'Z']], condiciones)).toEqual({ etiqueta: 'Z', condicion: '*' });
    expect(calcularEstadoFinal([['a', 'A']], condiciones)).toEqual({ etiqueta: null, condicion: null });
  });
});
