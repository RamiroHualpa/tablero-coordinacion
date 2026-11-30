// Prueba de documentación (change 13, tarea 4.6): ata las guías al código para que no envejezcan en silencio.
//
//   node --test herramientas/pruebas_js/documentacion.test.mjs
//
// Qué comprueba, sobre las cinco guías (guia-supabase, guia-tutor, guia-coordinacion, operacion, seguridad):
//   1. Cada guía declara «Versión del sistema: X.Y.Z» y coincide con la de package.json.
//   2. Cada comando `python -m relevamiento <comando>` citado existe en la skill (skill/src/relevamiento/cli.py y
//      los módulos de comandos que importa), y cada opción `--xxx` escrita en la misma cita existe en ese comando.
//      La guía del tutor debe citar todos los comandos de la skill.
//   3. Cada vista citada existe como `titulo` en app/src/vistas/*/index.ts(x).
//   4. Cada control de la checklist de docs/seguridad.md está marcado automático o manual y cumple su formato.
//   5. Los enlaces relativos a otros .md de las guías apuntan a archivos que existen, y el README enlaza las guías.
//
// ─────────────────────────────────────────────────────────────────────────────────────────────
// CONVENCIÓN PARA CITAR VISTAS (la usa esta prueba; respetala al editar las guías)
//   a) En negrita, justo después de la palabra «vista» o «vistas»:   la vista **Panorama**
//      (se reconoce con la expresión  /[Vv]istas? \*\*Nombre\*\*/ ).
//   b) O en una lista declarada, en un comentario HTML de una sola línea:
//        <!-- vistas: Panorama, Materia, Comisión -->
//   El nombre debe ser exactamente el `titulo` de la vista (con tildes y mayúsculas). Una negrita que no sigue a
//   «vista» (por ejemplo **Ver en contexto**, un botón) no se considera una vista y no se comprueba.
//
// CONVENCIÓN PARA LOS CONTROLES DE docs/seguridad.md
//   Dentro de la sección «## Checklist de controles», cada ítem de lista de primer nivel empieza con
//   `- **[automático]**` o `- **[manual]**`. Todos incluyen «Esperado:». Los automáticos nombran en `código` al menos
//   una ruta del repositorio (script, prueba o workflow) que debe existir. Los manuales incluyen «Responsable:» y
//   «Periodicidad:». Un ítem puede ocupar varias líneas si las siguientes empiezan con sangría.
// ─────────────────────────────────────────────────────────────────────────────────────────────

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leer = (...partes) => readFileSync(join(RAIZ, ...partes), 'utf8');

const GUIAS = ['guia-supabase.md', 'guia-tutor.md', 'guia-coordinacion.md', 'operacion.md', 'seguridad.md'];
const texto = Object.fromEntries(GUIAS.map((nombre) => [nombre, leer('docs', nombre)]));

// Un texto sin bloques de código: los ejemplos de SQL o de terminal no se interpretan como citas.
const sinBloques = (md) => md.replace(/```[\s\S]*?```/g, '');

