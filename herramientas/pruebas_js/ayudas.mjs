/** Ayudas de las pruebas de las herramientas: JWT falsos y carpetas temporales. Todo sintético. */

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const b64 = (valor) => Buffer.from(JSON.stringify(valor)).toString('base64url');

/** JWT FALSO (la firma es relleno): solo sirve para probar la detección por el payload. */
export function jwtFalso(payload) {
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.${Buffer.from('firma-falsa-de-prueba').toString('base64url')}`;
}

export const jwtAnon = () => jwtFalso({ iss: 'supabase', ref: 'proyectoprueba', role: 'anon', iat: 1, exp: 2 });
export const jwtServicio = () => jwtFalso({ iss: 'supabase', ref: 'proyectoprueba', role: 'service_role', iat: 1, exp: 2 });

/** Crea una carpeta temporal con los archivos `{ 'ruta/relativa': contenido }`. */
export function carpetaCon(archivos) {
  const carpeta = mkdtempSync(join(tmpdir(), 'tablero-herramientas-'));
  for (const [ruta, contenido] of Object.entries(archivos)) {
    const destino = join(carpeta, ruta);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, contenido);
  }
  return carpeta;
}
