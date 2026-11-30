/**
 * Lectura estricta de JSON que, además de validar la sintaxis (con la posición exacta del error),
 * registra en qué posición empieza cada valor según su ruta (`condiciones[0].si.todas[1]`). Sirve para
 * llevar cada hallazgo de las reglas a su línea del editor.
 */

export interface ErrorDeSintaxis {
  posicion: number;
  mensaje: string;
}

export type ResultadoDeLectura =
  | { ok: true; rutas: Map<string, number> }
  | { ok: false; error: ErrorDeSintaxis; rutas: Map<string, number> };

class Fallo extends Error {
  readonly posicion: number;

  constructor(posicion: number, mensaje: string) {
    super(mensaje);
    this.posicion = posicion;
  }
}

const NUMERO = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

class Lector {
  private i = 0;
  readonly rutas = new Map<string, number>();

  constructor(private readonly t: string) {}

  leer(): void {
    this.valor('', true);
    this.espacios();
    if (this.i < this.t.length) throw new Fallo(this.i, 'Hay texto después del final del documento');
  }

  private espacios(): void {
    while (this.i < this.t.length && /\s/.test(this.t.charAt(this.i))) this.i += 1;
  }

  private valor(ruta: string, registrar: boolean): void {
    this.espacios();
    if (registrar) this.rutas.set(ruta, this.i);
    const c = this.t.charAt(this.i);
    if (this.i >= this.t.length) throw new Fallo(this.i, 'Se esperaba un valor y el texto terminó');
    if (c === '{') this.objeto(ruta);
    else if (c === '[') this.arreglo(ruta);
    else if (c === '"') this.cadena();
    else this.literal();
  }

  private literal(): void {
    for (const palabra of ['true', 'false', 'null']) {
      if (this.t.startsWith(palabra, this.i)) {
        this.i += palabra.length;
        return;
      }
    }
    NUMERO.lastIndex = this.i;
    const coincidencia = NUMERO.exec(this.t);
    if (coincidencia === null) throw new Fallo(this.i, 'Se esperaba un valor (texto, número, lista, objeto, true, false o null)');
    this.i += coincidencia[0].length;
  }

  private cadena(): string {
    const inicio = this.i;
    this.i += 1;
    let contenido = '';
    while (this.i < this.t.length) {
      const c = this.t.charAt(this.i);
      if (c === '"') {
        this.i += 1;
        return contenido;
      }
      if (c === '\n') break;
      if (c === '\\') {
        this.i += 1;
        const siguiente = this.t.charAt(this.i);
        if (siguiente === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(this.t.slice(this.i + 1, this.i + 5))) {
            throw new Fallo(this.i, 'Secuencia \\u no válida');
          }
          this.i += 4;
        } else if (!'"\\/bfnrt'.includes(siguiente) || siguiente === '') {
          throw new Fallo(this.i, 'Secuencia de escape no válida');
        }
        contenido += siguiente;
      } else contenido += c;
      this.i += 1;
    }
    throw new Fallo(inicio, 'Texto sin cerrar (falta la comilla de cierre)');
  }

  private objeto(ruta: string): void {
    this.i += 1;
    this.espacios();
    if (this.t.charAt(this.i) === '}') {
      this.i += 1;
      return;
    }
    for (;;) {
      this.espacios();
      if (this.t.charAt(this.i) !== '"') throw new Fallo(this.i, 'Se esperaba el nombre de una propiedad entre comillas');
      const inicioClave = this.i;
      const clave = this.cadena();
      this.espacios();
      if (this.t.charAt(this.i) !== ':') throw new Fallo(this.i, 'Se esperaba «:» después del nombre de la propiedad');
      this.i += 1;
      const subruta = ruta === '' ? clave : `${ruta}.${clave}`;
      this.rutas.set(subruta, inicioClave);
      this.valor(subruta, false);
      this.espacios();
      const c = this.t.charAt(this.i);
      if (c === ',') {
        this.i += 1;
        continue;
      }
      if (c === '}') {
        this.i += 1;
        return;
      }
      throw new Fallo(this.i, 'Se esperaba «,» o «}»');
    }
  }

  private arreglo(ruta: string): void {
    this.i += 1;
    this.espacios();
    if (this.t.charAt(this.i) === ']') {
      this.i += 1;
      return;
    }
    let indice = 0;
    for (;;) {
      this.valor(`${ruta}[${String(indice)}]`, true);
      indice += 1;
      this.espacios();
      const c = this.t.charAt(this.i);
      if (c === ',') {
        this.i += 1;
        continue;
      }
      if (c === ']') {
        this.i += 1;
        return;
      }
      throw new Fallo(this.i, 'Se esperaba «,» o «]»');
    }
  }
}

export function leerJsonConRutas(texto: string): ResultadoDeLectura {
  const lector = new Lector(texto);
  try {
    lector.leer();
    return { ok: true, rutas: lector.rutas };
  } catch (e) {
    if (e instanceof Fallo) return { ok: false, error: { posicion: e.posicion, mensaje: e.message }, rutas: lector.rutas };
    throw e;
  }
}

/** Línea (desde 1) y columna (desde 1) de una posición del texto. */
export function lineaYColumna(texto: string, posicion: number): { linea: number; columna: number } {
  const antes = texto.slice(0, Math.max(0, Math.min(posicion, texto.length)));
  const saltos = antes.split('\n');
  return { linea: saltos.length, columna: (saltos[saltos.length - 1]?.length ?? 0) + 1 };
}

/** Posición de la ruta o, si no existe, la de su ancestro más cercano (la raíz como último recurso). */
export function posicionDeRuta(rutas: ReadonlyMap<string, number>, ruta: string): number {
  let actual = ruta;
  while (actual !== '') {
    const posicion = rutas.get(actual);
    if (posicion !== undefined) return posicion;
    const corte = Math.max(actual.lastIndexOf('.'), actual.lastIndexOf('['));
    actual = corte <= 0 ? '' : actual.slice(0, corte);
  }
  return rutas.get('') ?? 0;
}
