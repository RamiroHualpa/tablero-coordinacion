#!/usr/bin/env node
/**
 * Guardia del artefacto publicable (change 13, decisión 4).
 *
 * Recorre una carpeta de compilación (por omisión `app/dist`) y falla si encuentra algo que no debe
 * publicarse en un sitio público:
 *
 *   - la cadena `service_role`;
 *   - un JWT (tres segmentos base64url) cuyo payload tenga `role` distinto de `anon`;
 *   - una clave secreta de Supabase con el formato nuevo (`sb_secret_…`);
 *   - un correo cuyo dominio no sea `example.*`;
 *   - un archivo `.env`, un directorio `salidas/` o un mapa de fuentes (`.map`) con rutas absolutas locales.
 *
 * Es la última red contra el error más grave: publicar la clave de servicio. Nunca imprime el valor
 * encontrado completo: muestra una versión enmascarada.
 *
 * Uso: `node herramientas/verificar_build.mjs [carpeta]`
 * Código de salida: 0 limpio, 1 hallazgos, 2 error de uso (la carpeta no existe).
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(fileURLToPath(new URL('..', import.meta.url)));
const LIMITE_BYTES = 30_000_000;

/** Tres segmentos base64url; el encabezado y el payload de un JWT empiezan con `eyJ` (`{"`). */
const RE_JWT = /eyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{0,}/g;
const RE_CORREO = /[A-Za-z0-9][A-Za-z0-9._%+-]*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}/g;
/** Rutas absolutas locales: unidad de Windows, /home/, /Users/, /runner/ o file:///. */
const RE_RUTA_LOCAL = /(?:^|[\s"'(=])(?:[A-Za-z]:[\\/]|\/(?:home|Users|runner|root)\/|file:\/\/\/)/;

/** Enmascara un valor para el informe: nunca se imprime completo. */
export function enmascarar(valor) {
  if (valor.length <= 8) return '***';
  return `${valor.slice(0, 4)}…(${String(valor.length)} caracteres)`;
}

/** Decodifica el payload de un JWT; devuelve `null` si no es JSON. */
export function payloadDeJwt(jwt) {
  const partes = jwt.split('.');
  if (partes.length < 2) return null;
  try {
    const texto = Buffer.from(partes[1], 'base64url').toString('utf8');
    const valor = JSON.parse(texto);
    return typeof valor === 'object' && valor !== null ? valor : null;
  } catch {
    return null;
  }
}

/** `true` si el dominio es `example.*` (o su subdominio): example.edu, example.com, aula.example.org. */
export function dominioPermitido(dominio) {
  const etiquetas = dominio.toLowerCase().split('.');
  return etiquetas.at(-1) === 'example' || etiquetas.at(-2) === 'example';
}

function numeroDeLinea(texto, indice) {
  let n = 1;
  for (let i = texto.indexOf('\n'); i !== -1 && i < indice; i = texto.indexOf('\n', i + 1)) n += 1;
  return n;
}

function* recorrer(carpeta) {
  for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, entrada.name);
    if (entrada.isDirectory()) yield* recorrer(ruta);
    else if (entrada.isFile()) yield ruta;
  }
}

function esBinario(buffer) {
  return buffer.subarray(0, 4096).includes(0);
}

function analizarMapa(texto, hallazgos, archivo) {
  try {
    const mapa = JSON.parse(texto);
    const fuentes = Array.isArray(mapa.sources) ? mapa.sources : [];
    for (const fuente of fuentes) {
      if (typeof fuente === 'string' && (RE_RUTA_LOCAL.test(` ${fuente}`) || /^[A-Za-z]:[\\/]/.test(fuente) || fuente.startsWith('/'))) {
        hallazgos.push({ archivo, linea: 1, regla: 'mapa-con-ruta-local', detalle: `fuente absoluta: ${enmascarar(fuente)}` });
        return;
      }
    }
  } catch {
    hallazgos.push({ archivo, linea: 1, regla: 'mapa-ilegible', detalle: 'no se pudo leer el mapa de fuentes como JSON' });
  }
}

