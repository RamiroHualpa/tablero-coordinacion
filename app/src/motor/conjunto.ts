import { en, pedir } from './acceso';
import { calcularGrupo, esIncluida, nombreDeMedida } from './medidas';
import type {
  Categoria,
  ConsultaAgrupar,
  Fila,
  FilaAgrupada,
  Medida,
  OpcionesConjunto,
  Predicado,
  ResultadoAgrupar,
} from './tipos';

interface DimensionIndexada {
  /** Código entero de la categoría de cada fila (posición en `filas` original). */
  readonly codigos: Int32Array;
  readonly categorias: readonly Categoria[];
  readonly codigoDe: ReadonlyMap<Categoria, number>;
}

interface Base<F extends object> {
  readonly filas: readonly F[];
  readonly derivadas: Readonly<Record<string, (fila: F) => unknown>>;
  readonly dimensiones: Map<string, DimensionIndexada>;
}

function aCategoria(valor: unknown): Categoria {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'string' || typeof valor === 'boolean') return valor;
  if (typeof valor === 'number') return Number.isNaN(valor) ? null : valor;
  if (valor instanceof Date) return valor.toISOString();
  return JSON.stringify(valor);
}

function rango(c: Categoria): number {
  if (c === null) return 3;
  if (typeof c === 'number') return 0;
  if (typeof c === 'string') return 1;
  return 2;
}

