/**
 * Serialización propia (sin dependencias) de los parámetros del hash: `#/ruta?carrera=TUP&comision=a,b`.
 *
 * Cada valor se codifica con `encodeURIComponent` (así una coma o un `&` dentro de un valor se vuelven
 * `%2C` y `%26`) y los valores de una lista se unen con comas SIN volver a escapar: una sola capa de
 * escape, sin ambigüedad y con URL legibles. Las selecciones cruzadas usan el prefijo `x.`.
 */

export const PREFIJO_SELECCION = 'x.';

/** Parámetros crudos: la clave decodificada y el valor tal como viaja en la URL (codificado). */
export type ParametrosCrudos = Map<string, string>;

function decodificar(texto: string): string {
  try {
    return decodeURIComponent(texto.replace(/\+/g, ' '));
  } catch {
    return texto;
  }
}

/** Lee `?a=1&b=x,y` (con o sin el `?` inicial). Si una clave se repite, gana la última. */
export function leerParametros(search: string): ParametrosCrudos {
  const resultado: ParametrosCrudos = new Map();
  const texto = search.startsWith('?') ? search.slice(1) : search;
  if (texto === '') return resultado;
  for (const par of texto.split('&')) {
    if (par === '') continue;
    const igual = par.indexOf('=');
    const clave = decodificar(igual === -1 ? par : par.slice(0, igual));
    const valor = igual === -1 ? '' : par.slice(igual + 1);
    if (clave !== '') resultado.set(clave, valor);
  }
  return resultado;
}

/** Escribe los parámetros como `?a=1&b=x,y` (cadena vacía si no hay ninguno). */
export function escribirParametros(parametros: ParametrosCrudos): string {
  const partes: string[] = [];
  for (const [clave, valor] of parametros) {
    if (valor === '') continue;
    partes.push(`${encodeURIComponent(clave).replace(/%2E/gi, '.')}=${valor}`);
  }
  return partes.length === 0 ? '' : `?${partes.join('&')}`;
}

export function codificarValor(valor: string): string {
  return encodeURIComponent(valor);
}

export function decodificarValor(crudo: string): string {
  return decodificar(crudo);
}

/** Lista → valor de parámetro (`a,b`), con escape de comas y símbolos dentro de cada elemento. */
export function codificarLista(valores: readonly string[]): string {
  return valores.map(codificarValor).join(',');
}

/** Valor de parámetro → lista, sin elementos vacíos ni repetidos. */
export function decodificarLista(crudo: string | undefined): string[] {
  if (crudo === undefined || crudo === '') return [];
  const vistos = new Set<string>();
  for (const parte of crudo.split(',')) {
    const valor = decodificar(parte);
    if (valor !== '') vistos.add(valor);
  }
  return [...vistos];
}

export function esClaveDeSeleccion(clave: string): boolean {
  return clave.startsWith(PREFIJO_SELECCION) && clave.length > PREFIJO_SELECCION.length;
}

/** Quita de la búsqueda las selecciones `x.*` y conserva el resto (filtros globales, etc.). */
export function sinSelecciones(search: string): string {
  const parametros = leerParametros(search);
  for (const clave of [...parametros.keys()]) {
    if (esClaveDeSeleccion(clave)) parametros.delete(clave);
  }
  return escribirParametros(parametros);
}