/**
 * Analiza una carpeta. Devuelve `{ archivos, hallazgos }`; cada hallazgo es
 * `{ archivo, linea, regla, detalle }` (con la ruta relativa a la carpeta).
 */
export function verificarBuild(carpeta) {
  const hallazgos = [];
  let archivos = 0;
  for (const ruta of recorrer(carpeta)) {
    archivos += 1;
    const rel = relative(carpeta, ruta).split(sep).join('/');
    const nombre = basename(ruta);
    if (nombre === '.env' || nombre.startsWith('.env.')) {
      hallazgos.push({ archivo: rel, linea: 0, regla: 'archivo-env', detalle: 'un archivo .env no debe publicarse' });
      continue;
    }
    if (rel.split('/').includes('salidas')) {
      hallazgos.push({ archivo: rel, linea: 0, regla: 'carpeta-salidas', detalle: 'salidas/ contiene datos locales' });
      continue;
    }
    if (statSync(ruta).size > LIMITE_BYTES) continue;
    const buffer = readFileSync(ruta);
    if (esBinario(buffer)) continue;
    const texto = buffer.toString('utf8');

    if (nombre.endsWith('.map')) analizarMapa(texto, hallazgos, rel);

    for (const m of texto.matchAll(/service_role/gi)) {
      hallazgos.push({
        archivo: rel,
        linea: numeroDeLinea(texto, m.index),
        regla: 'service_role',
        detalle: 'aparece la cadena service_role (¿se publicó la clave de servicio?)',
      });
      break;
    }
    // Formato nuevo de claves de Supabase: la secreta empieza con `sb_secret_` (la pública, `sb_publishable_`).
    for (const m of texto.matchAll(/sb_secret_[A-Za-z0-9_-]{8,}/g)) {
      hallazgos.push({
        archivo: rel,
        linea: numeroDeLinea(texto, m.index),
        regla: 'clave-secreta',
        detalle: `clave secreta de Supabase (sb_secret_…): ${enmascarar(m[0])}`,
      });
      break;
    }
    for (const m of texto.matchAll(RE_JWT)) {
      const payload = payloadDeJwt(m[0]);
      if (payload === null) continue;
      if (payload.role !== 'anon') {
        const rol = typeof payload.role === 'string' ? payload.role : 'sin rol';
        hallazgos.push({
          archivo: rel,
          linea: numeroDeLinea(texto, m.index),
          regla: 'jwt-no-anon',
          detalle: `JWT con rol «${rol}» (solo se admite anon): ${enmascarar(m[0])}`,
        });
      }
    }
    for (const m of texto.matchAll(RE_CORREO)) {
      const dominio = m[0].slice(m[0].lastIndexOf('@') + 1);
      if (!dominioPermitido(dominio)) {
        hallazgos.push({
          archivo: rel,
          linea: numeroDeLinea(texto, m.index),
          regla: 'correo-real',
          detalle: `correo fuera de example.*: ${enmascarar(m[0])}`,
        });
      }
    }
  }
  return { archivos, hallazgos };
}

function principal(argumentos) {
  const carpeta = resolve(argumentos[0] ?? join(RAIZ, 'app', 'dist'));
  if (!existsSync(carpeta) || !statSync(carpeta).isDirectory()) {
    console.error(`No existe la carpeta de compilación: ${relative(process.cwd(), carpeta) || carpeta}`);
    return 2;
  }
  const { archivos, hallazgos } = verificarBuild(carpeta);
  if (hallazgos.length > 0) {
    for (const h of hallazgos) console.error(`${h.archivo}:${String(h.linea)}: [${h.regla}] ${h.detalle}`);
    console.error(`\nverificar_build: ${String(hallazgos.length)} hallazgo(s) en ${String(archivos)} archivo(s). NO PUBLICAR.`);
    return 1;
  }
  console.log(`verificar_build: ${String(archivos)} archivo(s) revisados, sin hallazgos.`);
  return 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = principal(process.argv.slice(2));
}
