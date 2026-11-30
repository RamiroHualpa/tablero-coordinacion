/**
 * Extracción de los parámetros editables de un documento de reglas. Recorre `condiciones[*].si` y
 * `nota_final` y produce descriptores `{ ruta, tipo, valor, min, max, etiqueta }`. Los operadores que no
 * se conocen se informan como «no editables»: el simulador sigue funcionando con las reglas tal cual.
 */

import { OPERADORES } from '../../../reglas';
import type { ActividadCatalogo } from '../../../reglas';

export type Camino = readonly (string | number)[];

interface Base {
  /** Identificador estable (el camino al valor dentro de las reglas vigentes). */
  id: string;
  /** Condición o sección a la que pertenece (para agrupar en el panel). */
  grupo: string;
  etiqueta: string;
}

export interface ParametroNumerico extends Base {
  tipo: 'nota_min' | 'cantidad_min' | 'al_menos_n' | 'peso' | 'aprobacion_min';
  camino: Camino;
  valor: number;
  min: number;
  max: number;
  paso: number;
  /** Clave de actividad (solo `aprobacion_min`, que no vive en las reglas sino en el catálogo). */
  clave?: string;
}

export interface ParametroClaves extends Base {
  tipo: 'claves';
  /** Camino al arreglo de operandos de `todas`, `alguna` o `al_menos`. */
  camino: Camino;
  /** Claves de los operandos `aprobada` de la lista. */
  valor: string[];
}

export interface ParametroIncluida extends Base {
  tipo: 'incluida';
  clave: string;
  valor: boolean;
}

export type Parametro = ParametroNumerico | ParametroClaves | ParametroIncluida;
export type ValorParametro = number | string[] | boolean;

export interface NoEditable {
  ruta: string;
  grupo: string;
  operador: string;
}

export interface ParametrosExtraidos {
  parametros: Parametro[];
  noEditables: NoEditable[];
}

type Objeto = Record<string, unknown>;
const esObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);
const camino = (...partes: (string | number)[]): string => partes.join('.');

function etiquetaDeComponente(c: unknown): string {
  if (typeof c === 'string') return c;
  if (esObjeto(c) && Array.isArray(c.promedio)) return `promedio de ${(c.promedio as unknown[]).map(String).join(', ')}`;
  return 'componente';
}

function visitar(expr: unknown, ruta: Camino, grupo: string, salida: ParametrosExtraidos, catalogo: readonly ActividadCatalogo[]): void {
  if (!esObjeto(expr)) return;
  const claves = Object.keys(expr);
  const operador = claves[0];
  if (claves.length !== 1 || operador === undefined) return;
  const rutaTexto = ruta.join('.');
  if (!(OPERADORES as readonly string[]).includes(operador)) {
    salida.noEditables.push({ ruta: rutaTexto, grupo, operador });
    return;
  }
  const argumento = expr[operador];
  switch (operador) {
    case 'todas':
    case 'alguna': {
      if (!Array.isArray(argumento)) return;
      const lista = argumento as unknown[];
      const cual = [...ruta, operador];
      salida.parametros.push({
        id: camino(...cual),
        tipo: 'claves',
        grupo,
        etiqueta: operador === 'todas' ? 'Actividades que se exigen todas' : 'Actividades de las que alcanza una',
        camino: cual,
        valor: lista.flatMap((h) => (esObjeto(h) && typeof h.aprobada === 'string' ? [h.aprobada] : [])),
      });
      lista.forEach((h, i) => {
        visitar(h, [...cual, i], grupo, salida, catalogo);
      });
      return;
    }
    case 'al_menos': {
      if (!Array.isArray(argumento) || argumento.length !== 2) return;
      const [n, lista] = argumento as [unknown, unknown];
      const base = [...ruta, 'al_menos'];
      if (typeof n === 'number' && Array.isArray(lista)) {
        salida.parametros.push({
          id: camino(...base, 0),
          tipo: 'al_menos_n',
          grupo,
          etiqueta: 'Cuántas de la lista alcanzan',
          camino: [...base, 0],
          valor: n,
          min: 0,
          max: Math.max(lista.length, n),
          paso: 1,
        });
      }
      if (Array.isArray(lista)) {
        salida.parametros.push({
          id: camino(...base, 1),
          tipo: 'claves',
          grupo,
          etiqueta: 'Actividades de la lista «al menos»',
          camino: [...base, 1],
          valor: (lista as unknown[]).flatMap((h) => (esObjeto(h) && typeof h.aprobada === 'string' ? [h.aprobada] : [])),
        });
        (lista as unknown[]).forEach((h, i) => {
          visitar(h, [...base, 1, i], grupo, salida, catalogo);
        });
      }
      return;
    }
    case 'no':
      visitar(argumento, [...ruta, 'no'], grupo, salida, catalogo);
      return;
    case 'nota_min': {
      if (!Array.isArray(argumento) || typeof argumento[1] !== 'number') return;
      const clave = String(argumento[0]);
      const cual = [...ruta, 'nota_min', 1];
      salida.parametros.push({
        id: camino(...cual),
        tipo: 'nota_min',
        grupo,
        etiqueta: `Nota mínima de «${clave}» (% del máximo)`,
        camino: cual,
        valor: argumento[1],
        min: 0,
        max: 100,
        paso: 5,
      });
      return;
    }
    case 'cantidad_aprobadas': {
      if (!esObjeto(argumento) || typeof argumento.min !== 'number') return;
      const tipo = String(argumento.tipo);
      const disponibles = catalogo.filter((a) => a.tipo === tipo && a.incluida).length;
      const cual = [...ruta, 'cantidad_aprobadas', 'min'];
      salida.parametros.push({
        id: camino(...cual),
        tipo: 'cantidad_min',
        grupo,
        etiqueta: `Cantidad mínima de actividades «${tipo}» aprobadas`,
        camino: cual,
        valor: argumento.min,
        min: 1,
        max: Math.max(disponibles, argumento.min, 1),
        paso: 1,
      });
      return;
    }
    default:
      // aprobada, desaprobada, entregada, condicion: sin parámetros propios.
  }
}

