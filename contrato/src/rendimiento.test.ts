/**
 * Desempeño de la validación (spec validadores-y-casos).
 *
 * Se mide el mejor de tres intentos y después de un intento de calentamiento: el primer `validar`
 * compila el esquema y no representa el costo de validar un snapshot.
 */

import { describe, expect, it } from 'vitest';

import { documentoBase, volumen } from './pruebas/documentos';
import type { JsonObjeto } from './pruebas/documentos';
import { validar } from './validador';

async function mejorTiempo(documento: JsonObjeto, intentos = 3): Promise<number> {
  let mejor = Infinity;
  for (let i = 0; i < intentos; i++) {
    const inicio = performance.now();
    await validar(documento);
    mejor = Math.min(mejor, performance.now() - inicio);
  }
  return mejor;
}

describe('rendimiento', () => {
  it('una comisión de 30 alumnos y 30 actividades en menos de 200 ms', async () => {
    await validar(await documentoBase());
    const documento = await volumen(30, 30);
    expect((await validar(documento)).valido).toBe(true);
    const tiempo = await mejorTiempo(documento);
    console.log(`30 x 30: ${tiempo.toFixed(0)} ms`);
    expect(tiempo).toBeLessThan(200);
  });

  it('1500 alumnos y 100 actividades en menos de 5 s', async () => {
    await validar(await documentoBase());
    const documento = await volumen(1500, 100);
    // Con 150 000 resultados el JSON canónico supera 5 MiB: se rechaza sin recorrerlo entero.
    const r = await validar(documento);
    expect(r.errores.map((e) => e.codigo)).toEqual(['SNAPSHOT_DEMASIADO_GRANDE']);
    const tiempo = await mejorTiempo(documento, 1);
    console.log(`1500 x 100: ${tiempo.toFixed(0)} ms`);
    expect(tiempo).toBeLessThan(5000);
  }, 60_000);

  it('un documento válido cerca del tope de tamaño se valida en pocos segundos', async () => {
    const documento = await volumen(250, 100);
    const r = await validar(documento);
    expect(r.errores.slice(0, 3)).toEqual([]);
    const tiempo = await mejorTiempo(documento, 1);
    console.log(`250 x 100 (cerca del tope): ${tiempo.toFixed(0)} ms`);
    expect(tiempo).toBeLessThan(10_000);
  }, 60_000);
});
