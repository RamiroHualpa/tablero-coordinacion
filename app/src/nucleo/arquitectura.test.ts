// @vitest-environment node
/** Pruebas de arquitectura: recorren el código fuente de `app/src` y fallan ante lo que el diseño prohíbe. */

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const RAIZ = resolve(import.meta.dirname, '..');

function archivos(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : archivos(ruta);
    return /\.(ts|tsx)$/.test(e.name) ? [ruta] : [];
  });
}

const TODOS = archivos(RAIZ);
const DE_PRODUCCION = TODOS.filter((a) => !/\.test\.tsx?$/.test(a) && !a.includes(join('src', 'pruebas')));
const rel = (a: string): string => relative(RAIZ, a).replaceAll('\\', '/');
const texto = (a: string): string => readFileSync(a, 'utf8');
/** Código sin comentarios: las advertencias («nunca signUp») pueden nombrar lo prohibido. */
const codigo = (a: string): string =>
  texto(a)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

describe('arquitectura del tablero', () => {
  it('nadie importa @supabase/supabase-js fuera de app/src/datos/', () => {
    const infractores = TODOS.filter((a) => /from\s+['"]@supabase\//.test(texto(a)) || /import\(\s*['"]@supabase\//.test(texto(a)))
      .map(rel)
      .filter((r) => !r.startsWith('datos/'));
    expect(infractores).toEqual([]);
  });

  it('dentro de datos/ solo el adaptador importa supabase-js', () => {
    const importan = TODOS.filter((a) => /from\s+['"]@supabase\//.test(texto(a))).map(rel);
    expect(importan).toEqual(['datos/cliente-supabase.ts']);
  });

  it('no hay llamadas ni pantallas de registro (signUp)', () => {
    const infractores = DE_PRODUCCION.filter((a) => /\bsignUp\b/.test(codigo(a))).map(rel);
    expect(infractores).toEqual([]);
  });

  it('la clave service_role no aparece en el código de la aplicación', () => {
    const infractores = DE_PRODUCCION.filter((a) => /service_role/i.test(codigo(a))).map(rel);
    expect(infractores).toEqual([]);
  });

  it('no se guardan datos de alumnos en localStorage ni se registran en consola', () => {
    const infractores = DE_PRODUCCION.filter((a) => rel(a).startsWith('datos/'))
      .filter((a) => /localStorage|sessionStorage|console\.(log|info|debug|warn|error)/.test(texto(a)))
      .map(rel);
    expect(infractores).toEqual([]);
  });

  it('no hay rutas de registro en la aplicación', () => {
    const rutas = DE_PRODUCCION.filter((a) => /path=["']\/(registro|registrarse|signup)/i.test(texto(a))).map(rel);
    expect(rutas).toEqual([]);
  });

  it('la aplicación no tiene columnas de posición ni puntaje de personas en las vistas del núcleo', () => {
    const infractores = DE_PRODUCCION.filter((a) => rel(a).startsWith('nucleo/'))
      .filter((a) => /ranking|puntaje|posicion/i.test(texto(a)))
      .map(rel);
    expect(infractores).toEqual([]);
  });
});
