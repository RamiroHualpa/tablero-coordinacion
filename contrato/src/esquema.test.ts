/** Esquema, catálogo de códigos, versionado y huellas del contrato (lado TypeScript). */

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';

import type { CodigoError } from './errores';
import { ESQUEMAS, VERSIONES_SOPORTADAS } from './esquema';
import { RAIZ_CONTRATO, leerJson, leerTexto } from './pruebas/documentos';

const ARCHIVO = `${RAIZ_CONTRATO}schema/seguimiento.snapshot.v1.schema.json`;

type Esquema = Record<string, unknown>;

function objetosConPropiedades(nodo: unknown, ruta = ''): [string, Esquema][] {
  if (typeof nodo !== 'object' || nodo === null) return [];
  const propios: [string, Esquema][] =
    'properties' in nodo ? [[ruta, nodo]] : [];
  const hijos = Object.entries(nodo).flatMap(([clave, valor]) => objetosConPropiedades(valor, `${ruta}/${clave}`));
  return [...propios, ...hijos];
}

describe('esquema', () => {
  const esquema = leerJson('schema/seguimiento.snapshot.v1.schema.json') as Esquema;

  it('es válido contra el metaesquema 2020-12 y declara sus metadatos', () => {
    const ajv = new Ajv2020({ strict: true, allowUnionTypes: true });
    ajv.addKeyword('x-version-esquema');
    expect(ajv.validateSchema(esquema)).toBe(true);
    expect(esquema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(esquema.$id).toBe('urn:tablero-coordinacion:seguimiento.snapshot:1');
    expect(esquema.title).toBeTruthy();
    expect(esquema['x-version-esquema']).toBe('1.0.0');
  });

  it('todos los objetos son cerrados', () => {
    for (const [ruta, objeto] of objetosConPropiedades(esquema)) {
      expect(objeto.additionalProperties, ruta).toBe(false);
    }
  });

  it('no tiene datos de contacto ni condiciones derivadas', () => {
    const prohibidas = ['email', 'correo', 'mail', 'dni', 'documento', 'telefono', 'celular', 'direccion', 'regular', 'promocionado', 'habilitado', 'en_riesgo', 'inactivo', 'clasificacion'];
    const nombres = objetosConPropiedades(esquema).flatMap(([, objeto]) => Object.keys(objeto.properties as Esquema));
    expect(nombres.filter((nombre) => prohibidas.includes(nombre))).toEqual([]);
  });

  it('el esquema que usa el validador es el archivo del repositorio, sin copia', () => {
    expect(ESQUEMAS[1]).toEqual(JSON.parse(readFileSync(ARCHIVO, 'utf-8')));
  });

  it('las versiones soportadas coinciden con los archivos de esquema', () => {
    const archivos = readdirSync(`${RAIZ_CONTRATO}schema`).filter((n) => /^seguimiento\.snapshot\.v\d+\.schema\.json$/.test(n));
    expect(archivos.map((n) => Number(/v(\d+)\./.exec(n)?.[1]))).toEqual(Object.keys(VERSIONES_SOPORTADAS).map(Number));
    expect(Object.keys(ESQUEMAS)).toEqual(Object.keys(VERSIONES_SOPORTADAS));
  });
});

describe('catálogo de códigos', () => {
  const catalogo = (leerJson('codigos.json') as { codigos: { codigo: string; fase: string; descripcion: string }[] }).codigos;

  it('tiene los 21 códigos con fase y descripción', () => {
    expect(catalogo).toHaveLength(21);
    expect(new Set(catalogo.map((c) => c.codigo)).size).toBe(21);
    expect(catalogo.map((c) => c.codigo)).toContain('ACCESO_INCOHERENTE');
    for (const entrada of catalogo) {
      expect(entrada.codigo).toMatch(/^[A-Z]+(_[A-Z]+)*$/);
      expect(['version', 'entrada', 'esquema', 'coherencia']).toContain(entrada.fase);
      expect(entrada.descripcion.length).toBeGreaterThan(20);
    }
  });

  it('el tipo CodigoError lista exactamente los códigos del catálogo', () => {
    const fuente = readFileSync(new URL('./errores.ts', import.meta.url), 'utf-8');
    const bloque = /export type CodigoError =([^;]*);/.exec(fuente)?.[1] ?? '';
    const enTipo = [...bloque.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1] as CodigoError).sort();
    expect(enTipo).toEqual(catalogo.map((c) => c.codigo).sort());
  });

  it('todo código emitido por el validador existe en el catálogo', () => {
    const emitidos = new Set<string>();
    for (const nombre of ['coherencia.ts', 'validador.ts']) {
      const texto = readFileSync(new URL(`./${nombre}`, import.meta.url), 'utf-8');
      for (const m of texto.matchAll(/(?:error\(\s*|codigo: )'([A-Z_]+)'/g)) emitidos.add(m[1] ?? '');
    }
    emitidos.add('ESQUEMA');
    expect([...emitidos].filter((c) => !catalogo.some((e) => e.codigo === c))).toEqual([]);
    expect(catalogo.filter((e) => !emitidos.has(e.codigo)).map((e) => e.codigo)).toEqual([]);
  });
});

describe('versionado', () => {
  it('la huella registrada coincide con el esquema', () => {
    const huellas = leerJson('schema/huellas.json') as Record<string, string>;
    const contenido = readFileSync(ARCHIVO, 'utf-8').replaceAll('\r\n', '\n');
    const version = (JSON.parse(contenido) as Esquema)['x-version-esquema'] as string;
    expect(huellas[version]).toBe(createHash('sha256').update(contenido, 'utf8').digest('hex'));
  });

  it('el CHANGELOG registra la versión del esquema', () => {
    expect(leerTexto('CHANGELOG.md')).toMatch(/^## 1\.0\.0 — \d{4}-\d{2}-\d{2}$/m);
  });
});
