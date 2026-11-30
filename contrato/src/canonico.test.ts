import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { calcularHash, canonizar } from './canonico';
import { documentoBase, leerJson, leerTexto, modificado } from './pruebas/documentos';
import type { JsonObjeto } from './pruebas/documentos';

interface VectorCanonizacion {
  nombre: string;
  entrada: unknown;
  canonica: string;
  hash: string;
}
interface VectorDocumento {
  nombre: string;
  entrada: Record<string, unknown>;
  canonica: string;
  hash: string;
}
const VECTORES = leerJson('vectores/hash.json') as {
  canonizacion: VectorCanonizacion[];
  documentos: VectorDocumento[];
};

const sha256 = (texto: string): string => createHash('sha256').update(texto, 'utf8').digest('hex');

describe('reglas de canonización', () => {
  it('ordena las claves y no deja espacios', () => {
    expect(canonizar({ b: [1, 2], a: { y: null, x: true } })).toBe('{"a":{"x":true,"y":null},"b":[1,2]}');
  });

  it('ordena las claves por unidades de código UTF-16', () => {
    // U+1F600 se escribe 0xD83D 0xDE00 en UTF-16: va antes que U+FFFF.
    expect(canonizar({ '￿': 1, '\u{1f600}': 2 })).toBe('{"\u{1f600}":2,"￿":1}');
  });

  it.each([
    [80.0, '80'],
    [0.5, '0.5'],
    [-0, '0'],
    [0.0001, '0.0001'],
    [0.000001, '0.000001'],
    [1e-7, '1e-7'],
    [1e21, '1e+21'],
    [1e20, '100000000000000000000'],
    [JSON.parse('9007199254740993') as number, '9007199254740992'],
    [-12.5, '-12.5'],
    [1.5e300, '1.5e+300'],
    [5e-324, '5e-324'],
  ])('escribe el número %s como %s', (valor, esperado) => {
    expect(canonizar(valor)).toBe(esperado);
  });

  it('rechaza NaN e infinitos', () => {
    for (const valor of [Number.NaN, Infinity, -Infinity]) {
      expect(() => canonizar(valor)).toThrow(RangeError);
    }
  });

  it('escapa comillas, barra invertida y caracteres de control', () => {
    expect(canonizar('a"b\\c')).toBe('"a\\"b\\\\c"');
    expect(canonizar('\b\t\n\f\r')).toBe('"\\b\\t\\n\\f\\r"');
    expect(canonizar('\u0001\u001f\u000b')).toBe('"\\u0001\\u001f\\u000b"');
    expect(canonizar('/\u007f é😀')).toBe('"/\u007f é😀"');
  });

  it('escribe booleanos, nulos y listas', () => {
    expect(canonizar([true, false, null, [], {}])).toBe('[true,false,null,[],{}]');
  });

  it('rechaza lo que no es JSON', () => {
    expect(() => canonizar({ a: undefined })).toThrow(TypeError);
    expect(() => canonizar(() => 1)).toThrow(TypeError);
  });
});

describe('hash de idempotencia', () => {
  it('es el mismo con las propiedades en otro orden', async () => {
    expect(await calcularHash({ a: 1, b: { c: 2, d: 3 } })).toBe(await calcularHash({ b: { d: 3, c: 2 }, a: 1 }));
  });

  it('no depende del bloque generado', async () => {
    const base = await documentoBase();
    const otro = structuredClone(base);
    otro.generado = { en: '2030-01-01T00:00:00Z', herramienta: 'otra', modo: 'materia', hash: 'f'.repeat(64) };
    expect(await calcularHash(otro)).toBe(await calcularHash(base));
  });

  it('cambia si cambia una nota o una extensión', async () => {
    const base = await documentoBase();
    const nota = await modificado(base, ['/comisiones/0/alumnos/0/resultados/0/nota', 81]);
    expect(await calcularHash(nota)).not.toBe(await calcularHash(base));
    const uno = await modificado(base, ['/extensiones', { fuente_x: { k: 1 } }]);
    const otro = await modificado(base, ['/extensiones', { fuente_x: { k: 2 } }]);
    expect(await calcularHash(uno)).not.toBe(await calcularHash(otro));
  });

  it('un decimal entero hashea igual que el entero', async () => {
    const entero = await modificado(await documentoBase(), ['/comisiones/0/alumnos/0/resultados/0/nota', 80]);
    const textoDecimal = JSON.stringify(entero).replace('"nota":80,', '"nota":80.0,');
    const decimal = JSON.parse(textoDecimal) as JsonObjeto;
    expect(await calcularHash(decimal)).toBe(await calcularHash(entero));
  });

  it('es SHA-256 en hexadecimal minúscula de 64 caracteres', async () => {
    const hash = await calcularHash({ a: 1 });
    expect(hash).toBe(sha256('{"a":1}'));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('vectores compartidos con Python', () => {
  it.each(VECTORES.canonizacion.map((v) => [v.nombre, v] as const))('canonización: %s', (_nombre, vector) => {
    const canonica = canonizar(vector.entrada);
    expect(canonica).toBe(vector.canonica);
    expect(sha256(canonica)).toBe(vector.hash);
  });

  it.each(VECTORES.documentos.map((v) => [v.nombre, v] as const))('documento: %s', async (_nombre, vector) => {
    expect(await calcularHash(vector.entrada)).toBe(vector.hash);
    const sinGenerado = Object.fromEntries(Object.entries(vector.entrada).filter(([clave]) => clave !== 'generado'));
    expect(canonizar(sinGenerado)).toBe(vector.canonica);
  });

  it('cubren las trampas del contrato', () => {
    const texto = leerTexto('vectores/hash.json');
    const nombres = VECTORES.canonizacion.map((v) => v.nombre);
    expect(nombres).toEqual(
      expect.arrayContaining([
        'tildes_orden_utf16',
        'plano_no_basico_orden',
        'numeros_del_contrato',
        'anidacion_profunda',
        'listas_vacias',
        'escapes_control',
        'numeros_extremos',
      ]),
    );
    expect(texto).toContain('80.0');
    expect(texto).toContain('-0,');
    expect(texto).toContain('0.0001');
  });

  it('el hash de cada ejemplo válido coincide con su generado.hash', async () => {
    const nombres = ['minimo', 'completo', 'varias_comisiones', 'con_extensiones', 'escala_no_numerica', 'unicode', 'fechas_limite'];
    for (const nombre of nombres) {
      const documento = leerJson(`ejemplos/validos/${nombre}.json`) as JsonObjeto;
      expect(await calcularHash(documento), nombre).toBe((documento.generado as JsonObjeto).hash);
    }
  });
});