// ── Skill: comandos y opciones ─────────────────────────────────────────────────────────────
function comandosDeLaSkill() {
  const cli = leer('skill', 'src', 'relevamiento', 'cli.py');
  const importados = /from relevamiento\.comandos import ([^\n]+)/.exec(cli);
  assert.ok(importados, 'cli.py ya no importa los módulos de comandos con «from relevamiento.comandos import …»');
  const comandos = new Map();
  for (const modulo of importados[1].split(',').map((m) => m.trim())) {
    const ruta = join(RAIZ, 'skill', 'src', 'relevamiento', 'comandos', `${modulo}.py`);
    assert.ok(existsSync(ruta), `cli.py importa «${modulo}» pero no existe ${ruta}`);
    const fuente = readFileSync(ruta, 'utf8');
    const nombre = /add_parser\(\s*["']([a-z-]+)["']/.exec(fuente);
    assert.ok(nombre, `${modulo}.py no registra ningún subcomando con add_parser`);
    const opciones = new Set([...fuente.matchAll(/["'](--[a-z][a-z-]*)["']/g)].map((m) => m[1]));
    comandos.set(nombre[1], opciones);
  }
  return comandos;
}

// Devuelve las citas `python -m relevamiento <comando> [opciones]` de un texto (sin bloques de código de otros lenguajes
// pero SÍ con los bloques de terminal, que es donde se escriben los comandos).
export function citasDeComandos(md) {
  const citas = [];
  for (const m of md.matchAll(/python -m relevamiento[ \t]+([^\n`]*)/g)) {
    const resto = m[1].trim();
    const comando = /^([a-z][a-z-]*)/.exec(resto);
    if (!comando) continue; // por ejemplo «--version»: no es un subcomando
    citas.push({ comando: comando[1], opciones: [...resto.matchAll(/(--[a-z][a-z-]*)/g)].map((o) => o[1]) });
  }
  return citas;
}

// ── App: vistas ────────────────────────────────────────────────────────────────────────────
function titulosDeVistas() {
  const carpeta = join(RAIZ, 'app', 'src', 'vistas');
  const titulos = new Set();
  for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
    if (!entrada.isDirectory()) continue;
    for (const archivo of ['index.ts', 'index.tsx']) {
      const ruta = join(carpeta, entrada.name, archivo);
      if (!existsSync(ruta)) continue;
      const m = /titulo:\s*['"]([^'"]+)['"]/.exec(readFileSync(ruta, 'utf8'));
      if (m) titulos.add(m[1]);
    }
  }
  return titulos;
}

export function vistasCitadas(md) {
  const nombres = [];
  for (const m of sinBloques(md).matchAll(/[Vv]istas? \*\*([^*]+)\*\*/g)) nombres.push(m[1].trim());
  for (const m of md.matchAll(/<!--\s*vistas:\s*([^>]*?)\s*-->/g)) {
    nombres.push(...m[1].split(',').map((n) => n.trim()).filter(Boolean));
  }
  return nombres;
}

// ── Seguridad: controles ───────────────────────────────────────────────────────────────────
export function controlesDeSeguridad(md) {
  const inicio = md.search(/^## Checklist de controles\s*$/m);
  if (inicio < 0) return null;
  const resto = md.slice(inicio).split('\n').slice(1);
  const fin = resto.findIndex((linea) => /^## /.test(linea));
  const lineas = fin < 0 ? resto : resto.slice(0, fin);
  const items = [];
  for (const linea of lineas) {
    if (/^- /.test(linea)) items.push(linea);
    else if (/^\s+\S/.test(linea) && items.length > 0) items[items.length - 1] += ` ${linea.trim()}`;
  }
  return items;
}

// Devuelve la lista de problemas de un control (vacía si está bien). `existe` se inyecta para poder probar la regla.
export function problemasDeControl(item, existe) {
  const problemas = [];
  const tipo = /^- \*\*\[(automático|manual)\]\*\*/.exec(item)?.[1];
  if (!tipo) return ['no empieza con «- **[automático]**» ni «- **[manual]**»'];
  if (!/Esperado:/.test(item)) problemas.push('falta «Esperado:» (qué resultado se espera)');
  if (tipo === 'manual') {
    if (!/Responsable:/.test(item)) problemas.push('falta «Responsable:»');
    if (!/Periodicidad:/.test(item)) problemas.push('falta «Periodicidad:»');
  } else {
    const rutas = [...item.matchAll(/`((?:\.github|herramientas|supabase|app|skill|docs)\/[^`\s]+)`/g)].map((m) => m[1]);
    if (rutas.length === 0) problemas.push('un control automático debe nombrar en `código` el script, la prueba o el workflow que lo ejecuta');
    for (const ruta of rutas) if (!existe(ruta)) problemas.push(`la ruta citada no existe en el repositorio: ${ruta}`);
  }
  return problemas;
}

// ═══ Pruebas ═══════════════════════════════════════════════════════════════════════════════

test('cada guía declara la versión del sistema y coincide con package.json', () => {
  const version = JSON.parse(leer('package.json')).version;
  for (const [nombre, md] of Object.entries(texto)) {
    const declarada = /^Versión del sistema:\s*(\d+\.\d+\.\d+)\s*$/m.exec(md);
    assert.ok(declarada, `docs/${nombre} no declara «Versión del sistema: X.Y.Z»`);
    assert.equal(
      declarada[1],
      version,
      `docs/${nombre} dice versión ${declarada[1]} pero package.json es ${version}: revisá la guía y actualizá la línea`,
    );
  }
});

test('los comandos y opciones de la skill citados en las guías existen', () => {
  const comandos = comandosDeLaSkill();
  assert.ok(comandos.size >= 6, 'la skill debería tener al menos seis comandos');
  const rotas = [];
  for (const [nombre, md] of Object.entries(texto)) {
    for (const cita of citasDeComandos(md)) {
      const opcionesValidas = comandos.get(cita.comando);
      if (!opcionesValidas) {
        rotas.push(`docs/${nombre}: el comando «${cita.comando}» no existe en la skill`);
        continue;
      }
      for (const opcion of cita.opciones) {
        if (!opcionesValidas.has(opcion)) rotas.push(`docs/${nombre}: «${cita.comando}» no tiene la opción ${opcion}`);
      }
    }
  }
  assert.deepEqual(rotas, [], `referencias rotas a la skill:\n  ${rotas.join('\n  ')}`);
});

test('la guía del tutor cita todos los comandos de la skill', () => {
  const citados = new Set(citasDeComandos(texto['guia-tutor.md']).map((c) => c.comando));
  const faltan = [...comandosDeLaSkill().keys()].filter((c) => !citados.has(c));
  assert.deepEqual(faltan, [], `docs/guia-tutor.md no explica estos comandos: ${faltan.join(', ')}`);
});

test('las vistas citadas en las guías existen en el menú de la app', () => {
  const titulos = titulosDeVistas();
  assert.ok(titulos.size >= 10, `se esperaban al menos 10 vistas y se encontraron ${titulos.size}`);
  const rotas = [];
  for (const [nombre, md] of Object.entries(texto)) {
    for (const vista of vistasCitadas(md)) {
      if (!titulos.has(vista)) rotas.push(`docs/${nombre}: la vista «${vista}» no existe (títulos: ${[...titulos].join(', ')})`);
    }
  }
  assert.deepEqual(rotas, [], `referencias rotas a vistas:\n  ${rotas.join('\n  ')}`);
  // La guía de coordinación debe declarar todas las vistas que existen, para que una vista nueva obligue a documentarla.
  const declaradas = new Set(vistasCitadas(texto['guia-coordinacion.md']));
  const sinDocumentar = [...titulos].filter((t) => !declaradas.has(t));
  assert.deepEqual(sinDocumentar, [], `docs/guia-coordinacion.md no menciona las vistas: ${sinDocumentar.join(', ')}`);
});

test('cada control de docs/seguridad.md es automático o manual y cumple su formato', () => {
  const items = controlesDeSeguridad(texto['seguridad.md']);
  assert.ok(items, 'docs/seguridad.md no tiene la sección «## Checklist de controles»');
  assert.ok(items.length >= 10, `la checklist tiene solo ${items.length} controles`);
  const existe = (ruta) => existsSync(join(RAIZ, ruta));
  const problemas = [];
  for (const item of items) {
    for (const problema of problemasDeControl(item, existe)) problemas.push(`${item.slice(0, 90)}… → ${problema}`);
  }
  assert.deepEqual(problemas, [], `controles con problemas:\n  ${problemas.join('\n  ')}`);
  assert.ok(items.some((i) => i.startsWith('- **[automático]**')), 'no hay ningún control automático');
  assert.ok(items.some((i) => i.startsWith('- **[manual]**')), 'no hay ningún control manual');
});

test('las reglas de la prueba detectan lo que deben detectar (casos sintéticos)', () => {
  const existe = (ruta) => ruta === 'herramientas/existe.mjs';
  assert.deepEqual(problemasDeControl('- **[automático]** Algo con `herramientas/existe.mjs`. Esperado: pasa.', existe), []);
  assert.deepEqual(
    problemasDeControl('- **[manual]** Algo. Esperado: bien. Responsable: admin. Periodicidad: mensual.', existe),
    [],
  );
  assert.ok(problemasDeControl('- Sin marca. Esperado: algo.', existe).length > 0, 'un control sin marca debe fallar');
  assert.ok(problemasDeControl('- **[manual]** Algo. Esperado: bien. Responsable: admin.', existe).some((p) => p.includes('Periodicidad')));
  assert.ok(problemasDeControl('- **[automático]** Algo sin ruta. Esperado: bien.', existe).length > 0);
  assert.ok(problemasDeControl('- **[automático]** Con `herramientas/no_existe.mjs`. Esperado: bien.', existe).length > 0);
  assert.deepEqual(
    citasDeComandos('Ejecutá `python -m relevamiento relevar --todo --subir` y `python -m relevamiento --version`.'),
    [{ comando: 'relevar', opciones: ['--todo', '--subir'] }],
  );
  assert.deepEqual(vistasCitadas('Abrí la vista **Panorama** y el botón **Ver en contexto**.\n<!-- vistas: Materia, Comisión -->'), [
    'Panorama',
    'Materia',
    'Comisión',
  ]);
  assert.equal(controlesDeSeguridad('# Sin sección'), null);
});

test('los enlaces relativos entre documentos apuntan a archivos que existen y el README enlaza las guías', () => {
  const rotos = [];
  for (const [nombre, md] of Object.entries(texto)) {
    for (const m of sinBloques(md).matchAll(/\]\(([^)#\s]+\.md)(?:#[^)]*)?\)/g)) {
      if (/^[a-z]+:/.test(m[1])) continue;
      if (!existsSync(resolve(RAIZ, 'docs', m[1]))) rotos.push(`docs/${nombre} enlaza a ${m[1]}, que no existe`);
    }
  }
  assert.deepEqual(rotos, [], rotos.join('\n'));
  const readme = leer('README.md');
  for (const nombre of GUIAS) assert.ok(readme.includes(`docs/${nombre}`), `README.md no enlaza docs/${nombre}`);
});
