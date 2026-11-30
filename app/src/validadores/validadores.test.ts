// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';

import esquemaDeReglas from '../../../contrato/reglas/reglas.schema.json';
import { codigoDeValidadores } from './codigo';
import { validarEsquemaDePivot, validarEsquemaDeReglas } from './index';
import { configVacia } from '../vistas/explorador/pivot/config';

const carpetaGenerados = join(import.meta.dirname, 'generados');
const carpetaPlantillas = join(import.meta.dirname, '..', '..', '..', 'contrato', 'reglas', 'plantillas');

describe('validadores precompilados (sin ajv.compile en el navegador)', () => {
  it('los archivos generados están al día con los esquemas (si falla: npm run validadores:generar -w app)', () => {
    for (const [archivo, codigo] of Object.entries(codigoDeValidadores())) {
      const versionado = readFileSync(join(carpetaGenerados, archivo), 'utf8').replace(/\r\n/g, '\n');
      expect(versionado, archivo).toBe(codigo);
    }
  });

  it('el código generado no importa módulos ni usa eval / new Function', () => {
    for (const archivo of ['reglas.js', 'pivot.js']) {
      const codigo = readFileSync(join(carpetaGenerados, archivo), 'utf8');
      expect(codigo, archivo).not.toMatch(/\brequire\(|^import /m);
      expect(codigo, archivo).not.toMatch(/new Function|\beval\(/);
    }
  });

  it('las plantillas de reglas validan y un documento inválido da los mismos errores que ajv.compile', () => {
    const compilado = new Ajv2020({ allErrors: true, strict: false }).compile(esquemaDeReglas);
    for (const archivo of readdirSync(carpetaPlantillas).filter((a) => a.endsWith('.json'))) {
      const plantilla = JSON.parse(readFileSync(join(carpetaPlantillas, archivo), 'utf8')) as { reglas: unknown };
      expect(validarEsquemaDeReglas(plantilla.reglas), archivo).toBe(true);
    }
    const invalido = { version: 1, condiciones: [{ id: 3, si: { operador: 'inexistente' } }], extra: true };
    expect(validarEsquemaDeReglas(invalido)).toBe(false);
    expect(compilado(invalido)).toBe(false);
    const resumir = (errores: typeof compilado.errors) => (errores ?? []).map((e) => `${e.instancePath} ${e.keyword}`).sort();
    expect(resumir(validarEsquemaDeReglas.errors)).toEqual(resumir(compilado.errors));
  });

  it('el esquema del explorador acepta una configuración vacía y rechaza una fuente desconocida', () => {
    expect(validarEsquemaDePivot(configVacia('resultados'))).toBe(true);
    expect(validarEsquemaDePivot({ ...configVacia('resultados'), fuente: 'otra' })).toBe(false);
  });
});
