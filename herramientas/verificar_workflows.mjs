#!/usr/bin/env node
/**
 * Verificación de los workflows de GitHub Actions (change 13, decisión 14).
 *
 * Analiza cada `.yml`/`.yaml` de una carpeta (por omisión `.github/workflows`) y falla si:
 *
 *   - falta el bloque `permissions` (en el workflow o en cada uno de sus jobs) o es `write-all`;
 *   - se usa el disparador `pull_request_target` (correría con secretos sobre código de forks);
 *   - una acción (`uses:`) no está fijada por un hash de commit de 40 caracteres hexadecimales, o el
 *     hash no lleva el tag como comentario (`uses: actions/checkout@<hash> # v4.4.0`). Las acciones
 *     locales (`./…`) se admiten; las imágenes `docker://` se fijan con `@sha256:<64 hex>`;
 *   - un paso imprime variables sensibles: `echo`/`printf`/`cat`… de un secreto o de una variable de
 *     entorno con nombre sensible, `printenv`/`env`/`set -x`/`curl -v`, `::add-mask::` aparte.
 *
 * Uso: `node herramientas/verificar_workflows.mjs [carpeta]`
 * Código de salida: 0 correcto, 1 hallazgos, 2 error de uso.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isMap, isScalar, isSeq, LineCounter, parseDocument } from 'yaml';

const RAIZ = resolve(fileURLToPath(new URL('..', import.meta.url)));

/** Nombres de variables de entorno que se consideran sensibles. */
const RE_NOMBRE_SENSIBLE = /(SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE|CLAVE|_KEY|KEY_|DB_URL|SUPABASE_URL|ANON|RECIPIENT)/i;
/** Comandos que escriben en el registro, en el resumen del job o en un anotación. */
const RE_IMPRIME = /(?:^|[\s;&|(`])(?:echo|printf|cat|tee|print|Write-Host|Write-Output)\b|::(?:notice|warning|error|debug)|GITHUB_STEP_SUMMARY/;
const RE_VOLCADO_ENTORNO = /(?:^|[\s;&|(])(?:printenv|env|export\s+-p|declare\s+-x)\s*(?:$|[|;&>])/;
const RE_TRAZA = /(?:^|[\s;&|(])set\s+(?:-[a-z]*x[a-z]*|-o\s+xtrace)\b/;
const RE_CURL_VERBOSO = /\bcurl\b[^\n]*\s(?:-v|-vv|--verbose|-i|--include)\b/;

function valorDe(nodo) {
  return isScalar(nodo) ? nodo.value : undefined;
}

function parejas(nodo) {
  return isMap(nodo) ? nodo.items : [];
}

function buscar(nodo, clave) {
  return parejas(nodo).find((p) => valorDe(p.key) === clave);
}

/** Las claves de `env` de un nodo que valen un secreto o tienen nombre sensible. */
function variablesSensibles(nodoEnv) {
  const nombres = new Set();
  for (const p of parejas(nodoEnv)) {
    const nombre = String(valorDe(p.key) ?? '');
    const valor = isScalar(p.value) ? String(p.value.value ?? '') : '';
    if (RE_NOMBRE_SENSIBLE.test(nombre) || /\bsecrets\./.test(valor)) nombres.add(nombre);
  }
  return nombres;
}

function escapar(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Analiza el texto de un workflow. Devuelve la lista de hallazgos `{ linea, regla, detalle }`. */
export function analizarWorkflow(texto) {
  const hallazgos = [];
  const contador = new LineCounter();
  const doc = parseDocument(texto, { lineCounter: contador });
  const linea = (nodo) => contador.linePos(nodo?.range?.[0] ?? 0).line;
  const agregar = (nodo, regla, detalle) => hallazgos.push({ linea: linea(nodo), regla, detalle });

  if (doc.errors.length > 0) {
    hallazgos.push({ linea: doc.errors[0].linePos?.[0].line ?? 1, regla: 'yaml-invalido', detalle: doc.errors[0].message.split('\n')[0] });
    return hallazgos;
  }
  const raiz = doc.contents;
  if (!isMap(raiz)) {
    hallazgos.push({ linea: 1, regla: 'yaml-invalido', detalle: 'el workflow no es un mapa YAML' });
    return hallazgos;
  }

  // --- disparadores ---
  const parOn = buscar(raiz, 'on') ?? buscar(raiz, true);
  const disparadores = [];
  if (parOn !== undefined) {
    const v = parOn.value;
    if (isScalar(v)) disparadores.push([String(v.value), v]);
    else if (isSeq(v)) for (const i of v.items) disparadores.push([String(valorDe(i)), i]);
    else for (const p of parejas(v)) disparadores.push([String(valorDe(p.key)), p.key]);
  }
  for (const [nombre, nodo] of disparadores) {
    if (nombre === 'pull_request_target') {
      agregar(nodo, 'pull_request_target', 'pull_request_target corre con secretos sobre código de forks: usar pull_request o workflow_run');
    }
  }

  // --- permisos ---
  const parPermisos = buscar(raiz, 'permissions');
  const parJobs = buscar(raiz, 'jobs');
  const jobs = parejas(parJobs?.value);
  const permisosFaltantes = jobs.filter((j) => buscar(j.value, 'permissions') === undefined);
  if (parPermisos === undefined && (jobs.length === 0 || permisosFaltantes.length > 0)) {
    const donde = permisosFaltantes.length > 0 ? ` (jobs sin permisos: ${permisosFaltantes.map((j) => String(valorDe(j.key))).join(', ')})` : '';
    agregar(raiz, 'sin-permissions', `falta el bloque permissions en el workflow o en cada job${donde}`);
  }
  const bloquesPermisos = [parPermisos, ...jobs.map((j) => buscar(j.value, 'permissions'))].filter((p) => p !== undefined);
  for (const p of bloquesPermisos) {
    if (valorDe(p.value) === 'write-all') agregar(p.key, 'permissions-write-all', 'permissions: write-all concede demasiado: listar solo lo necesario');
  }

  // --- acciones, variables y pasos ---
  const sensiblesGlobales = variablesSensibles(buscar(raiz, 'env')?.value);
  for (const job of jobs) {
    const sensiblesJob = new Set([...sensiblesGlobales, ...variablesSensibles(buscar(job.value, 'env')?.value)]);
    const usoJob = buscar(job.value, 'uses');
    if (usoJob !== undefined) revisarUso(usoJob.value, agregar);
    const pasos = buscar(job.value, 'steps')?.value;
    if (!isSeq(pasos)) continue;
    for (const paso of pasos.items) {
      const uso = buscar(paso, 'uses');
      if (uso !== undefined) revisarUso(uso.value, agregar);
      const sensibles = new Set([...sensiblesJob, ...variablesSensibles(buscar(paso, 'env')?.value)]);
      const ejecutar = buscar(paso, 'run')?.value;
      if (isScalar(ejecutar) && typeof ejecutar.value === 'string') {
        revisarScript(ejecutar, sensibles, agregar, contador);
      }
    }
  }
  return hallazgos.sort((a, b) => a.linea - b.linea);
}

function revisarUso(nodo, agregar) {
  const valor = String(valorDe(nodo) ?? '');
  if (valor.startsWith('./')) return;
  if (valor.startsWith('docker://')) {
    if (!/@sha256:[0-9a-f]{64}$/.test(valor)) agregar(nodo, 'accion-sin-fijar', `la imagen ${valor} no está fijada por digest sha256`);
    return;
  }
  if (!/@[0-9a-f]{40}$/.test(valor)) {
    agregar(nodo, 'accion-sin-fijar', `la acción ${valor} no está fijada por un hash de commit de 40 caracteres`);
    return;
  }
  if (!/^\s*v?\d+(?:\.\d+)*\S*/.test(nodo.comment ?? '')) {
    agregar(nodo, 'accion-sin-tag', `la acción ${valor.split('@')[0]} está fijada por hash pero sin el tag como comentario (# vX.Y.Z)`);
  }
}

function revisarScript(nodo, sensibles, agregar, contador) {
  const lineas = nodo.value.split('\n');
  // Línea (del archivo) donde empieza el contenido del script: un bloque `|` empieza en la siguiente.
  const base = contador.linePos(nodo.range[0]).line + (nodo.type === 'BLOCK_LITERAL' || nodo.type === 'BLOCK_FOLDED' ? 1 : 0);
  lineas.forEach((original, i) => {
    const texto = original.trim();
    if (texto === '' || texto.startsWith('#') || texto.includes('::add-mask::')) return;
    const informar = (regla, detalle) => agregar({ range: [nodoOffset(contador, base + i)] }, regla, detalle);
    if (RE_VOLCADO_ENTORNO.test(texto)) informar('imprime-entorno', 'vuelca todas las variables de entorno al registro');
    if (RE_TRAZA.test(texto)) informar('traza-de-comandos', 'set -x imprime cada comando con sus variables expandidas');
    if (RE_CURL_VERBOSO.test(texto)) informar('curl-verboso', 'curl -v/-i imprime las cabeceras (incluida la clave)');
    if (RE_IMPRIME.test(texto)) {
      if (/\$\{\{\s*secrets\./.test(texto)) informar('imprime-secreto', 'imprime un secreto de GitHub');
      // Las pruebas `[ -z "$X" ]` solo miran si la variable está vacía: no la imprimen.
      const sinPruebas = texto.replace(/\[\[?[^\]]*\]\]?/g, ' ');
      for (const nombre of sensibles) {
        const ref = new RegExp(`\\$\\{?${escapar(nombre)}\\b|\\$\\{\\{\\s*env\\.${escapar(nombre)}\\s*\\}\\}|\\$env:${escapar(nombre)}\\b`, 'i');
        if (ref.test(sinPruebas)) informar('imprime-variable-sensible', `imprime la variable sensible ${nombre}`);
      }
    }
  });
}

/** Desplazamiento de un número de línea (desde 1) para reutilizar `linePos`. */
function nodoOffset(contador, numero) {
  return contador.lineStarts[numero - 1] ?? 0;
}

function archivosYaml(carpeta) {
  return readdirSync(carpeta)
    .filter((n) => /\.ya?ml$/i.test(n))
    .sort();
}

function principal(argumentos) {
  const carpeta = resolve(argumentos[0] ?? join(RAIZ, '.github', 'workflows'));
  if (!existsSync(carpeta) || !statSync(carpeta).isDirectory()) {
    console.error(`No existe la carpeta de workflows: ${relative(process.cwd(), carpeta) || carpeta}`);
    return 2;
  }
  const nombres = archivosYaml(carpeta);
  if (nombres.length === 0) {
    console.error('No hay workflows (.yml o .yaml) para verificar.');
    return 2;
  }
  let total = 0;
  for (const nombre of nombres) {
    const hallazgos = analizarWorkflow(readFileSync(join(carpeta, nombre), 'utf8'));
    for (const h of hallazgos) console.error(`${relative(process.cwd(), join(carpeta, nombre)).split('\\').join('/')}:${String(h.linea)}: [${h.regla}] ${h.detalle}`);
    total += hallazgos.length;
  }
  if (total > 0) {
    console.error(`\nverificar_workflows: ${String(total)} hallazgo(s) en ${String(nombres.length)} workflow(s).`);
    return 1;
  }
  console.log(`verificar_workflows: ${String(nombres.length)} workflow(s) correctos (${nombres.join(', ')}).`);
  return 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = principal(process.argv.slice(2));
}
