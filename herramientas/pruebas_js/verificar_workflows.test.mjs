import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { analizarWorkflow } from '../verificar_workflows.mjs';
import { carpetaCon } from './ayudas.mjs';

const SCRIPT = fileURLToPath(new URL('../verificar_workflows.mjs', import.meta.url));
const WORKFLOWS = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));
const HASH = '11d5960a326750d5838078e36cf38b85af677262';

const CORRECTO = `name: Ejemplo
on:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  uno:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${HASH} # v4.4.0
      - uses: ./.github/acciones/local
      - run: echo "hola"
`;

const reglas = (texto) => analizarWorkflow(texto).map((h) => h.regla);

describe('verificar_workflows', () => {
  it('un workflow correcto pasa', () => {
    assert.deepEqual(analizarWorkflow(CORRECTO), []);
  });

  it('acepta permisos por job en lugar de a nivel del workflow', () => {
    const texto = CORRECTO.replace('permissions:\n  contents: read\n', '').replace('    runs-on', '    permissions:\n      contents: read\n    runs-on');
    assert.deepEqual(analizarWorkflow(texto), []);
  });

  it('falla sin permissions (indica los jobs sin permisos) y con write-all', () => {
    const sin = CORRECTO.replace('permissions:\n  contents: read\n', '');
    assert.deepEqual(reglas(sin), ['sin-permissions']);
    assert.match(analizarWorkflow(sin)[0].detalle, /uno/);
    assert.deepEqual(reglas(CORRECTO.replace('contents: read', 'write-all').replace('permissions:\n  write-all', 'permissions: write-all')), ['permissions-write-all']);
  });

  it('falla con pull_request_target, en cualquiera de sus formas de escribirlo', () => {
    assert.deepEqual(reglas(CORRECTO.replace('push:\n    branches: [main]', 'pull_request_target:')), ['pull_request_target']);
    assert.deepEqual(reglas(CORRECTO.replace('on:\n  push:\n    branches: [main]', 'on: [push, pull_request_target]')), ['pull_request_target']);
    assert.deepEqual(reglas(CORRECTO.replace('on:\n  push:\n    branches: [main]', 'on: pull_request_target')), ['pull_request_target']);
  });

  it('falla con acciones sin fijar por hash e indica la línea', () => {
    const texto = CORRECTO.replace(`actions/checkout@${HASH} # v4.4.0`, 'tercero/accion@v1');
    const [h] = analizarWorkflow(texto);
    assert.equal(h.regla, 'accion-sin-fijar');
    assert.equal(h.linea, 11);
    assert.deepEqual(reglas(CORRECTO.replace(HASH, 'abc123')), ['accion-sin-fijar']);
    assert.deepEqual(reglas(CORRECTO.replace(HASH, HASH.slice(0, 39))), ['accion-sin-fijar']);
  });

  it('exige el tag como comentario junto al hash', () => {
    assert.deepEqual(reglas(CORRECTO.replace(' # v4.4.0', '')), ['accion-sin-tag']);
  });

  it('las imágenes docker se fijan por digest', () => {
    const base = CORRECTO.replace('      - run:', '      - uses: DOCKER\n      - run:');
    assert.deepEqual(reglas(base.replace('DOCKER', 'docker://alpine:3.20')), ['accion-sin-fijar']);
    assert.deepEqual(reglas(base.replace('DOCKER', `docker://alpine@sha256:${'a'.repeat(64)}`)), []);
  });

  it('detecta la impresión de secretos y de variables sensibles', () => {
    const conPaso = (script, env = '') => CORRECTO.replace('      - run: echo "hola"', `      - run: |\n          ${script}\n${env}`);
    const entorno = '        env:\n          SUPABASE_DB_URL: ${{ secrets.DB }}\n';
    assert.deepEqual(reglas(conPaso('echo "$SUPABASE_DB_URL"', entorno)), ['imprime-variable-sensible']);
    assert.deepEqual(reglas(conPaso('echo ${{ secrets.DB }}')), ['imprime-secreto']);
    assert.deepEqual(reglas(conPaso('printenv')), ['imprime-entorno']);
    assert.deepEqual(reglas(conPaso('set -x')), ['traza-de-comandos']);
    assert.deepEqual(reglas(conPaso('curl -v https://ejemplo.invalid')), ['curl-verboso']);
  });

  it('no marca el uso legítimo: comprobar vacío, enmascarar, usar sin imprimir', () => {
    const script = [
      'if [ -z "$MI_TOKEN" ]; then echo "falta MI_TOKEN"; fi',
      'echo "::add-mask::$MI_TOKEN"',
      'curl --silent --header "apikey: $MI_TOKEN" https://ejemplo.invalid',
      'echo "listo"',
    ].join('\n          ');
    const texto = CORRECTO.replace(
      '      - run: echo "hola"',
      `      - run: |\n          ${script}\n        env:\n          MI_TOKEN: \${{ secrets.X }}`,
    );
    assert.deepEqual(analizarWorkflow(texto), []);
  });

  it('informa YAML inválido sin romperse', () => {
    assert.deepEqual(reglas('a: [1, 2\nb: : :'), ['yaml-invalido']);
  });

  it('la línea de comandos sale con 0, 1 y 2', () => {
    const bien = carpetaCon({ 'ok.yml': CORRECTO });
    const mal = carpetaCon({ 'mal.yml': CORRECTO.replace(`@${HASH} # v4.4.0`, '@v4') });
    try {
      assert.equal(spawnSync(process.execPath, [SCRIPT, bien], { encoding: 'utf8' }).status, 0);
      const r = spawnSync(process.execPath, [SCRIPT, mal], { encoding: 'utf8' });
      assert.equal(r.status, 1);
      assert.match(r.stderr, /mal\.yml:11: \[accion-sin-fijar\]/);
      assert.equal(spawnSync(process.execPath, [SCRIPT, 'no-existe-xyz'], { encoding: 'utf8' }).status, 2);
    } finally {
      rmSync(bien, { recursive: true, force: true });
      rmSync(mal, { recursive: true, force: true });
    }
  });
});