function compararCategorias(a: Categoria, b: Categoria): number {
  const ra = rango(a);
  const rb = rango(b);
  if (ra !== rb) return ra - rb;
  if (a === null || b === null) return 0;
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * Conjunto de filas con dimensiones indexadas (un entero por categoría, calculado una sola vez
 * por dimensión y compartido entre los conjuntos derivados de `filtrar`).
 * Es inmutable: `filtrar` devuelve otro conjunto.
 */
export class Conjunto<F extends object = Fila> {
  readonly #base: Base<F>;
  /** Posiciones seleccionadas dentro de `#base.filas`; `null` = todas. */
  readonly #seleccion: Uint32Array | null;

  constructor(base: Base<F>, seleccion: Uint32Array | null) {
    this.#base = base;
    this.#seleccion = seleccion;
  }

  get tamano(): number {
    return this.#seleccion ? this.#seleccion.length : this.#base.filas.length;
  }

  /** Filas del conjunto actual, en el orden original. */
  filas(): F[] {
    const { filas } = this.#base;
    if (!this.#seleccion) return [...filas];
    return Array.from(this.#seleccion, (i) => en(filas, i));
  }

  /** Categorías distintas presentes en el conjunto actual para una dimensión (ordenadas, `null` al final). */
  categorias(dimension: string): Categoria[] {
    const dim = this.#dimension(dimension);
    const vistos = new Set<number>();
    this.#recorrer((i) => vistos.add(en(dim.codigos, i)));
    return [...vistos].map((c) => dim.categorias[c] as Categoria).sort(compararCategorias);
  }

  /** Aplica todos los predicados (Y lógico). Con una lista vacía devuelve un conjunto equivalente. */
  filtrar(predicados: Predicado<F> | readonly Predicado<F>[]): Conjunto<F> {
    const lista: readonly Predicado<F>[] = Array.isArray(predicados)
      ? (predicados as readonly Predicado<F>[])
      : [predicados as Predicado<F>];
    const filas = this.#base.filas;
    const pruebas = lista.map((p): ((i: number) => boolean) => {
      if (typeof p === 'function') return (i) => p(en(filas, i));
      const dim = this.#dimension(p.dimension);
      const codigos = new Set<number>();
      for (const valor of p.en) {
        const codigo = dim.codigoDe.get(aCategoria(valor));
        if (codigo !== undefined) codigos.add(codigo);
      }
      return (i) => codigos.has(en(dim.codigos, i));
    });
    const salida: number[] = [];
    this.#recorrer((i) => {
      for (const prueba of pruebas) if (!prueba(i)) return;
      salida.push(i);
    });
    return new Conjunto(this.#base, Uint32Array.from(salida));
  }

  /**
   * Agrupa por una o más dimensiones y calcula las medidas. Solo existen los grupos con al
   * menos una fila (no se inventan combinaciones vacías), ordenados por categoría con `null`
   * al final. Con `por: []` devuelve siempre un único grupo.
   */
  agrupar(consulta: ConsultaAgrupar<F>): ResultadoAgrupar {
    const nombresDim = typeof consulta.por === 'string' ? [consulta.por] : [...consulta.por];
    const medidas: readonly Medida<F>[] = consulta.medidas;
    const nombres = medidas.map((m) => nombreDeMedida(m));
    if (new Set(nombres).size !== nombres.length) {
      throw new Error(`Nombres de medida repetidos: ${nombres.join(', ')}`);
    }
    const dims = nombresDim.map((n) => this.#dimension(n));
    let capacidad = 1;
    for (const d of dims) capacidad *= Math.max(d.categorias.length, 1);
    if (!Number.isSafeInteger(capacidad)) throw new Error('Demasiadas combinaciones de dimensiones');

    const grupos = new Map<number, number[]>();
    this.#recorrer((i) => {
      let clave = 0;
      for (const d of dims) clave = clave * d.categorias.length + en(d.codigos, i);
      const g = grupos.get(clave);
      if (g) g.push(i);
      else grupos.set(clave, [i]);
    });
    if (dims.length === 0 && grupos.size === 0) grupos.set(0, []);

    const decodificar = (clave: number): Categoria[] => {
      const salida = new Array<Categoria>(dims.length);
      let resto = clave;
      for (let k = dims.length - 1; k >= 0; k--) {
        const d = en(dims, k);
        salida[k] = d.categorias[resto % d.categorias.length] as Categoria;
        resto = Math.floor(resto / d.categorias.length);
      }
      return salida;
    };
    // El grupo padre de una clave compuesta es la clave sin su última dimensión (con una sola
    // dimensión, todos comparten el padre 0: el total).
    const ultimo = dims.length > 0 ? en(dims, dims.length - 1).categorias.length : 1;
    const padreDe = (clave: number): number => Math.floor(clave / ultimo);

    const ordenados = [...grupos.keys()]
      .map((clave) => ({ clave, categorias: decodificar(clave) }))
      .sort((a, b) => {
        for (let k = 0; k < dims.length; k++) {
          const c = compararCategorias(a.categorias[k] as Categoria, b.categorias[k] as Categoria);
          if (c !== 0) return c;
        }
        return 0;
      });

    const descartadas: Record<string, number> = {};
    for (const n of nombres) descartadas[n] = 0;
    const totalesPadre = new Map<string, Map<number, number>>();
    const propias = new Map<number, Record<string, number | null>>();
    const calculados = new Map<number, Record<string, number | null>>();
    const filasBase = this.#base.filas;

    for (const { clave } of ordenados) {
      const indices = pedir(grupos, clave);
      const filasGrupo = indices.map((i) => en(filasBase, i));
      const valores: Record<string, number | null> = {};
      const bases: Record<string, number | null> = {};
      medidas.forEach((m, j) => {
        const nombre = en(nombres, j);
        if (!esIncluida(m)) {
          valores[nombre] = m.reducir(filasGrupo);
          return;
        }
        const r = calcularGrupo(m, filasGrupo);
        descartadas[nombre] = (descartadas[nombre] ?? 0) + r.descartadas;
        if (m.tipo === 'porcentaje') {
          bases[nombre] = r.valor;
          let porPadre = totalesPadre.get(nombre);
          if (!porPadre) totalesPadre.set(nombre, (porPadre = new Map<number, number>()));
          const padre = padreDe(clave);
          porPadre.set(padre, (porPadre.get(padre) ?? 0) + (r.valor ?? 0));
        } else {
          valores[nombre] = r.valor;
        }
      });
      calculados.set(clave, valores);
      propias.set(clave, bases);
    }

    const filas: FilaAgrupada[] = ordenados.map(({ clave, categorias }) => {
      const valores = pedir(calculados, clave);
      const bases = pedir(propias, clave);
      for (const nombre of Object.keys(bases)) {
        const total = totalesPadre.get(nombre)?.get(padreDe(clave)) ?? 0;
        valores[nombre] = total === 0 ? null : ((bases[nombre] ?? 0) / total) * 100;
      }
      // Reordena las claves según el orden declarado de las medidas.
      const ordenadas: Record<string, number | null> = {};
      for (const n of nombres) ordenadas[n] = valores[n] ?? null;
      const claveFila: Record<string, Categoria> = {};
      nombresDim.forEach((n, k) => {
        claveFila[n] = categorias[k] as Categoria;
      });
      return { clave: claveFila, valores: ordenadas, filas: pedir(grupos, clave).length };
    });

    return { filas, descartadas, filasEntrada: this.tamano };
  }

  #recorrer(accion: (indice: number) => void): void {
    if (this.#seleccion) {
      for (const i of this.#seleccion) accion(i);
    } else {
      for (let i = 0; i < this.#base.filas.length; i++) accion(i);
    }
  }

  #dimension(nombre: string): DimensionIndexada {
    const existente = this.#base.dimensiones.get(nombre);
    if (existente) return existente;
    const { filas, derivadas } = this.#base;
    const derivar = Object.hasOwn(derivadas, nombre) ? derivadas[nombre] : undefined;
    const codigos = new Int32Array(filas.length);
    const categorias: Categoria[] = [];
    const codigoDe = new Map<Categoria, number>();
    for (let i = 0; i < filas.length; i++) {
      const fila = en(filas, i);
      const crudo = derivar ? derivar(fila) : (fila as Record<string, unknown>)[nombre];
      const categoria = aCategoria(crudo);
      let codigo = codigoDe.get(categoria);
      if (codigo === undefined) {
        codigo = categorias.length;
        categorias.push(categoria);
        codigoDe.set(categoria, codigo);
      }
      codigos[i] = codigo;
    }
    const dim: DimensionIndexada = { codigos, categorias, codigoDe };
    this.#base.dimensiones.set(nombre, dim);
    return dim;
  }
}

/** Crea un conjunto sobre filas ya cargadas. Las dimensiones se indexan la primera vez que se usan. */
export function crearConjunto<F extends object = Fila>(
  filas: readonly F[],
  opciones: OpcionesConjunto<F> = {},
): Conjunto<F> {
  return new Conjunto<F>({ filas, derivadas: opciones.dimensiones ?? {}, dimensiones: new Map() }, null);
}
