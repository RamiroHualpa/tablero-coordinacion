/**
 * El esquema del lenguaje de reglas (`contrato/reglas/reglas.schema.json`) frente a las plantillas y
 * los vectores. El evaluador vive en `app/src/reglas/` y tiene sus propias pruebas; acá solo se
 * comprueba que el esquema, que es contrato, acepta lo que debe y rechaza lo que debe.
 */

import { readdirSync } from 'node:fs';

import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';

import { leerJson } from './pruebas/documentos';

const ajv = new Ajv2020({ allErrors: true, strict: true });
const validar = ajv.compile(leerJson('reglas/reglas.schema.json') as object);

const CARPETA_PLANTILLAS = 'reglas/plantillas/';
const CARPETA_VECTORES = 'reglas/vectores/';

function archivos(carpeta: string): string[] {
  return readdirSync(`${import.meta.dirname}/../${carpeta}`)
    .filter((nombre) => nombre.endsWith('.json'))
    .sort();
}

const minimo = { version: 1, condiciones: [{ id: 'hab', nombre: 'Habilitado', si: { aprobada: 'tp_u1' } }] };

describe('reglas.schema.json', () => {
  it('acepta el documento mínimo', () => {
    expect(validar(minimo)).toBe(true);
  });

  it('rechaza una propiedad desconocida en la condición y en la raíz', () => {
    expect(validar({ version: 1, condiciones: [{ ...minimo.condiciones[0], donde: 'aula' }] })).toBe(false);
    expect(validar({ ...minimo, extra: 1 })).toBe(false);
  });

  it('rechaza un nodo con dos operadores, vacío o con un operador desconocido', () => {
    const con = (si: unknown): unknown => ({ version: 1, condiciones: [{ id: 'hab', nombre: 'H', si }] });
    expect(validar(con({ aprobada: 'a', entregada: 'a' }))).toBe(false);
    expect(validar(con({}))).toBe(false);
    expect(validar(con({ casi: 'a' }))).toBe(false);
    expect(validar(con({ todas: [] }))).toBe(false);
  });

  it('rechaza una versión distinta de 1', () => {
    expect(validar({ ...minimo, version: 2 })).toBe(false);
  });

  it('rechaza un tipo de actividad que no es del catálogo', () => {
    const si = { cantidad_aprobadas: { tipo: 'deberes', min: 3 } };
    expect(validar({ version: 1, condiciones: [{ id: 'hab', nombre: 'H', si }] })).toBe(false);
    const bueno = { cantidad_aprobadas: { tipo: 'tp', min: 3 } };
    expect(validar({ version: 1, condiciones: [{ id: 'hab', nombre: 'H', si: bueno }] })).toBe(true);
  });

  it('rechaza ids que no cumplen el patrón y porcentajes fuera de rango', () => {
    expect(validar({ version: 1, condiciones: [{ id: 'Hab', nombre: 'H', si: { aprobada: 'a' } }] })).toBe(false);
    expect(validar({ version: 1, condiciones: [{ id: 'hab', nombre: 'H', si: { nota_min: ['p1', 120] } }] })).toBe(false);
  });

  it('acepta desaprobada y rechaza al_menos con n menor que 1', () => {
    expect(validar({ version: 1, condiciones: [{ id: 'hab', nombre: 'H', si: { desaprobada: 'tpi' } }] })).toBe(true);
    const si = { al_menos: [0, [{ aprobada: 'a' }]] };
    expect(validar({ version: 1, condiciones: [{ id: 'hab', nombre: 'H', si }] })).toBe(false);
  });

  it('valida la forma de nota_final y estado_final', () => {
    const base = { version: 1, condiciones: minimo.condiciones };
    const bueno = { ponderada: [[{ promedio: ['p1', 'p2'] }, 0.4], ['tpi', 0.6]], sobre: 10, redondeo: 'medio_arriba', faltantes: 'cero' };
    expect(validar({ ...base, nota_final: bueno, estado_final: [['hab', 'Habilitado'], ['*', 'Libre']] })).toBe(true);
    expect(validar({ ...base, nota_final: { ...bueno, redondeo: 'techo' } })).toBe(false);
    expect(validar({ ...base, nota_final: { ...bueno, faltantes: 'ignorar' } })).toBe(false);
    expect(validar({ ...base, nota_final: { ...bueno, sobre: 0 } })).toBe(false);
    expect(validar({ ...base, nota_final: { ponderada: [['tpi', 1.5]] } })).toBe(false);
    expect(validar({ ...base, nota_final: { ponderada: [] } })).toBe(false);
    expect(validar({ ...base, estado_final: [['hab']] })).toBe(false);
    expect(validar({ ...base, estado_final: [['hab', 'H', 'x']] })).toBe(false);
  });
});

describe('plantillas', () => {
  for (const archivo of archivos(CARPETA_PLANTILLAS)) {
    it(`${archivo}: reglas válidas según el esquema`, () => {
      const plantilla = leerJson(`${CARPETA_PLANTILLAS}${archivo}`) as { reglas: unknown };
      expect(validar(plantilla.reglas), JSON.stringify(validar.errors)).toBe(true);
    });
  }
});

describe('vectores', () => {
  const ESTRUCTURALES = ['version_no_soportada', 'nodo_invalido', 'operador_desconocido'];

  for (const archivo of archivos(CARPETA_VECTORES)) {
    const contenido = leerJson(`${CARPETA_VECTORES}${archivo}`) as {
      reglas?: unknown;
      casos: { nombre: string; reglas?: unknown; esperado?: { errores?: string[] } }[];
    };
    for (const caso of contenido.casos) {
      const reglas = caso.reglas ?? contenido.reglas;
      if (reglas === undefined) continue;
      const errores = caso.esperado?.errores;
      it(`${archivo} › ${caso.nombre}: el esquema coincide con los errores esperados`, () => {
        const estructural = (errores ?? []).some((codigo) => ESTRUCTURALES.includes(codigo));
        const sinErrores = errores === undefined || errores.length === 0;
        if (estructural) expect(validar(reglas), 'debería rechazarlo').toBe(false);
        if (sinErrores) expect(validar(reglas), JSON.stringify(validar.errors)).toBe(true);
      });
    }
  }
});
