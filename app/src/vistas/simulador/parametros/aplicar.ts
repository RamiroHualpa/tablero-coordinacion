/**
 * Aplicación de cambios sobre las reglas: devuelve un clon (`structuredClone`) con los valores simulados;
 * las reglas vigentes y la tabla de actividades nunca se tocan. Los cambios por actividad
 * (`aprobacion_min`, `incluida`) son sustituciones sobre una copia del catálogo que recibe el evaluador.
 */

import type { ActividadCatalogo } from '../../../reglas';
import type { Parametro, ParametroClaves, ValorParametro } from './extraer';

export type Cambios = Readonly<Record<string, ValorParametro>>;

type Objeto = Record<string, unknown>;
const esObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);

function poner(raiz: unknown, camino: readonly (string | number)[], valor: unknown): void {
  let actual: unknown = raiz;
  for (const parte of camino.slice(0, -1)) {
    actual = (actual as Record<string | number, unknown> | undefined)?.[parte];
  }
  const ultima = camino[camino.length - 1];
  if (ultima === undefined || actual === undefined || actual === null || typeof actual !== 'object') return;
  (actual as Record<string | number, unknown>)[ultima] = valor;
}

function leer(raiz: unknown, camino: readonly (string | number)[]): unknown {
  let actual: unknown = raiz;
  for (const parte of camino) actual = (actual as Record<string | number, unknown> | undefined)?.[parte];
  return actual;
}

/** Lista nueva: conserva los operandos que no son `aprobada` y reemplaza los `aprobada` por `claves`. */
function reemplazarClaves(lista: unknown[], claves: readonly string[]): unknown[] {
  const quedan = new Set(claves);
  const presentes = new Set<string>();
  const resultado: unknown[] = [];
  for (const h of lista) {
    if (esObjeto(h) && typeof h.aprobada === 'string') {
      if (quedan.has(h.aprobada) && !presentes.has(h.aprobada)) {
        presentes.add(h.aprobada);
        resultado.push(h);
      }
    } else {
      resultado.push(h);
    }
  }
  for (const k of claves) if (!presentes.has(k)) resultado.push({ aprobada: k });
  return resultado;
}

/** Clon de las reglas con los cambios de valor y de listas de claves. */
export function aplicarCambios(reglas: unknown, parametros: readonly Parametro[], cambios: Cambios): unknown {
  const clon = structuredClone(reglas);
  const porId = new Map(parametros.map((p) => [p.id, p]));
  const listas: { p: ParametroClaves; claves: string[] }[] = [];
  for (const [id, valor] of Object.entries(cambios)) {
    const p = porId.get(id);
    if (p === undefined) continue;
    if (p.tipo === 'claves') {
      if (Array.isArray(valor)) listas.push({ p, claves: valor });
    } else if (p.tipo !== 'incluida' && p.tipo !== 'aprobacion_min' && typeof valor === 'number') {
      poner(clon, p.camino, valor);
    }
  }
  // Primero los valores (con los índices originales), después las listas, de la más profunda a la más superficial.
  listas.sort((a, b) => b.p.camino.length - a.p.camino.length);
  for (const { p, claves } of listas) {
    const actual = leer(clon, p.camino);
    if (Array.isArray(actual)) poner(clon, p.camino, reemplazarClaves(actual as unknown[], claves));
  }
  return clon;
}

/** Copia del catálogo con las sustituciones simuladas de `aprobacion_min` e `incluida`. */
export function aplicarActividades(catalogo: readonly ActividadCatalogo[], parametros: readonly Parametro[], cambios: Cambios): ActividadCatalogo[] {
  const porClave = new Map(catalogo.map((a) => [a.clave, { ...a }]));
  for (const p of parametros) {
    const valor = cambios[p.id];
    if (valor === undefined) continue;
    if (p.tipo === 'aprobacion_min' && typeof valor === 'number' && p.clave !== undefined) {
      const a = porClave.get(p.clave);
      if (a !== undefined) a.aprobacion_min = valor;
    } else if (p.tipo === 'incluida' && typeof valor === 'boolean') {
      const a = porClave.get(p.clave);
      if (a !== undefined) a.incluida = valor;
    }
  }
  return catalogo.map((a) => porClave.get(a.clave) ?? a);
}

/** Valor vigente de un parámetro (para mostrarlo junto al simulado). */
export function valorVigente(p: Parametro): ValorParametro {
  return p.valor;
}

/** ¿Es distinto el valor simulado del vigente? */
export function cambio(p: Parametro, cambios: Cambios): boolean {
  const v = cambios[p.id];
  if (v === undefined) return false;
  if (Array.isArray(v) && Array.isArray(p.valor)) {
    const a = [...v].sort();
    const b = [...p.valor].sort();
    return a.length !== b.length || a.some((x, i) => x !== b[i]);
  }
  return v !== p.valor;
}
