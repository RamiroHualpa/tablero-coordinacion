import { readFileSync } from 'node:fs';

import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const paquete = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

/**
 * Origen de la URL de Supabase para la política de contenido. Sin URL (por ejemplo en el build que corre
 * el CI para comprobar que compila) devuelve `undefined`: la política queda solo con `'self'`. Una URL que
 * no es `https:` (o `http:` a localhost) es un error de configuración y corta el build, así una variable
 * mal cargada nunca termina dentro de la política.
 */
function origenDeSupabase(url: string | undefined): string | undefined {
  if (url === undefined || url.trim() === '') return undefined;
  let origen: URL;
  try {
    origen = new URL(url.trim());
  } catch {
    throw new Error('VITE_SUPABASE_URL no es una URL válida (se espera https://<proyecto>.supabase.co)');
  }
  const local = origen.hostname === 'localhost' || origen.hostname === '127.0.0.1';
  if (origen.protocol !== 'https:' && !(local && origen.protocol === 'http:')) {
    throw new Error('VITE_SUPABASE_URL debe empezar con https://');
  }
  return origen.origin;
}

/**
 * Política de seguridad de contenido del `index.html` (change 13, decisión 5). GitHub Pages no permite
 * cabeceras propias, así que va en un `<meta>`; `frame-ancestors` no se puede fijar por `<meta>`. Mantine
 * escribe estilos en línea (`style-src 'unsafe-inline'`); los scripts son solo del propio sitio. El demo no
 * permite ninguna conexión externa. Se genera en cada build a partir de la variable, nunca a mano.
 */
function politicaDeContenido(esDemo: boolean, urlSupabase: string | undefined): string {
  const origen = esDemo ? undefined : origenDeSupabase(urlSupabase);
  const conexiones = ["'self'", ...(origen === undefined ? [] : [origen])];
  return [
    "default-src 'self'",
    "script-src 'self'",
    `connect-src ${conexiones.join(' ')}`,
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

/** Inyecta la CSP y el `referrer` en el `index.html`; solo en `build` (el servidor de desarrollo usa scripts en línea). */
function politicaEnHtml(esDemo: boolean, urlSupabase: string | undefined): Plugin {
  return {
    name: 'tablero:politica-de-contenido',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const meta = [
          `<meta http-equiv="Content-Security-Policy" content="${politicaDeContenido(esDemo, urlSupabase)}" />`,
          '<meta name="referrer" content="no-referrer" />',
        ].join('\n    ');
        // Después de la codificación (debe ir en los primeros 1024 bytes) y antes de cualquier script.
        const conCodificacion = html.replace(/(<meta\s+charset=[^>]*>)/i, (m) => `${m}\n    ${meta}`);
        return conCodificacion === html ? html.replace(/<head>/i, (m) => `${m}\n    ${meta}`) : conCodificacion;
      },
    },
  };
}

// `base: './'` mantiene relativas las URL de la compilación: el tablero se sirve bajo
// https://<usuario>.github.io/tablero-coordinacion/ (real) o bajo /demo/ (demostración) sin fijar la
// ruta. `VITE_BASE` permite fijarla (por ejemplo `/tablero-coordinacion/demo/`).
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // El modo demo se decide al compilar: `--mode demo` o `VITE_MODO=demo`. Al fijarlo como constante, el
  // import dinámico de la rama contraria desaparece del bundle (el real no trae el seed y el demo no
  // trae supabase-js). En las pruebas no se fija para poder simularlo con `vi.stubEnv`.
  const esDemo = mode === 'demo' || (env.VITE_MODO ?? process.env.VITE_MODO) === 'demo';
  return {
    base: process.env.VITE_BASE ?? env.VITE_BASE ?? './',
    plugins: [react(), politicaEnHtml(esDemo, env.VITE_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL)],
    define: {
      __VERSION_APP__: JSON.stringify(paquete.version),
      // También en `vite --mode demo` (script `dev:demo`); las pruebas corren con mode `test` y no lo fijan.
      ...(command === 'build' || esDemo ? { 'import.meta.env.VITE_MODO': JSON.stringify(esDemo ? 'demo' : '') } : {}),
    },
    build: {
      chunkSizeWarningLimit: 1200,
    },
    test: {
      environment: 'jsdom',
      globals: false,
      setupFiles: ['./src/pruebas/preparar.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      // Las pruebas de vistas montan la aplicación con el seed demo: con toda la suite en paralelo una
      // prueba puede tardar varios segundos sin que haya un error (la espera de `findBy` sube en preparar.ts).
      testTimeout: 30_000,
      // Con un worker por núcleo, las ~65 pruebas con jsdom saturan la máquina y las mediciones de
      // rendimiento (evaluador, explorador, simulador) fallan sin que el código sea lento.
      maxWorkers: '50%',
    },
  };
});
