#!/usr/bin/env node
/**
 * Verificador de acceso anónimo (change 13, decisión 13): con la URL y la clave `anon` de un proyecto de
 * Supabase comprueba que la clave pública NO lee ni escribe datos.
 *
 *   1. Cada tabla de `public`: `GET /rest/v1/<tabla>` debe dar 401/403 (sin privilegios), 404 de tabla
 *      no expuesta, o 200 con cero filas. Una fila es una filtración.
 *   2. El registro de usuarios: `POST /auth/v1/signup` con un correo de `example.edu` debe ser rechazado.
 *      Si el proyecto lo aceptara, se avisa para borrar ese usuario de prueba y cerrar el registro.
 *      Además `GET /auth/v1/settings` debe informar `disable_signup: true`.
 *   3. Las funciones de la API (`POST /rest/v1/rpc/<función>`): deben dar error de permiso (401/403) o
 *      404 (la API no las expone o exigen parámetros que la llamada vacía no manda). Solo `ping` puede
 *      responder 200: es la que usa el keepalive.
 *
 * Lee `SUPABASE_URL` y `SUPABASE_ANON_KEY` del entorno (acepta también `VITE_SUPABASE_URL` y
 * `VITE_SUPABASE_ANON_KEY`). Se niega a correr con una clave que no sea `anon` (no manda nunca una clave de
 * servicio a ningún lado). Nunca imprime la clave ni la URL completa ni el contenido de las filas.
 *
 * Código de salida: 0 todo OK; 1 ante la primera filtración (se detiene ahí); 2 si no se pudo comprobar
 * (variables ausentes, clave que no es anon, sin conexión, respuesta inesperada, `ping` caído).
 *
 * Uso: `SUPABASE_URL=… SUPABASE_ANON_KEY=… node herramientas/verificar_acceso_anonimo.mjs`
 */

import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Tablas de `public` (todas con RLS y sin privilegios para `anon`). */
export const TABLAS = [
  'carrera', 'campus', 'periodo', 'materia', 'dictado', 'comision', 'docente_comision', 'actividad',
  'perfil', 'alcance', 'rol_capacidad', 'alumno', 'inscripcion', 'snapshot', 'resultado',
  'resultado_historial', 'estado_alumno', 'indicador_comision', 'indicador_dictado', 'indicador_carrera',
  'alerta', 'bitacora', 'vista_guardada',
];

/** Funciones de `public` que la API podría exponer. Solo `ping` es pública (la llama el keepalive). */
export const FUNCIONES = [
  'id_usuario', 'perfil_activo', 'rol_usuario', 'es_admin', 'tiene_capacidad', 'carreras_alcanzadas',
  'dictados_alcanzados', 'comisiones_alcanzadas', 'dictados_visibles', 'carreras_visibles', 'alumnos_visibles',
  'tiene_alcance', 'perfiles_del_alcance', 'usuarios_sin_perfil', 'ingestar_snapshot', 'umbrales_por_defecto',
  'validar_umbrales', 'umbrales_efectivos', 'recalcular_dictado', 'gestionar_alerta', 'gestionar_alertas',
];

export const FUNCION_PUBLICA = 'ping';

const PLAZO_MS = 20_000;