/** Extrae los parámetros modificables de las reglas y de las actividades del catálogo. */
export function extraerParametros(reglas: unknown, catalogo: readonly ActividadCatalogo[]): ParametrosExtraidos {
  const salida: ParametrosExtraidos = { parametros: [], noEditables: [] };
  if (esObjeto(reglas)) {
    const condiciones: unknown[] = Array.isArray(reglas.condiciones) ? reglas.condiciones : [];
    condiciones.forEach((c, i) => {
      if (!esObjeto(c)) return;
      const grupo = typeof c.nombre === 'string' ? c.nombre : typeof c.id === 'string' ? c.id : `Condición ${String(i + 1)}`;
      visitar(c.si, ['condiciones', i, 'si'], grupo, salida, catalogo);
    });
    const nota = reglas.nota_final;
    if (esObjeto(nota) && Array.isArray(nota.ponderada)) {
      (nota.ponderada as unknown[]).forEach((par, i) => {
        if (!Array.isArray(par) || typeof par[1] !== 'number') return;
        const cual = ['nota_final', 'ponderada', i, 1];
        salida.parametros.push({
          id: camino(...cual),
          tipo: 'peso',
          grupo: 'Nota final',
          etiqueta: `Peso de ${etiquetaDeComponente(par[0])}`,
          camino: cual,
          valor: par[1],
          min: 0,
          max: 1,
          paso: 0.05,
        });
      });
    }
  }
  for (const a of catalogo) {
    if (a.aprobacion_etiquetas === null && a.aprobacion_min !== null) {
      salida.parametros.push({
        id: `act:${a.clave}:aprobacion_min`,
        tipo: 'aprobacion_min',
        grupo: 'Actividades (simulado, sin tocar la tabla)',
        etiqueta: `Aprobación mínima de «${a.clave}» (puntos)`,
        camino: [],
        clave: a.clave,
        valor: a.aprobacion_min,
        min: 0,
        max: a.nota_max ?? Math.max(100, a.aprobacion_min),
        paso: 1,
      });
    }
    salida.parametros.push({
      id: `act:${a.clave}:incluida`,
      tipo: 'incluida',
      grupo: 'Actividades (simulado, sin tocar la tabla)',
      etiqueta: `«${a.clave}» cuenta en las reglas`,
      clave: a.clave,
      valor: a.incluida,
    });
  }
  return salida;
}