describe('los workflows reales del repositorio', () => {
  const nombres = readdirSync(WORKFLOWS).filter((n) => n.endsWith('.yml'));

  it('son los esperados', () => {
    assert.deepEqual(nombres.sort(), ['backup.yml', 'ci.yml', 'keepalive.yml', 'pages.yml']);
  });

  for (const nombre of nombres) {
    it(`${nombre} cumple las reglas`, () => {
      assert.deepEqual(analizarWorkflow(readFileSync(`${WORKFLOWS}${nombre}`, 'utf8')), []);
    });
  }

  it('cada workflow tiene el nombre y las variables del contrato', () => {
    const leer = (n) => readFileSync(`${WORKFLOWS}${n}`, 'utf8');
    assert.match(leer('pages.yml'), /^name: Pages$/m);
    assert.match(leer('keepalive.yml'), /^name: Keepalive$/m);
    assert.match(leer('backup.yml'), /^name: Respaldo$/m);
    assert.match(leer('pages.yml'), /workflows: \[CI\]/);
    assert.match(leer('pages.yml'), /PAGES_HABILITADO/);
    assert.match(leer('backup.yml'), /RESPALDO_HABILITADO == 'true'/);
    assert.match(leer('backup.yml'), /BACKUP_AGE_RECIPIENT/);
    assert.match(leer('backup.yml'), /secrets\.SUPABASE_DB_URL/);
    assert.match(leer('keepalive.yml'), /vars\.VITE_SUPABASE_URL != ''/);
  });

  it('sin variables de Supabase, Pages publica solo el demo con una portada sin scripts', () => {
    const texto = readFileSync(`${WORKFLOWS}pages.yml`, 'utf8');
    assert.match(texto, /solo_demo=true/);
    assert.match(texto, /if: \$\{\{ steps\.modo\.outputs\.solo_demo != 'true' \}\}\n\s+run: npm run build -w app/);
    assert.match(texto, /cp herramientas\/sitio\/solo-demo\.html app\/dist\/index\.html/);
    // El demo se compila y pasa la guardia en los dos modos.
    assert.match(texto, /run: npm run build:demo -w app/);
    assert.match(texto, /run: node herramientas\/verificar_build\.mjs app\/dist/);
    const portada = readFileSync(new URL('../sitio/solo-demo.html', import.meta.url), 'utf8');
    assert.match(portada, /<title>Tablero de coordinación<\/title>/); // lo comprueba el paso de despliegue
    assert.match(portada, /url=demo\//);
    assert.ok(!/<script/i.test(portada));
  });

  it('el respaldo no usa --no-privileges y cifra antes de subir', () => {
    const texto = readFileSync(`${WORKFLOWS}backup.yml`, 'utf8');
    const comandos = texto.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
    assert.ok(!comandos.includes('--no-privileges'));
    assert.match(comandos, /--schema=public --no-owner/);
    assert.ok(comandos.indexOf('age --recipient') < comandos.indexOf('actions/upload-artifact'));
    assert.match(comandos, /retention-days: 28/);
    assert.match(comandos, /path: respaldo\/respaldo-\*\.sql\.age/);
  });
});
