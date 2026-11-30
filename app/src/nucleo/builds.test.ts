// @vitest-environment node
/**
 * Compila de verdad el build real y el build demo y comprueba lo que el diseño promete: el demo no incluye
 * supabase-js, el real no incluye el seed, y el demo usa almacenamientos con prefijo `demo-`.
 */

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const RAIZ = resolve(import.meta.dirname, '../..');
const base = mkdtempSync(join(tmpdir(), 'tablero-build-'));

interface Compilado {
  carpeta: string;
  js: string;
  archivos: { nombre: string; bytes: number }[];
  html: string;
}

function leer(carpeta: string): Compilado {
  const assets = join(carpeta, 'assets');
  const archivos = readdirSync(assets).map((nombre) => ({ nombre, bytes: statSync(join(assets, nombre)).size }));
  const js = archivos
    .filter((a) => a.nombre.endsWith('.js'))
    .map((a) => readFileSync(join(assets, a.nombre), 'utf8'))
    .join('\n');
  return { carpeta, js, archivos, html: readFileSync(join(carpeta, 'index.html'), 'utf8') };
}

async function compilar(mode: string, nombre: string): Promise<Compilado> {
  const outDir = join(base, nombre);
  await build({
    root: RAIZ,
    mode,
    configFile: resolve(RAIZ, 'vite.config.ts'),
    logLevel: 'silent',
    build: { outDir, emptyOutDir: true },
  });
  return leer(outDir);
}

let real: Compilado;
let demo: Compilado;

beforeAll(async () => {
  // El build real necesita las variables de Supabase: sin ellas el compilador sabe que el cliente nunca se
  // usa y lo descarta. Los valores son ficticios (no se conecta a nada).
  process.env.VITE_SUPABASE_URL = 'https://proyecto-de-prueba.example.edu';
  process.env.VITE_SUPABASE_ANON_KEY = 'clave-anon-de-prueba';
  try {
    real = await compilar('production', 'real');
    demo = await compilar('demo', 'demo');
  } finally {
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.VITE_SUPABASE_ANON_KEY;
  }
}, 300_000);

afterAll(() => {
  rmSync(base, { recursive: true, force: true });
});

const MARCAS_SUPABASE = ['AuthApiError', 'signInWithPassword', 'exchangeCodeForSession', '@supabase/'];
const MARCAS_SEED = ['generador-sintetico', 'Fontevar', '@example.edu', 'coord.tup'];

describe('builds real y demo', () => {
  it('el build real incluye supabase-js y no incluye el seed ni el cliente demo', () => {
    for (const marca of MARCAS_SUPABASE) expect(real.js, marca).toContain(marca);
    for (const marca of MARCAS_SEED) expect(real.js, marca).not.toContain(marca);
    expect(real.archivos.some((a) => a.nombre.includes('seed'))).toBe(false);
  });

  it('el build demo no incluye supabase-js y sí el seed como chunk aparte', () => {
    for (const marca of MARCAS_SUPABASE) expect(demo.js, marca).not.toContain(marca);
    expect(demo.js).toContain('generador-sintetico');
    expect(demo.js).toContain('Modo demostración');
  });

  it('el demo guarda con el prefijo demo- y el real sin prefijo', () => {
    expect(demo.js).toContain('tablero-esquema-de-color');
    expect(demo.js).toContain('demo-');
    expect(real.js).not.toContain('"demo-"');
  });

  it('el HTML usa rutas relativas (se puede publicar bajo /demo/ sin recompilar)', () => {
    expect(demo.html).toMatch(/src="\.\/assets\//);
    expect(real.html).toMatch(/src="\.\/assets\//);
  });

  it('el código se divide: el chunk inicial no trae ECharts ni el seed', () => {
    const index = (c: Compilado) => c.archivos.find((a) => a.nombre.startsWith('index-') && a.nombre.endsWith('.js'));
    expect(index(real)?.bytes ?? 0).toBeGreaterThan(0);
    const textoIndex = (c: Compilado) => readFileSync(join(c.carpeta, 'assets', index(c)?.nombre ?? ''), 'utf8');
    expect(textoIndex(real)).not.toContain('ECharts');
    expect(textoIndex(demo)).not.toContain('generador-sintetico');
  });
});
