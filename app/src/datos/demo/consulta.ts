/**
 * Ejecutor de consultas del cliente demo: implementa en memoria el subconjunto de PostgREST que define
 * `ClienteDatos`. Lo que no soporta (relaciones incrustadas en `select`, operadores desconocidos,
 * columnas inexistentes) falla de forma explícita en lugar de devolver datos distintos de los reales.
 */

import type { Consulta, ErrorDatos, OpcionesOrden, OpcionesSelect, RespuestaDatos, ValorFiltro } from '../cliente';

type Fila = Record<string, unknown>;

export interface ContextoConsulta {
  tabla: string;
  /** Filas que el usuario puede leer (ya filtradas por alcance). */
  visibles: () => Fila[];
  /** Todas las filas de la tabla, para mutar en memoria. */
  almacen: () => Fila[];
  puedeLeer: (fila: Fila) => boolean;
  /** Sin `fila`, permiso sobre la tabla; con `fila`, permiso sobre esa fila (políticas por fila). */
  puedeEscribir: (fila?: Fila) => boolean;
  /** Si la tabla tiene columna `id` (se genera al insertar aunque la tabla esté vacía). */
  tieneId?: boolean;
  /** Se llama tras una mutación para que los observadores del cliente se enteren. */
  alMutar: () => void;
}

const ISO = /^\d{4}-\d{2}-\d{2}T/;

function error(message: string, code: string | null = null): ErrorDatos {
  return { message, code, esRed: false };
}

function comoTiempo(valor: unknown): number | null {
  return typeof valor === 'string' && ISO.test(valor) ? new Date(valor).getTime() : null;
}

