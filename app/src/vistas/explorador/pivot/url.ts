/**
 * Una configuración sin guardar viaja en la URL (`#/explorador?c=...`): JSON comprimido con `deflate-raw`
 * (las API nativas `CompressionStream` y `DecompressionStream`) y codificado en base64url. Si el navegador
 * no las tiene, se usa el JSON en base64url sin comprimir (prefijo `j`). Con más de 1800 caracteres el
 * enlace no se ofrece: hay que guardar la vista.
 */

import type { ConfigPivot } from './config';

export const LIMITE_URL = 1800;
/** Tamaño máximo del JSON al descomprimir (protege contra una entrada armada para inflarse). */
const LIMITE_DESCOMPRIMIDO = 65_536;

function aBase64Url(bytes: Uint8Array): string {
  let binario = '';
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function deBase64Url(texto: string): Uint8Array {
  const base = texto.replaceAll('-', '+').replaceAll('_', '/');
  const binario = atob(base + '='.repeat((4 - (base.length % 4)) % 4));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

async function leerTodo(flujo: ReadableStream<Uint8Array>, limite: number): Promise<Uint8Array> {
  const lector = flujo.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > limite) {
      await lector.cancel();
      throw new Error('La configuración del enlace es demasiado grande.');
    }
    partes.push(value);
  }
  const salida = new Uint8Array(total);
  let desplazamiento = 0;
  for (const p of partes) {
    salida.set(p, desplazamiento);
    desplazamiento += p.length;
  }
  return salida;
}

/** Pasa los bytes por un flujo de compresión o descompresión y lee el resultado (con tope de tamaño). */
async function procesar(
  bytes: Uint8Array,
  flujo: { writable: WritableStream<Uint8Array>; readable: ReadableStream<Uint8Array> },
  limite: number,
): Promise<Uint8Array> {
  const escritor = flujo.writable.getWriter();
  // Si la entrada no es válida, el error le llega a quien lee; acá solo se evita el rechazo sin atender.
  void escritor
    .write(bytes)
    .then(() => escritor.close())
    .catch(() => undefined);
  return leerTodo(flujo.readable, limite);
}

const hayCompresion = (): boolean => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

export interface ConfigCodificada {
  valor: string;
  /** `true` si cabe en una URL (hasta 1800 caracteres). */
  cabe: boolean;
}

export async function codificarConfig(config: ConfigPivot): Promise<ConfigCodificada> {
  const json = new TextEncoder().encode(JSON.stringify(config));
  let valor: string;
  if (hayCompresion()) {
    valor = `z${aBase64Url(await procesar(json, new CompressionStream('deflate-raw') as never, LIMITE_DESCOMPRIMIDO))}`;
  } else {
    valor = `j${aBase64Url(json)}`;
  }
  return { valor, cabe: valor.length < LIMITE_URL };
}

/** Lee el valor de `c=`. Lanza si no es una configuración legible; la validación de forma la hace `validarDefinicion`. */
export async function decodificarConfig(valor: string): Promise<unknown> {
  const marca = valor.charAt(0);
  const cuerpo = valor.slice(1);
  let bytes: Uint8Array;
  if (marca === 'z') {
    if (!hayCompresion()) throw new Error('Este navegador no puede abrir el enlace.');
    bytes = await procesar(deBase64Url(cuerpo), new DecompressionStream('deflate-raw') as never, LIMITE_DESCOMPRIMIDO);
  } else if (marca === 'j') {
    bytes = deBase64Url(cuerpo);
  } else {
    throw new Error('El enlace no tiene una configuración válida.');
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}
