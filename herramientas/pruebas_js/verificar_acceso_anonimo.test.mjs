import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { FUNCIONES, hostEnmascarado, leerConfiguracion, TABLAS, verificarAccesoAnonimo } from '../verificar_acceso_anonimo.mjs';
import { jwtAnon, jwtServicio } from './ayudas.mjs';

const SCRIPT = fileURLToPath(new URL('../verificar_acceso_anonimo.mjs', import.meta.url));
const MIGRACIONES = new URL('../../supabase/migrations/', import.meta.url);

/**
 * Servidor HTTP que imita a Supabase. `comportamiento` decide cada ruta:
 *   tablas: { nombre: 'cerrada' | 'vacia' | 'filas' | 'oculta' }, registro: 'rechazado' | 'acepta',
 *   ajustes: boolean (disable_signup), funciones: { nombre: estado }, ping: estado.
 */
function simulado(comportamiento = {}) {
  const pedidos = [];
  const servidor = createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (c) => (cuerpo += c));
    req.on('end', () => {
      pedidos.push({ metodo: req.method, ruta: req.url, apikey: req.headers.apikey, cuerpo });
      const responder = (estado, datos) => {
        res.writeHead(estado, { 'Content-Type': 'application/json' });
        res.end(datos === undefined ? '' : JSON.stringify(datos));
      };
      const ruta = new URL(req.url, 'http://localhost').pathname;
      if (ruta.startsWith('/rest/v1/rpc/')) {
        const nombre = ruta.slice('/rest/v1/rpc/'.length);
        if (nombre === 'ping') return responder(comportamiento.ping ?? 200, '2026-12-13T09:17:00Z');
        return responder(comportamiento.funciones?.[nombre] ?? 401, { code: '42501', message: 'permission denied' });
      }
      if (ruta.startsWith('/rest/v1/')) {
        const tabla = ruta.slice('/rest/v1/'.length);
        const modo = comportamiento.tablas?.[tabla] ?? 'cerrada';
        if (modo === 'cerrada') return responder(401, { code: '42501', message: 'permission denied for table' });
        if (modo === 'oculta') return responder(404, { code: 'PGRST205', message: 'Could not find the table' });
        if (modo === 'vacia') return responder(200, []);
        return responder(200, [{ id: 1, dato: 'FILA-SECRETA-DE-PRUEBA' }]);
      }
      if (ruta === '/auth/v1/settings') return responder(200, { disable_signup: comportamiento.ajustes ?? true });
      if (ruta === '/auth/v1/signup') {
        return comportamiento.registro === 'acepta'
          ? responder(200, { id: 'usuario-creado' })
          : responder(422, { code: 'signup_disabled', msg: 'Signups not allowed for this instance' });
      }
      return responder(404, {});
    });
  });
  return { servidor, pedidos };
}

let actual;
async function levantar(comportamiento) {
  actual = simulado(comportamiento);
  await new Promise((ok) => actual.servidor.listen(0, '127.0.0.1', ok));
  const { port } = actual.servidor.address();
  return { url: `http://127.0.0.1:${String(port)}`, pedidos: actual.pedidos };
}

after(() => actual?.servidor.close());

async function correr(comportamiento, clave = jwtAnon()) {
  actual?.servidor.close();
  const { url, pedidos } = await levantar(comportamiento);
  const salida = [];
  const errores = [];
  const codigo = await verificarAccesoAnonimo(
    { SUPABASE_URL: url, SUPABASE_ANON_KEY: clave },
    { salida: (l) => salida.push(l), error: (l) => errores.push(l) },
  );
  return { codigo, salida: salida.join('\n'), errores: errores.join('\n'), pedidos, url };
}

describe('verificar_acceso_anonimo: proyecto bien configurado', () => {
  it('todo cerrado y ping responde: código 0 y OK por tabla y función', async () => {
    const r = await correr({});
    assert.equal(r.codigo, 0, r.errores);
    assert.match(r.salida, /Resultado: OK/);
    for (const tabla of TABLAS) assert.match(r.salida, new RegExp(`OK +tabla ${tabla}:`));
    for (const funcion of FUNCIONES) assert.match(r.salida, new RegExp(`OK +función ${funcion}:`));
    assert.match(r.salida, /función ping: responde 200/);
  });

  it('acepta tablas con cero filas o no expuestas', async () => {
    const r = await correr({ tablas: { alumno: 'vacia', resultado: 'oculta' } });
    assert.equal(r.codigo, 0, r.errores);
  });

  it('manda siempre la clave anon y nunca imprime la clave ni la URL completa', async () => {
    const clave = jwtAnon();
    const r = await correr({});
    assert.ok(r.pedidos.length > TABLAS.length);
    assert.ok(r.pedidos.every((p) => p.apikey === clave));
    const todo = `${r.salida}\n${r.errores}`;
    assert.ok(!todo.includes(clave));
    assert.ok(!todo.includes(r.url));
  });
});

