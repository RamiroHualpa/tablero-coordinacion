/**
 * JSON canónico (RFC 8785, JCS) y hash de idempotencia de un snapshot.
 *
 * Implementación propia y chica: el contrato restringe lo que podría hacer divergir a TypeScript
 * de Python (números de a lo sumo 4 decimales y |n| <= 10^9, textos en NFC sin sustitutos sueltos)
 * y los vectores de `contrato/vectores/hash.json` cubren cada trampa.
 */

export const LIMITE_SNAPSHOT_BYTES = 5 * 1024 * 1024;

const ESCAPES_CORTOS = new Map<number, string>([
  [0x22, '\\"'],
  [0x5c, '\\\\'],
  [0x08, '\\b'],
  [0x09, '\\t'],
  [0x0a, '\\n'],
  [0x0c, '\\f'],
  [0x0d, '\\r'],
]);

function escapar(codigo: number): string {
  return ESCAPES_CORTOS.get(codigo) ?? `\\u${codigo.toString(16).padStart(4, '0')}`;
}

function cadena(texto: string): string {
  let salida = '"';
  let inicio = 0;
  for (let i = 0; i < texto.length; i++) {
    const codigo = texto.charCodeAt(i);
    if (codigo >= 0x20 && codigo !== 0x22 && codigo !== 0x5c) continue;
    salida += texto.slice(inicio, i) + escapar(codigo);
    inicio = i + 1;
  }
  return salida + texto.slice(inicio) + '"';
}

function escribir(valor: unknown, partes: string[]): void {
  switch (typeof valor) {
    case 'string':
      partes.push(cadena(valor));
      return;
    case 'number':
      if (!Number.isFinite(valor)) throw new RangeError('JSON canónico no admite NaN ni infinitos');
      // `String` es `Number::toString` de ECMAScript, que fija el formato de JCS (-0 se escribe 0).
      partes.push(String(valor));
      return;
    case 'boolean':
      partes.push(valor ? 'true' : 'false');
      return;
    case 'object':
      break;
    default:
      throw new TypeError(`valor no serializable a JSON canónico: ${typeof valor}`);
  }
  if (valor === null) {
    partes.push('null');
  } else if (Array.isArray(valor)) {
    partes.push('[');
    valor.forEach((elemento: unknown, posicion) => {
      if (posicion > 0) partes.push(',');
      escribir(elemento, partes);
    });
    partes.push(']');
  } else {
    const objeto = valor as Record<string, unknown>;
    partes.push('{');
    // `sort` ordena por unidades de código UTF-16, que es el orden que exige JCS.
    Object.keys(objeto)
      .sort()
      .forEach((clave, posicion) => {
        if (posicion > 0) partes.push(',');
        partes.push(cadena(clave), ':');
        escribir(objeto[clave], partes);
      });
    partes.push('}');
  }
}

/** JSON canónico RFC 8785 de un valor JSON. */
export function canonizar(valor: unknown): string {
  const partes: string[] = [];
  escribir(valor, partes);
  return partes.join('');
}

/** JSON canónico del documento sin la propiedad raíz `generado` (la entrada del hash). */
export function canonicoSinGenerado(documento: Record<string, unknown>): string {
  return canonizar(Object.fromEntries(Object.entries(documento).filter(([clave]) => clave !== 'generado')));
}

const codificador = new TextEncoder();

/** Cantidad de bytes UTF-8 del texto (un sustituto suelto cuenta como U+FFFD, igual que Python). */
export function bytesUtf8(texto: string): number {
  return codificador.encode(texto).length;
}

/** SHA-256 hexadecimal minúscula de un texto, con Web Crypto (Node 22 y navegadores). */
export async function sha256Hex(texto: string): Promise<string> {
  const resumen = await crypto.subtle.digest('SHA-256', codificador.encode(texto));
  return Array.from(new Uint8Array(resumen), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Hash de idempotencia: SHA-256 del JSON canónico del documento sin `generado`. */
export function calcularHash(documento: Record<string, unknown>): Promise<string> {
  return sha256Hex(canonicoSinGenerado(documento));
}

/**
 * JSON canónico (sin `generado`) y si supera el tope de 5 MiB.
 * Si el documento no tiene forma canónica (NaN, infinitos) devuelve `canonico: null`.
 */
export function canonicoAcotado(documento: Record<string, unknown>): {
  canonico: string | null;
  excede: boolean;
} {
  try {
    const canonico = canonicoSinGenerado(documento);
    return { canonico, excede: bytesUtf8(canonico) > LIMITE_SNAPSHOT_BYTES };
  } catch {
    return { canonico: null, excede: false };
  }
}
