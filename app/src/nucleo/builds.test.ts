// @vitest-environment node
/**
 * Compila de verdad el build real y el build demo y comprueba lo que el diseño promete: el demo no incluye
 * supabase-js, el real no incluye el seed, y el demo usa almacenamientos con prefijo `demo-`. También
 * comprueba la política de contenido (CSP) y el `referrer` del `index.html` y pasa la guardia del artefacto
 * (`herramientas/verificar_build.mjs`) sobre los dos resultados (change 13).
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const RAIZ = resolve(import.meta.dirname, '../..');
const VERIFICAR_BUILD = resolve(RAIZ, '../herramientas/verificar_build.mjs');
const URL_SUPABASE_DE_PRUEBA = 'https://proyecto-de-prueba.example.edu';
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
let realConBase: Compilado;

beforeAll(async () => {
  // El build real necesita las variables de Supabase: sin ellas el compilador sabe que el cliente nunca se
  // usa y lo descarta. Los valores son ficticios (no se conecta a nada).
  process.env.VITE_SUPABASE_URL = URL_SUPABASE_DE_PRUEBA;
  process.env.VITE_SUPABASE_ANON_KEY = 'clave-anon-de-prueba';
  try {
    real = await compilar('production', 'real');
    demo = await compilar('demo', 'demo');
    // El build que publica pages.yml: con la base del sitio (el real) bajo /tablero-coordinacion/.
    process.env.VITE_BASE = '/tablero-coordinacion/';
    realConBase = await compilar('production', 'real-base');
  } finally {
    delete process.env.VITE_SUPABASE_URL;
    delete process.env.VITE_SUPABASE_ANON_KEY;
    delete process.env.VITE_BASE;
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

/** Valor del `content` de un `<meta>` identificado por un atributo (`http-equiv` o `name`). */
function meta(html: string, atributo: 'http-equiv' | 'name', valor: string): string | undefined {
  const etiqueta = new RegExp(String.raw`<meta\s+${atributo}="${valor}"\s+content="([^"]*)"`, 'i').exec(html);
  return etiqueta?.[1];
}

/** Directivas de una política: `{ 'connect-src': ["'self'", 'https://…'] }`. */
function directivas(politica: string): Record<string, string[]> {
  return Object.fromEntries(
    politica.split(';').map((d) => {
      const [nombre = '', ...valores] = d.trim().split(/\s+/);
      return [nombre, valores];
    }),
  );
}

describe('política de contenido y referrer (change 13)', () => {
  it('el build real limita scripts a self y conexiones a self y al origen de Supabase', () => {
    const politica = meta(real.html, 'http-equiv', 'Content-Security-Policy');
    expect(politica).toBeDefined();
    const d = directivas(politica ?? '');
    expect(d['default-src']).toEqual(["'self'"]);
    expect(d['script-src']).toEqual(["'self'"]);
    expect(d['connect-src']).toEqual(["'self'", URL_SUPABASE_DE_PRUEBA]);
    expect(d['img-src']).toEqual(["'self'", 'data:']);
    expect(d['style-src']).toEqual(["'self'", "'unsafe-inline'"]);
    expect(d['object-src']).toEqual(["'none'"]);
    expect(d['base-uri']).toEqual(["'self'"]);
  });

  it('ninguna directiva permite eval, scripts en línea ni comodines', () => {
    for (const compilado of [real, demo, realConBase]) {
      const politica = meta(compilado.html, 'http-equiv', 'Content-Security-Policy') ?? '';
      expect(politica).not.toContain('unsafe-eval');
      expect(politica).not.toMatch(/(^|;)\s*script-src[^;]*unsafe-inline/);
      expect(politica).not.toMatch(/\s\*(\s|;|$)/);
      expect(politica).not.toContain('http:');
    }
  });

  it('el código no compila esquemas JSON en el navegador (ajv.compile usa new Function, que la política bloquea)', () => {
    // Marcas del compilador de ajv: los validadores tienen que llegar precompilados (`src/validadores/`).
    for (const compilado of [real, demo]) {
      expect(compilado.js).not.toContain('Error compiling schema');
      expect(compilado.js).not.toContain('strict mode: unknown keyword');
    }
  });

  it('el demo no permite ninguna conexión externa y su HTML no menciona la URL de Supabase', () => {
    const d = directivas(meta(demo.html, 'http-equiv', 'Content-Security-Policy') ?? '');
    expect(d['connect-src']).toEqual(["'self'"]);
    expect(d['script-src']).toEqual(["'self'"]);
    expect(demo.html).not.toContain(URL_SUPABASE_DE_PRUEBA);
    expect(demo.js).not.toContain(URL_SUPABASE_DE_PRUEBA);
  });

  it('los dos HTML piden no enviar referrer', () => {
    for (const compilado of [real, demo]) expect(meta(compilado.html, 'name', 'referrer')).toBe('no-referrer');
  });

  it('la política va después de la codificación y antes de los scripts', () => {
    for (const compilado of [real, demo]) {
      const charset = compilado.html.search(/<meta\s+charset/i);
      const csp = compilado.html.search(/Content-Security-Policy/);
      const primerScript = compilado.html.search(/<script/i);
      expect(charset).toBeGreaterThanOrEqual(0);
      expect(csp).toBeGreaterThan(charset);
      expect(csp).toBeLessThan(primerScript);
      expect(csp).toBeLessThan(1024);
    }
  });

  it('el HTML no tiene scripts en línea (la política los bloquearía)', () => {
    for (const compilado of [real, demo]) {
      for (const script of compilado.html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        expect(script[1], 'todo script lleva src').toMatch(/\ssrc="/);
        expect(script[2]?.trim()).toBe('');
      }
    }
  });
});

describe('base del sitio publicado (change 13)', () => {
  it('con VITE_BASE todas las referencias a scripts y estilos llevan el prefijo del sitio', () => {
    const referencias = [...realConBase.html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1] ?? '');
    const locales = referencias.filter((r) => /\.(js|css)$/.test(r));
    expect(locales.length).toBeGreaterThan(0);
    for (const ruta of locales) expect(ruta).toMatch(/^\/tablero-coordinacion\/assets\//);
  });
});

describe('guardia del artefacto sobre los builds (change 13)', () => {
  it.each([
    ['real', () => real],
    ['demo', () => demo],
    ['real con base', () => realConBase],
  ] as const)('verificar_build.mjs no encuentra nada en el build %s', (_nombre, compilado) => {
    const salida = execFileSync(process.execPath, [VERIFICAR_BUILD, compilado().carpeta], { encoding: 'utf8' });
    expect(salida).toContain('sin hallazgos');
  });
});