/** Decodifica el payload de un JWT; `null` si no es un JWT. */
function payloadDeJwt(clave) {
  const partes = clave.split('.');
  if (partes.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/** Muestra solo el comienzo del primer nombre y los dominios finales: `abcd…supabase.co`. */
export function hostEnmascarado(url) {
  const { hostname } = new URL(url);
  const etiquetas = hostname.split('.');
  if (etiquetas.length < 2) return hostname.length > 4 ? `${hostname.slice(0, 4)}…` : hostname;
  const [primera, ...resto] = etiquetas;
  return `${primera.slice(0, 4)}…${resto.join('.')}`;
}

/** Prepara URL y clave desde el entorno; devuelve `{ error }` si no sirven. */
export function leerConfiguracion(entorno) {
  const url = entorno.SUPABASE_URL ?? entorno.VITE_SUPABASE_URL ?? '';
  const clave = entorno.SUPABASE_ANON_KEY ?? entorno.VITE_SUPABASE_ANON_KEY ?? '';
  if (url.trim() === '' || clave.trim() === '') {
    return { error: 'Faltan SUPABASE_URL y SUPABASE_ANON_KEY (o VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY) en el entorno.' };
  }
  let base;
  try {
    base = new URL(url.trim());
  } catch {
    return { error: 'SUPABASE_URL no es una URL válida.' };
  }
  const local = base.hostname === 'localhost' || base.hostname === '127.0.0.1';
  if (base.protocol !== 'https:' && !(local && base.protocol === 'http:')) {
    return { error: 'SUPABASE_URL debe empezar con https://.' };
  }
  const token = clave.trim();
  const payload = payloadDeJwt(token);
  if (token.startsWith('sb_secret_') || (payload !== null && payload.role !== 'anon')) {
    return { error: 'La clave no es una clave anon (¿es la service_role?). El verificador no la envía a ningún lado: usá la clave anon (pública).' };
  }
  if (payload === null && !token.startsWith('sb_publishable_')) {
    return { error: 'La clave no tiene forma de clave anon (se espera un JWT con rol anon o una clave sb_publishable_…).' };
  }
  return { url: base.origin, clave: token };
}

/**
 * Corre las comprobaciones. `entorno` trae las variables; `fetchFn` y `salida` permiten probarlo con un
 * servidor simulado. Devuelve el código de salida.
 */
export async function verificarAccesoAnonimo(entorno, { fetchFn = fetch, salida = (linea) => console.log(linea), error = (linea) => console.error(linea) } = {}) {
  const config = leerConfiguracion(entorno);
  if (config.error !== undefined) {
    error(`ERROR: ${config.error}`);
    return 2;
  }
  const { url, clave } = config;
  const cabeceras = { apikey: clave, Authorization: `Bearer ${clave}` };
  salida(`Verificando el acceso anónimo de ${hostEnmascarado(url)} (clave anon)…`);

  /** Pedido con plazo; devuelve `{ estado, cuerpo }` o `{ fallo }` sin mencionar la URL. */
  async function pedir(ruta, opciones = {}) {
    try {
      const respuesta = await fetchFn(`${url}${ruta}`, {
        ...opciones,
        headers: { ...cabeceras, ...opciones.headers },
        signal: AbortSignal.timeout(PLAZO_MS),
      });
      const texto = await respuesta.text();
      let cuerpo;
      try {
        cuerpo = texto === '' ? undefined : JSON.parse(texto);
      } catch {
        cuerpo = undefined;
      }
      return { estado: respuesta.status, cuerpo };
    } catch (e) {
      const causa = e instanceof Error && e.cause instanceof Error && 'code' in e.cause ? String(e.cause.code) : (e instanceof Error ? e.name : 'desconocido');
      return { fallo: causa };
    }
  }

  const codigoDe = (cuerpo) => (cuerpo !== null && typeof cuerpo === 'object' && 'code' in cuerpo ? String(cuerpo.code) : '');
  let inconclusos = 0;
  const inconcluso = (texto) => {
    inconclusos += 1;
    error(`NO CONCLUYENTE: ${texto}`);
  };

  // 1. Lectura de cada tabla.
  for (const tabla of TABLAS) {
    const r = await pedir(`/rest/v1/${tabla}?select=*&limit=1`);
    if (r.fallo !== undefined) {
      inconcluso(`no se pudo consultar la tabla ${tabla} (${r.fallo})`);
    } else if (r.estado === 401 || r.estado === 403) {
      salida(`OK    tabla ${tabla}: sin acceso (${String(r.estado)})`);
    } else if (r.estado === 404 && codigoDe(r.cuerpo) === 'PGRST205') {
      salida(`OK    tabla ${tabla}: no expuesta a la API`);
    } else if (r.estado === 200 && Array.isArray(r.cuerpo) && r.cuerpo.length === 0) {
      salida(`OK    tabla ${tabla}: cero filas`);
    } else if (r.estado === 200 && Array.isArray(r.cuerpo)) {
      error(`ERROR tabla ${tabla}: la clave anon LEE filas (¿RLS apagada o permisos de más?)`);
      error('Filtración detectada: se detiene la verificación.');
      return 1;
    } else {
      inconcluso(`tabla ${tabla}: respuesta inesperada (${String(r.estado)})`);
    }
  }

  // 2. Registro de usuarios.
  const ajustes = await pedir('/auth/v1/settings');
  if (ajustes.estado === 200 && ajustes.cuerpo !== null && typeof ajustes.cuerpo === 'object' && 'disable_signup' in ajustes.cuerpo) {
    if (ajustes.cuerpo.disable_signup === true) {
      salida('OK    Auth: el registro de usuarios está desactivado (disable_signup)');
    } else {
      error('ERROR Auth: el registro de usuarios NO está desactivado (Authentication → Sign In / Providers → «Allow new users to sign up»)');
      error('Filtración detectada: se detiene la verificación.');
      return 1;
    }
  } else {
    inconcluso('no se pudo leer la configuración de Auth (/auth/v1/settings)');
  }
  const correo = `verificacion-${randomBytes(6).toString('hex')}@example.edu`;
  const registro = await pedir('/auth/v1/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: correo, password: randomBytes(18).toString('base64url') }),
  });
  if (registro.fallo !== undefined) {
    inconcluso(`no se pudo probar el registro (${registro.fallo})`);
  } else if (registro.estado === 200 || registro.estado === 201) {
    error(`ERROR Auth: el registro ACEPTÓ a ${correo}. Borrá ese usuario en Authentication → Users y desactivá el registro.`);
    error('Filtración detectada: se detiene la verificación.');
    return 1;
  } else if (registro.estado >= 400 && registro.estado < 500) {
    salida(`OK    Auth: el registro fue rechazado (${String(registro.estado)})`);
  } else {
    inconcluso(`registro: respuesta inesperada (${String(registro.estado)})`);
  }

  // 3. Funciones de la API.
  for (const funcion of FUNCIONES) {
    const r = await pedir(`/rest/v1/rpc/${funcion}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (r.fallo !== undefined) {
      inconcluso(`no se pudo llamar a la función ${funcion} (${r.fallo})`);
    } else if (r.estado === 401 || r.estado === 403) {
      salida(`OK    función ${funcion}: sin permiso (${String(r.estado)})`);
    } else if (r.estado === 404) {
      salida(`OK    función ${funcion}: no expuesta a la API`);
    } else if (r.estado >= 500) {
      inconcluso(`función ${funcion}: error del servidor (${String(r.estado)})`);
    } else {
      error(`ERROR función ${funcion}: la clave anon la EJECUTÓ (respuesta ${String(r.estado)}); solo ${FUNCION_PUBLICA} puede ser pública`);
      error('Filtración detectada: se detiene la verificación.');
      return 1;
    }
  }

  // La única función pública debe responder: es lo que mantiene vivo el proyecto.
  const ping = await pedir(`/rest/v1/rpc/${FUNCION_PUBLICA}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  if (ping.estado === 200) {
    salida(`OK    función ${FUNCION_PUBLICA}: responde 200 (la usa el keepalive)`);
  } else {
    inconcluso(`${FUNCION_PUBLICA} no respondió 200 (${ping.fallo ?? String(ping.estado)}): el keepalive no funcionaría; ¿se aplicó la migración 20261213000100_ping.sql?`);
  }

  if (inconclusos > 0) {
    error(`\nResultado: SIN FILTRACIONES detectadas, pero ${String(inconclusos)} comprobación(es) no concluyente(s).`);
    return 2;
  }
  salida(`\nResultado: OK. ${String(TABLAS.length)} tablas, el registro de usuarios y ${String(FUNCIONES.length)} funciones sin acceso para la clave anon (ping responde, por diseño).`);
  return 0;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await verificarAccesoAnonimo(process.env);
}