/** Orden de PostgreSQL para los tipos del tablero: números, fechas ISO y texto. */
function comparar(a: unknown, b: unknown): number {
  const ta = comoTiempo(a);
  const tb = comoTiempo(b);
  if (ta !== null && tb !== null) return ta - tb;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  const sa = texto(a);
  const sb = texto(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor : typeof valor === 'number' || typeof valor === 'boolean' ? String(valor) : JSON.stringify(valor);
}

function igual(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  const ta = comoTiempo(a);
  const tb = comoTiempo(b);
  if (ta !== null && tb !== null) return ta === tb;
  return texto(a) === texto(b);
}

const escaparRegex = (c: string): string => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function aExpresionRegular(patron: string): RegExp {
  let fuente = '';
  for (let i = 0; i < patron.length; i += 1) {
    const c = patron.charAt(i);
    // La barra invertida escapa el comodín siguiente (como en PostgreSQL).
    if (c === '\\' && i + 1 < patron.length) {
      i += 1;
      fuente += escaparRegex(patron.charAt(i));
    } else if (c === '%') fuente += '.*';
    else if (c === '_') fuente += '.';
    else fuente += escaparRegex(c);
  }
  return new RegExp(`^${fuente}$`, 'is');
}

type Operacion = 'select' | 'insert' | 'update' | 'upsert' | 'delete';

interface Estado {
  operacion: Operacion;
  columnas: string;
  opcionesSelect: OpcionesSelect;
  predicados: ((fila: Fila) => boolean)[];
  columnasUsadas: string[];
  orden: { columna: string; ascendente: boolean; nullsPrimero: boolean }[];
  rango: [number, number] | null;
  limite: number | null;
  valores: unknown;
  onConflict: string | null;
  devuelve: boolean;
}

function copiar<T>(valor: T): T {
  return structuredClone(valor);
}

export function crearConsultaDemo<T>(contexto: ContextoConsulta): Consulta<T> {
  const estado: Estado = {
    operacion: 'select',
    columnas: '*',
    opcionesSelect: {},
    predicados: [],
    columnasUsadas: [],
    orden: [],
    rango: null,
    limite: null,
    valores: null,
    onConflict: null,
    devuelve: true,
  };

  const agregar = (columna: string, predicado: (fila: Fila) => boolean): void => {
    estado.columnasUsadas.push(columna);
    estado.predicados.push(predicado);
  };

  function ejecutar(): RespuestaDatos<unknown[]> {
    try {
      return ejecutarInterno();
    } catch (e) {
      if (e instanceof ErrorDemo) return { data: null, error: error(e.message, e.code), count: null };
      throw e;
    }
  }

  function validarColumnas(muestra: Fila | undefined, columnas: readonly string[]): void {
    if (muestra === undefined) return;
    for (const c of columnas) {
      if (!(c in muestra)) throw new ErrorDemo(`La columna ${contexto.tabla}.${c} no existe`, '42703');
    }
  }

  function ejecutarInterno(): RespuestaDatos<unknown[]> {
    const muestra = contexto.almacen()[0];
    validarColumnas(muestra, estado.columnasUsadas);

    if (estado.operacion === 'insert' || estado.operacion === 'upsert') return insertar();

    const coincidentes = contexto.visibles().filter((f) => estado.predicados.every((p) => p(f)));
    // Como el USING de las políticas de UPDATE y DELETE: las filas que no se pueden escribir no se tocan.
    const escribibles = (): Fila[] => coincidentes.filter((f) => contexto.puedeEscribir(f));

    if (estado.operacion === 'update') {
      if (!contexto.puedeEscribir()) return denegado();
      const cambios = estado.valores as Fila;
      validarColumnas(muestra, Object.keys(cambios));
      const afectadas = escribibles().map((fila) => Object.assign(fila, copiar(cambios)));
      contexto.alMutar();
      return respuestaDeMutacion(afectadas);
    }
    if (estado.operacion === 'delete') {
      if (!contexto.puedeEscribir()) return denegado();
      const almacen = contexto.almacen();
      const borradas = escribibles();
      const quitar = new Set(borradas);
      for (let i = almacen.length - 1; i >= 0; i -= 1) {
        const fila = almacen[i];
        if (fila !== undefined && quitar.has(fila)) almacen.splice(i, 1);
      }
      contexto.alMutar();
      return respuestaDeMutacion(borradas);
    }

    // select
    const ordenadas = ordenar(coincidentes);
    const total = ordenadas.length;
    let pagina = ordenadas;
    if (estado.rango !== null) pagina = ordenadas.slice(estado.rango[0], estado.rango[1] + 1);
    if (estado.limite !== null) pagina = pagina.slice(0, estado.limite);
    const count = estado.opcionesSelect.count === 'exact' ? total : null;
    if (estado.opcionesSelect.head === true) return { data: null, error: null, count };
    return { data: proyectar(pagina), error: null, count };
  }

  function denegado(): RespuestaDatos<unknown[]> {
    return {
      data: null,
      error: error(`permiso denegado para la tabla ${contexto.tabla}`, '42501'),
      count: null,
    };
  }

  function insertar(): RespuestaDatos<unknown[]> {
    if (!contexto.puedeEscribir()) return denegado();
    const entrantes = (Array.isArray(estado.valores) ? estado.valores : [estado.valores]) as Fila[];
    const almacen = contexto.almacen();
    const muestra = almacen[0];
    const resultado: Fila[] = [];
    for (const entrante of entrantes) {
      validarColumnas(muestra, Object.keys(entrante));
      const fila = copiar(entrante);
      // Como el WITH CHECK de la política de INSERT.
      if (!contexto.puedeEscribir(fila)) return denegado();
      if (estado.operacion === 'upsert') {
        const clave = estado.onConflict ?? 'id';
        const columnas = clave.split(',').map((c) => c.trim());
        const existente = almacen.find((f) => columnas.every((c) => igual(f[c], fila[c])));
        if (existente !== undefined) {
          Object.assign(existente, fila);
          resultado.push(existente);
          continue;
        }
      }
      const conId = muestra === undefined ? contexto.tieneId === true : 'id' in muestra;
      if (conId && fila.id === undefined) fila.id = crypto.randomUUID();
      almacen.push(fila);
      resultado.push(fila);
    }
    contexto.alMutar();
    return respuestaDeMutacion(resultado);
  }

  function respuestaDeMutacion(filas: Fila[]): RespuestaDatos<unknown[]> {
    return { data: estado.devuelve ? proyectar(filas) : null, error: null, count: null };
  }

  function ordenar(filas: Fila[]): Fila[] {
    if (estado.orden.length === 0) return filas;
    return [...filas].sort((a, b) => {
      for (const { columna, ascendente, nullsPrimero } of estado.orden) {
        const va = a[columna] ?? null;
        const vb = b[columna] ?? null;
        if (va === null && vb === null) continue;
        if (va === null) return nullsPrimero ? -1 : 1;
        if (vb === null) return nullsPrimero ? 1 : -1;
        const c = comparar(va, vb);
        if (c !== 0) return ascendente ? c : -c;
      }
      return 0;
    });
  }

  function proyectar(filas: Fila[]): unknown[] {
    const pedidas = estado.columnas.trim();
    if (pedidas === '*' || pedidas === '') return filas.map(copiar);
    if (pedidas.includes('(')) {
      throw new ErrorDemo('El cliente demo no soporta relaciones incrustadas en select', 'PGRST100');
    }
    const columnas = pedidas.split(',').map((c) => c.trim());
    validarColumnas(contexto.almacen()[0], columnas);
    return filas.map((f) => Object.fromEntries(columnas.map((c) => [c, copiar(f[c] ?? null)])));
  }

  const consulta: Consulta<T> = {
    select: (columnas = '*', opciones = {}) => {
      if (estado.operacion === 'select') {
        estado.columnas = columnas;
        estado.opcionesSelect = opciones;
      } else {
        // `.insert(...).select()` devuelve las filas afectadas.
        estado.columnas = columnas;
        estado.devuelve = true;
      }
      return consulta;
    },
    eq: (c, v) => {
      agregar(c, (f) => igual(f[c], v));
      return consulta;
    },
    neq: (c, v) => {
      agregar(c, (f) => f[c] !== null && f[c] !== undefined && !igual(f[c], v));
      return consulta;
    },
    gt: (c, v) => {
      agregar(c, (f) => f[c] !== null && f[c] !== undefined && comparar(f[c], v) > 0);
      return consulta;
    },
    gte: (c, v) => {
      agregar(c, (f) => f[c] !== null && f[c] !== undefined && comparar(f[c], v) >= 0);
      return consulta;
    },
    lt: (c, v) => {
      agregar(c, (f) => f[c] !== null && f[c] !== undefined && comparar(f[c], v) < 0);
      return consulta;
    },
    lte: (c, v) => {
      agregar(c, (f) => f[c] !== null && f[c] !== undefined && comparar(f[c], v) <= 0);
      return consulta;
    },
    in: (c, valores: readonly ValorFiltro[]) => {
      agregar(c, (f) => valores.some((v) => igual(f[c], v)));
      return consulta;
    },
    ilike: (c, patron) => {
      const expresion = aExpresionRegular(patron);
      agregar(c, (f) => typeof f[c] === 'string' && expresion.test(f[c]));
      return consulta;
    },
    is: (c, v) => {
      agregar(c, (f) => (v === null ? (f[c] ?? null) === null : f[c] === v));
      return consulta;
    },
    order: (columna, opciones: OpcionesOrden = {}) => {
      const ascendente = opciones.ascending ?? true;
      estado.columnasUsadas.push(columna);
      // PostgreSQL: los nulos van al final en ascendente y al principio en descendente.
      estado.orden.push({ columna, ascendente, nullsPrimero: opciones.nullsFirst ?? !ascendente });
      return consulta;
    },
    range: (desde, hasta) => {
      estado.rango = [desde, hasta];
      return consulta;
    },
    limit: (cantidad) => {
      estado.limite = cantidad;
      return consulta;
    },
    insert: (valores) => {
      estado.operacion = 'insert';
      estado.valores = valores;
      estado.devuelve = false;
      return consulta;
    },
    update: (valores) => {
      estado.operacion = 'update';
      estado.valores = valores;
      estado.devuelve = false;
      return consulta;
    },
    upsert: (valores, opciones) => {
      estado.operacion = 'upsert';
      estado.valores = valores;
      estado.onConflict = opciones?.onConflict ?? null;
      estado.devuelve = false;
      return consulta;
    },
    delete: () => {
      estado.operacion = 'delete';
      estado.devuelve = false;
      return consulta;
    },
    maybeSingle: () => ({
      then: (alCumplir, alRechazar) => {
        const respuesta = ejecutar();
        let final: RespuestaDatos<T>;
        if (respuesta.error !== null) final = { data: null, error: respuesta.error, count: null };
        else if ((respuesta.data?.length ?? 0) > 1) {
          final = { data: null, error: error('Se esperaba una fila y hay más de una', 'PGRST116'), count: null };
        } else final = { data: (respuesta.data?.[0] ?? null) as T | null, error: null, count: null };
        return Promise.resolve(final).then(alCumplir, alRechazar);
      },
    }),
    then: (alCumplir, alRechazar) =>
      Promise.resolve(ejecutar() as RespuestaDatos<T[]>).then(alCumplir, alRechazar),
  };
  return consulta;
}

class ErrorDemo extends Error {
  readonly code: string | null;

  constructor(mensaje: string, code: string | null) {
    super(mensaje);
    this.code = code;
  }
}
