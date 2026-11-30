/**
 * El conjunto sintético `chico` versionado en `contrato/ejemplos/sinteticos/` (lo produce
 * `herramientas/generador_sintetico`): el validador TypeScript debe aceptar el 100 % de los snapshots.
 *
 * No forma parte de `casos.json`: no son casos del corpus de conformidad sino salida del generador,
 * cuya regeneración byte a byte verifica la prueba de Python.
 */

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { RAIZ_CONTRATO, leerJson } from './pruebas/documentos';
import { validarTexto } from './validador';

const CARPETA = `${RAIZ_CONTRATO}ejemplos/sinteticos/`;

function listar(relativa: string): string[] {
  return readdirSync(`${CARPETA}${relativa}`, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = relativa === '' ? entrada.name : `${relativa}/${entrada.name}`;
    return entrada.isDirectory() ? listar(ruta) : [ruta];
  });
}

const ARCHIVOS = listar('').sort();
const SNAPSHOTS = ARCHIVOS.filter((ruta) => /^(cortes|serie)\//.test(ruta));

interface EntradaManifiesto {
  ruta: string;
  tipo: string;
  sha256: string;
  bytes: number;
  hash_snapshot?: string;
}

const MANIFIESTO = leerJson('ejemplos/sinteticos/manifiesto.json') as {
  archivos: EntradaManifiesto[];
  totales: { archivos: number; snapshots: number };
};

describe('conjunto sintético chico', () => {
  it('tiene snapshots además del catálogo, los perfiles y el manifiesto', () => {
    expect(SNAPSHOTS.length).toBeGreaterThan(10);
    expect(ARCHIVOS.filter((ruta) => !SNAPSHOTS.includes(ruta))).toEqual([
      'catalogo.json',
      'manifiesto.json',
      'perfiles.json',
    ]);
  });

  it('es aceptado al 100 % por el validador TypeScript', async () => {
    for (const ruta of SNAPSHOTS) {
      const resultado = await validarTexto(readFileSync(`${CARPETA}${ruta}`, 'utf-8'));
      expect(resultado.errores.slice(0, 3), ruta).toEqual([]);
      expect(resultado.valido, ruta).toBe(true);
    }
  }, 60_000);

  it('lleva la marca de sintético y ningún email', () => {
    for (const ruta of SNAPSHOTS) {
      const texto = readFileSync(`${CARPETA}${ruta}`, 'utf-8');
      const documento = JSON.parse(texto) as { generado: { herramienta: string } };
      expect(documento.generado.herramienta.startsWith('generador-sintetico'), ruta).toBe(true);
      expect(texto.includes('@'), ruta).toBe(false);
    }
  });

  it('coincide con su manifiesto (archivos, tamaños y huellas)', () => {
    expect(MANIFIESTO.archivos.map((entrada) => entrada.ruta).sort()).toEqual(
      ARCHIVOS.filter((ruta) => ruta !== 'manifiesto.json'),
    );
    expect(MANIFIESTO.totales.archivos).toBe(MANIFIESTO.archivos.length);
    expect(MANIFIESTO.totales.snapshots).toBe(SNAPSHOTS.length);
    for (const entrada of MANIFIESTO.archivos) {
      const datos = readFileSync(`${CARPETA}${entrada.ruta}`);
      expect(datos.length, entrada.ruta).toBe(entrada.bytes);
      expect(createHash('sha256').update(datos).digest('hex'), entrada.ruta).toBe(entrada.sha256);
      if (entrada.tipo === 'snapshot') {
        const documento = JSON.parse(datos.toString('utf-8')) as { generado: { hash: string } };
        expect(documento.generado.hash, entrada.ruta).toBe(entrada.hash_snapshot);
      }
    }
  });

  it('no incluye archivos en CRLF', () => {
    for (const ruta of ARCHIVOS) expect(readFileSync(`${CARPETA}${ruta}`, 'utf-8').includes('\r'), ruta).toBe(false);
  });
});