describe('verificar_acceso_anonimo: filtraciones', () => {
  it('una tabla que devuelve filas es ERROR con su nombre, código 1, se detiene y no imprime las filas', async () => {
    const r = await correr({ tablas: { alumno: 'filas' } });
    assert.equal(r.codigo, 1);
    assert.match(r.errores, /ERROR tabla alumno: la clave anon LEE filas/);
    assert.ok(!r.errores.includes('FILA-SECRETA-DE-PRUEBA'));
    assert.ok(!r.pedidos.some((p) => p.ruta.includes('/rest/v1/resultado')), 'no sigue después de la primera filtración');
  });

  it('un registro de usuarios abierto es ERROR (settings y signup)', async () => {
    const abiertoEnAjustes = await correr({ ajustes: false });
    assert.equal(abiertoEnAjustes.codigo, 1);
    assert.match(abiertoEnAjustes.errores, /registro de usuarios NO está desactivado/);
    const acepta = await correr({ registro: 'acepta' });
    assert.equal(acepta.codigo, 1);
    assert.match(acepta.errores, /el registro ACEPTÓ a verificacion-[0-9a-f]+@example\.edu/);
    const cuerpoSignup = acepta.pedidos.find((p) => p.ruta === '/auth/v1/signup');
    assert.match(JSON.parse(cuerpoSignup.cuerpo).email, /@example\.edu$/);
  });

  it('una función ejecutable por anon (que no sea ping) es ERROR', async () => {
    for (const estado of [200, 400, 409]) {
      const r = await correr({ funciones: { gestionar_alerta: estado } });
      assert.equal(r.codigo, 1, `estado ${String(estado)}`);
      assert.match(r.errores, /ERROR función gestionar_alerta: la clave anon la EJECUTÓ/);
    }
    const noExpuesta = await correr({ funciones: { gestionar_alerta: 404 } });
    assert.equal(noExpuesta.codigo, 0);
  });
});

describe('verificar_acceso_anonimo: no concluyente', () => {
  it('ping caído (por ejemplo sin migración) es código 2 con el motivo', async () => {
    const r = await correr({ ping: 404 });
    assert.equal(r.codigo, 2);
    assert.match(r.errores, /ping no respondió 200/);
    assert.match(r.errores, /20261213000100_ping\.sql/);
  });

  it('error del servidor en una tabla es código 2, no una falsa aprobación', async () => {
    const r = await correr({ tablas: { periodo: 'cerrada' }, funciones: { es_admin: 500 } });
    assert.equal(r.codigo, 2);
    assert.match(r.errores, /función es_admin: error del servidor/);
  });

  it('sin conexión no menciona la URL', async () => {
    const salida = [];
    const errores = [];
    const codigo = await verificarAccesoAnonimo(
      { SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_ANON_KEY: jwtAnon() },
      { salida: (l) => salida.push(l), error: (l) => errores.push(l) },
    );
    assert.equal(codigo, 2);
    assert.ok(!errores.join('\n').includes('127.0.0.1:9'));
  });
});

describe('verificar_acceso_anonimo: configuración', () => {
  it('se niega a correr con la clave service_role y no la envía', async () => {
    const r = await correr({}, jwtServicio());
    assert.equal(r.codigo, 2);
    assert.match(r.errores, /no es una clave anon/);
    assert.equal(r.pedidos.length, 0);
    assert.ok(!r.errores.includes(jwtServicio()));
  });

  it('rechaza claves sb_secret_, vacías y sin forma de clave, y URL no https', () => {
    assert.match(leerConfiguracion({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'sb_secret_xyz' }).error, /anon/);
    assert.match(leerConfiguracion({}).error, /Faltan/);
    assert.match(leerConfiguracion({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'cualquiera' }).error, /forma/);
    assert.match(leerConfiguracion({ SUPABASE_URL: 'http://abc.supabase.co', SUPABASE_ANON_KEY: jwtAnon() }).error, /https/);
    assert.equal(leerConfiguracion({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_abc' }).error, undefined);
  });

  it('acepta las variables VITE_ y enmascara el host', () => {
    const c = leerConfiguracion({ VITE_SUPABASE_URL: 'https://abcdefghij.supabase.co/', VITE_SUPABASE_ANON_KEY: jwtAnon() });
    assert.equal(c.url, 'https://abcdefghij.supabase.co');
    assert.equal(hostEnmascarado(c.url), 'abcd…supabase.co');
  });

  it('la línea de comandos sin variables sale con 2', () => {
    const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: { PATH: process.env.PATH } });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /Faltan SUPABASE_URL/);
  });
});

describe('las listas del verificador coinciden con las migraciones', () => {
  const sql = readdirSync(MIGRACIONES)
    .filter((n) => n.endsWith('.sql'))
    .sort()
    .map((n) => readFileSync(new URL(n, MIGRACIONES), 'utf8'))
    .join('\n');

  it('TABLAS son exactamente las tablas de public', () => {
    const creadas = [...sql.matchAll(/^CREATE TABLE (?:IF NOT EXISTS )?public\.(\w+)/gim)].map((m) => m[1]);
    assert.deepEqual([...TABLAS].sort(), [...new Set(creadas)].sort());
  });

  it('FUNCIONES + ping son las funciones de public que se abren a authenticated o anon', () => {
    const concedidas = new Set();
    for (const m of sql.matchAll(/GRANT EXECUTE ON FUNCTION\s+public\.(\w+)\s*\([^)]*\)\s+TO\s+([^;]+);/gi)) {
      if (/anon|authenticated/.test(m[2])) concedidas.add(m[1]);
    }
    concedidas.delete('ping');
    assert.deepEqual([...FUNCIONES].sort(), [...concedidas].sort());
  });

  it('ping es la única función concedida a anon', () => {
    const aAnon = [...sql.matchAll(/GRANT EXECUTE ON FUNCTION\s+public\.(\w+)[^;]*TO\s+[^;]*\banon\b/gi)].map((m) => m[1]);
    assert.deepEqual(aAnon, ['ping']);
  });
});
