import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { dominioPermitido, verificarBuild } from '../verificar_build.mjs';
import { carpetaCon, jwtAnon, jwtFalso, jwtServicio } from './ayudas.mjs';

const SCRIPT = fileURLToPath(new URL('../verificar_build.mjs', import.meta.url));
// Armados en la prueba: el archivo no contiene correos reales ni cadenas con forma de JWT.
const ARROBA = String.fromCharCode(64);
const CORREO_REAL = `juan.perez${ARROBA}gmail.com`;
const reglas = (carpeta) => verificarBuild(carpeta).hallazgos.map((h) => h.regla);

function conCarpeta(archivos, fn) {
  const carpeta = carpetaCon(archivos);
  try {
    return fn(carpeta);
  } finally {
    rmSync(carpeta, { recursive: true, force: true });
  }
}

describe('verificar_build', () => {
  it('un build limpio con la clave anon y correos example.edu pasa', () => {
    conCarpeta(
      {
        'index.html': '<title>Tablero</title>',
        'assets/app.js': `const k="${jwtAnon()}";const c="coord@example.edu";const d="ana@aula.example.org"`,
      },
      (carpeta) => assert.deepEqual(verificarBuild(carpeta).hallazgos, []),
    );
  });

  it('detecta un JWT service_role por su payload y no imprime la clave completa', () => {
    conCarpeta({ 'assets/app.js': `const k="${jwtServicio()}"` }, (carpeta) => {
      const { hallazgos } = verificarBuild(carpeta);
      assert.deepEqual(hallazgos.map((h) => h.regla), ['jwt-no-anon']);
      assert.ok(!hallazgos[0].detalle.includes(jwtServicio()));
      assert.match(hallazgos[0].detalle, /service_role/);
    });
  });

  it('detecta un JWT sin rol o con otro rol, pero ignora cadenas eyJ que no son JWT', () => {
    conCarpeta(
      {
        'a.js': `x="${jwtFalso({ sub: 'u1' })}"`,
        'b.js': `x="${jwtFalso({ role: 'authenticated' })}"`,
        'c.js': `x="${['eyJhbGciOi', 'eyJzdWIiOiIx', 'firma'].join('.')}"; y="eyJabc"`,
      },
      (carpeta) => {
        const archivos = verificarBuild(carpeta).hallazgos.map((h) => h.archivo).sort();
        assert.deepEqual(archivos, ['a.js', 'b.js']);
      },
    );
  });

  it('detecta la cadena service_role aunque no haya JWT', () => {
    conCarpeta({ 'assets/app.js': 'const rol = "service_role";' }, (carpeta) => assert.deepEqual(reglas(carpeta), ['service_role']));
  });

  it('detecta una clave secreta con el formato nuevo (sb_secret_) y admite la publicable', () => {
    // Claves FALSAS armadas en la prueba: nunca una real.
    const secreta = `sb_secret_${'x'.repeat(32)}`;
    const publicable = `sb_publishable_${'y'.repeat(32)}`;
    conCarpeta({ 'assets/app.js': `const k = "${secreta}";` }, (carpeta) => assert.deepEqual(reglas(carpeta), ['clave-secreta']));
    conCarpeta({ 'assets/app.js': `const k = "${publicable}";` }, (carpeta) => assert.deepEqual(reglas(carpeta), []));
  });

  it('detecta correos fuera de example.*', () => {
    conCarpeta({ 'assets/app.js': `a="${CORREO_REAL}"; b="x@example.edu"; c="y${ARROBA}facultad.edu.ar"` }, (carpeta) => {
      const { hallazgos } = verificarBuild(carpeta);
      assert.deepEqual(hallazgos.map((h) => h.regla), ['correo-real', 'correo-real']);
      assert.ok(hallazgos.every((h) => !h.detalle.includes(CORREO_REAL)));
    });
    assert.equal(dominioPermitido('example.edu'), true);
    assert.equal(dominioPermitido('aula.example.com'), true);
    assert.equal(dominioPermitido('notexample.edu'), false);
  });

  it('detecta archivos .env, la carpeta salidas/ y mapas con rutas absolutas', () => {
    conCarpeta(
      {
        '.env': 'X=1',
        '.env.local': 'X=1',
        'salidas/2026-01-01/snapshot.json': '{}',
        'assets/app.js.map': JSON.stringify({ version: 3, sources: ['C:\\Users\\alguien\\proyecto\\src\\main.tsx'] }),
        'assets/otro.js.map': JSON.stringify({ version: 3, sources: ['/home/runner/work/repo/src/main.tsx'] }),
        'assets/bien.js.map': JSON.stringify({ version: 3, sources: ['../src/main.tsx'] }),
      },
      (carpeta) => {
        const rutas = verificarBuild(carpeta).hallazgos.map((h) => `${h.archivo}|${h.regla}`).sort();
        assert.deepEqual(rutas, [
          '.env.local|archivo-env',
          '.env|archivo-env',
          'assets/app.js.map|mapa-con-ruta-local',
          'assets/otro.js.map|mapa-con-ruta-local',
          'salidas/2026-01-01/snapshot.json|carpeta-salidas',
        ]);
      },
    );
  });

  it('informa la línea del hallazgo y salta los binarios', () => {
    conCarpeta({ 'index.html': 'uno\ndos\nservice_role\n', 'logo.png': Buffer.from([0x89, 0x50, 0, 0x47]) }, (carpeta) => {
      const { hallazgos, archivos } = verificarBuild(carpeta);
      assert.equal(archivos, 2);
      assert.equal(hallazgos[0].linea, 3);
    });
  });

  it('la línea de comandos sale con 0 si está limpio, 1 con hallazgos y 2 sin carpeta', () => {
    conCarpeta({ 'index.html': 'ok' }, (carpeta) => {
      assert.match(execFileSync(process.execPath, [SCRIPT, carpeta], { encoding: 'utf8' }), /sin hallazgos/);
    });
    conCarpeta({ 'index.html': `k="${jwtServicio()}"` }, (carpeta) => {
      const r = spawnSync(process.execPath, [SCRIPT, carpeta], { encoding: 'utf8' });
      assert.equal(r.status, 1);
      assert.match(r.stderr, /NO PUBLICAR/);
      assert.ok(!r.stderr.includes(jwtServicio()));
    });
    const sinCarpeta = spawnSync(process.execPath, [SCRIPT, 'carpeta-que-no-existe-xyz'], { encoding: 'utf8' });
    assert.equal(sinCarpeta.status, 2);
  });
});
