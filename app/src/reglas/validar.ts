/** Validación estática de un documento de reglas contra el catálogo del dictado. */

import { TOLERANCIA } from './normalizar';
import { clavesExcluidas, podar, raizVacia } from './podar';
import { TIPOS_DE_ACTIVIDAD } from './tipos';
import type { ActividadCatalogo, CodigoHallazgo, Expr, Hallazgo, Reglas } from './tipos';

/** Operadores del lenguaje v1, en el mismo orden que el esquema. */
export const OPERADORES = [
  'todas',
  'alguna',
  'al_menos',
  'no',
  'aprobada',
  'desaprobada',
  'entregada',
  'nota_min',
  'cantidad_aprobadas',
  'condicion',
] as const;

/** Códigos de error que `validarReglas` puede informar. */
export const CODIGOS_DE_ERROR = [
  'version_no_soportada',
  'nodo_invalido',
  'operador_desconocido',
  'rango_invalido',
  'id_duplicado',
  'condicion_inexistente',
  'ciclo_de_condiciones',
  'clave_desconocida',
  'sin_criterio_de_aprobacion',
  'nota_min_sobre_escala',
  'pesos_no_suman_uno',
  'estado_final_invalido',
] as const satisfies readonly CodigoHallazgo[];

/** Códigos de aviso (no impiden evaluar). */
export const CODIGOS_DE_AVISO = [
  'condicion_vacia',
  'al_menos_inalcanzable',
  'aprobacion_min_mayor_que_nota_max',
] as const satisfies readonly CodigoHallazgo[];

/** Errores que el modo `tolerante` deja pasar (se evalúan falsos con motivo `sin_criterio`). */
export const CODIGOS_TOLERABLES: readonly CodigoHallazgo[] = [
  'clave_desconocida',
  'sin_criterio_de_aprobacion',
  'nota_min_sobre_escala',
];

const PATRON_ID = /^[a-z][a-z0-9_]*$/u;
const REDONDEOS = ['ninguno', 'medio_arriba', 'arriba', 'abajo'];
const FALTANTES = ['invalida', 'cero'];

type Objeto = Record<string, unknown>;

function esObjeto(valor: unknown): valor is Objeto {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function esNumero(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isFinite(valor);
}

class Contexto {
  readonly hallazgos: Hallazgo[] = [];
  readonly actividades = new Map<string, ActividadCatalogo>();
  readonly ids = new Set<string>();
  /** Aristas `condicion → condicion` para detectar ciclos. */
  readonly aristas = new Map<string, { destino: string; ruta: string }[]>();
  idActual = '';

  constructor(catalogo: readonly ActividadCatalogo[]) {
    for (const actividad of catalogo) this.actividades.set(actividad.clave, actividad);
  }

  agregar(nivel: 'error' | 'aviso', codigo: CodigoHallazgo, ruta: string, mensaje: string): void {
    this.hallazgos.push({ nivel, codigo, ruta, mensaje });
  }

  error(codigo: CodigoHallazgo, ruta: string, mensaje: string): void {
    this.agregar('error', codigo, ruta, mensaje);
  }
}

/**
 * Valida un documento de reglas (JSON ya parseado) contra el catálogo de actividades.
 * Devuelve la lista de hallazgos; nunca lanza.
 */
export function validarReglas(reglas: unknown, catalogo: readonly ActividadCatalogo[]): Hallazgo[] {
  const ctx = new Contexto(catalogo);

  if (!esObjeto(reglas)) {
    ctx.error('nodo_invalido', '', 'El documento de reglas debe ser un objeto.');
    return ctx.hallazgos;
  }
  if (reglas.version !== 1) {
    ctx.error('version_no_soportada', 'version', 'Solo se soporta la versión 1 del lenguaje de reglas.');
    return ctx.hallazgos;
  }
  for (const propiedad of Object.keys(reglas)) {
    if (!['version', 'condiciones', 'nota_final', 'estado_final'].includes(propiedad)) {
      ctx.error('nodo_invalido', propiedad, `Propiedad desconocida «${propiedad}».`);
    }
  }

  const condiciones = reglas.condiciones;
  if (!Array.isArray(condiciones) || condiciones.length === 0) {
    ctx.error('nodo_invalido', 'condiciones', '«condiciones» debe ser una lista con al menos una condición.');
    return ctx.hallazgos;
  }

  // Pasada 1: ids (las referencias pueden apuntar hacia adelante).
  condiciones.forEach((condicion: unknown, indice) => {
    const ruta = `condiciones[${String(indice)}]`;
    if (!esObjeto(condicion)) return;
    const id = condicion.id;
    if (typeof id !== 'string' || !PATRON_ID.test(id)) return;
    if (ctx.ids.has(id)) {
      ctx.error('id_duplicado', `${ruta}.id`, `El id «${id}» está repetido.`);
    } else {
      ctx.ids.add(id);
    }
  });

  // Pasada 2: estructura de cada condición.
  const raices = new Map<number, unknown>();
  condiciones.forEach((condicion: unknown, indice) => {
    const ruta = `condiciones[${String(indice)}]`;
    if (!esObjeto(condicion)) {
      ctx.error('nodo_invalido', ruta, 'Cada condición debe ser un objeto {id, nombre, si}.');
      return;
    }
    for (const propiedad of Object.keys(condicion)) {
      if (!['id', 'nombre', 'si'].includes(propiedad)) {
        ctx.error('nodo_invalido', `${ruta}.${propiedad}`, `Propiedad desconocida «${propiedad}».`);
      }
    }
    const id = condicion.id;
    if (typeof id !== 'string' || !PATRON_ID.test(id)) {
      ctx.error('nodo_invalido', `${ruta}.id`, 'El id debe cumplir ^[a-z][a-z0-9_]*$.');
    }
    if (typeof condicion.nombre !== 'string' || condicion.nombre === '') {
      ctx.error('nodo_invalido', `${ruta}.nombre`, 'La condición necesita un nombre.');
    }
    ctx.idActual = typeof id === 'string' ? id : '';
    if (!('si' in condicion)) {
      ctx.error('nodo_invalido', `${ruta}.si`, 'Falta la expresión «si».');
    } else {
      validarExpr(condicion.si, `${ruta}.si`, ctx);
      raices.set(indice, condicion.si);
    }
  });

  validarCiclos(ctx);
  if ('nota_final' in reglas) validarNotaFinal(reglas.nota_final, ctx);
  if ('estado_final' in reglas) validarEstadoFinal(reglas.estado_final, ctx);
  validarCatalogo(catalogo, ctx);

  // Avisos que dependen de la poda: solo si la estructura es válida.
  const estructuraValida = !ctx.hallazgos.some((h) =>
    ['nodo_invalido', 'operador_desconocido', 'rango_invalido'].includes(h.codigo),
  );
  if (estructuraValida) {
    const excluidas = clavesExcluidas(catalogo);
    for (const [indice, raiz] of raices) {
      const ruta = `condiciones[${String(indice)}].si`;
      const podada = podar(raiz as Expr, excluidas);
      if (raizVacia(podada)) {
        ctx.agregar('aviso', 'condicion_vacia', ruta, 'Todas las actividades de la condición están excluidas.');
      }
      if (podada !== null) avisarInalcanzables(podada, ruta, ctx);
    }
  }

  return ctx.hallazgos;
}

/** Hallazgos de nivel error, en el orden en que se informaron. */
export function soloErrores(hallazgos: readonly Hallazgo[]): Hallazgo[] {
  return hallazgos.filter((h) => h.nivel === 'error');
}

/** El documento ya validado, tipado. Solo se llama sin errores estructurales. */
export function comoReglas(reglas: unknown): Reglas {
  return reglas as Reglas;
}

// --- Expresiones --------------------------------------------------------------------------

function validarExpr(nodo: unknown, ruta: string, ctx: Contexto): void {
  if (!esObjeto(nodo)) {
    ctx.error('nodo_invalido', ruta, 'Un nodo debe ser un objeto con exactamente un operador.');
    return;
  }
  const claves = Object.keys(nodo);
  if (claves.length !== 1) {
    ctx.error('nodo_invalido', ruta, `Un nodo debe tener exactamente un operador (tiene ${String(claves.length)}).`);
    return;
  }
  const operador = claves[0] ?? '';
  const argumento = nodo[operador];
  const rutaOp = `${ruta}.${operador}`;

  switch (operador) {
    case 'todas':
    case 'alguna':
      validarLista(argumento, rutaOp, ctx);
      return;
    case 'al_menos':
      validarAlMenos(argumento, rutaOp, ctx);
      return;
    case 'no':
      validarExpr(argumento, rutaOp, ctx);
      return;
    case 'aprobada':
    case 'desaprobada':
    case 'entregada':
      if (typeof argumento !== 'string' || argumento === '') {
        ctx.error('nodo_invalido', rutaOp, `«${operador}» recibe la clave de una actividad.`);
        return;
      }
      verificarClave(argumento, rutaOp, operador, ctx);
      return;
    case 'nota_min':
      validarNotaMin(argumento, rutaOp, ctx);
      return;
    case 'cantidad_aprobadas':
      validarCantidad(argumento, rutaOp, ctx);
      return;
    case 'condicion':
      validarReferencia(argumento, rutaOp, ctx);
      return;
    default:
      ctx.error('operador_desconocido', ruta, `Operador desconocido «${operador}».`);
  }
}

function validarLista(argumento: unknown, ruta: string, ctx: Contexto): void {
  if (!Array.isArray(argumento) || argumento.length === 0) {
    ctx.error('nodo_invalido', ruta, 'Se esperaba una lista con al menos una expresión.');
    return;
  }
  argumento.forEach((hijo: unknown, i) => {
    validarExpr(hijo, `${ruta}[${String(i)}]`, ctx);
  });
}

function validarAlMenos(argumento: unknown, ruta: string, ctx: Contexto): void {
  if (!Array.isArray(argumento) || argumento.length !== 2) {
    ctx.error('nodo_invalido', ruta, '«al_menos» recibe [n, [expresiones]].');
    return;
  }
  const [n, lista] = argumento as [unknown, unknown];
  if (!Array.isArray(lista) || lista.length === 0) {
    ctx.error('nodo_invalido', `${ruta}[1]`, 'Se esperaba una lista con al menos una expresión.');
  } else {
    lista.forEach((hijo: unknown, i) => {
      validarExpr(hijo, `${ruta}[1][${String(i)}]`, ctx);
    });
  }
  if (!esNumero(n) || !Number.isInteger(n) || n < 1) {
    ctx.error('rango_invalido', `${ruta}[0]`, 'n debe ser un entero mayor o igual a 1.');
  } else if (Array.isArray(lista) && n > lista.length) {
    ctx.error('rango_invalido', `${ruta}[0]`, `n (${String(n)}) supera el largo de la lista (${String(lista.length)}).`);
  }
}

function validarNotaMin(argumento: unknown, ruta: string, ctx: Contexto): void {
  if (!Array.isArray(argumento) || argumento.length !== 2) {
    ctx.error('nodo_invalido', ruta, '«nota_min» recibe [clave, porcentaje].');
    return;
  }
  const [clave, porcentaje] = argumento as [unknown, unknown];
  if (typeof clave !== 'string' || clave === '' || !esNumero(porcentaje)) {
    ctx.error('nodo_invalido', ruta, '«nota_min» recibe [clave, porcentaje].');
    return;
  }
  if (porcentaje < 0 || porcentaje > 100) {
    ctx.error('rango_invalido', `${ruta}[1]`, 'El porcentaje debe estar entre 0 y 100.');
  }
  verificarClave(clave, `${ruta}[0]`, 'nota_min', ctx);
}

function validarCantidad(argumento: unknown, ruta: string, ctx: Contexto): void {
  if (!esObjeto(argumento) || Object.keys(argumento).length !== 2 || !('tipo' in argumento) || !('min' in argumento)) {
    ctx.error('nodo_invalido', ruta, '«cantidad_aprobadas» recibe {tipo, min}.');
    return;
  }
  const { tipo, min } = argumento;
  if (typeof tipo !== 'string' || !(TIPOS_DE_ACTIVIDAD as readonly string[]).includes(tipo)) {
    ctx.error('rango_invalido', `${ruta}.tipo`, `«${String(tipo)}» no es un tipo de actividad del catálogo.`);
  }
  if (!esNumero(min) || !Number.isInteger(min) || min < 1) {
    ctx.error('rango_invalido', `${ruta}.min`, 'min debe ser un entero mayor o igual a 1.');
  }
}

function validarReferencia(argumento: unknown, ruta: string, ctx: Contexto): void {
  if (typeof argumento !== 'string' || argumento === '') {
    ctx.error('nodo_invalido', ruta, '«condicion» recibe el id de otra condición.');
    return;
  }
  if (!ctx.ids.has(argumento)) {
    ctx.error('condicion_inexistente', ruta, `No existe la condición «${argumento}».`);
    return;
  }
  const lista = ctx.aristas.get(ctx.idActual) ?? [];
  lista.push({ destino: argumento, ruta });
  ctx.aristas.set(ctx.idActual, lista);
}

function verificarClave(clave: string, ruta: string, operador: string, ctx: Contexto): void {
  const actividad = ctx.actividades.get(clave);
  if (actividad === undefined) {
    ctx.error('clave_desconocida', ruta, `La actividad «${clave}» no está en el catálogo.`);
    return;
  }
  const conEtiquetas = tieneEtiquetas(actividad);
  if (operador === 'aprobada' || operador === 'desaprobada') {
    if (!conEtiquetas && actividad.aprobacion_min === null) {
      ctx.error(
        'sin_criterio_de_aprobacion',
        ruta,
        `«${clave}» no tiene aprobacion_min ni aprobacion_etiquetas: no se puede saber si está aprobada.`,
      );
    }
  } else if (operador === 'nota_min' && conEtiquetas) {
    ctx.error(
      'nota_min_sobre_escala',
      ruta,
      `«${clave}» es una escala de texto: su nota es una posición, no un puntaje. Usá «aprobada».`,
    );
  }
}

export function tieneEtiquetas(actividad: ActividadCatalogo): boolean {
  return actividad.aprobacion_etiquetas !== null && actividad.aprobacion_etiquetas.length > 0;
}

// --- Ciclos -------------------------------------------------------------------------------

function validarCiclos(ctx: Contexto): void {
  const estado = new Map<string, 'en_curso' | 'listo'>();
  const pila: string[] = [];

  const visitar = (id: string): void => {
    estado.set(id, 'en_curso');
    pila.push(id);
    for (const { destino, ruta } of ctx.aristas.get(id) ?? []) {
      const actual = estado.get(destino);
      if (actual === 'en_curso') {
        const cadena = [...pila.slice(pila.indexOf(destino)), destino];
        ctx.error('ciclo_de_condiciones', ruta, `Ciclo entre condiciones: ${cadena.join(' → ')}.`);
      } else if (actual === undefined) {
        visitar(destino);
      }
    }
    pila.pop();
    estado.set(id, 'listo');
  };

  for (const id of ctx.ids) {
    if (!estado.has(id)) visitar(id);
  }
}

// --- Avisos sobre el árbol podado ---------------------------------------------------------

function avisarInalcanzables(expr: Expr, ruta: string, ctx: Contexto): void {
  if ('todas' in expr) {
    for (const hijo of expr.todas) avisarInalcanzables(hijo, ruta, ctx);
  } else if ('alguna' in expr) {
    for (const hijo of expr.alguna) avisarInalcanzables(hijo, ruta, ctx);
  } else if ('al_menos' in expr) {
    const [n, lista] = expr.al_menos;
    if (n > lista.length) {
      ctx.agregar(
        'aviso',
        'al_menos_inalcanzable',
        ruta,
        `«al_menos» exige ${String(n)} pero tras excluir actividades quedan ${String(lista.length)}: no se puede cumplir.`,
      );
    }
    for (const hijo of lista) avisarInalcanzables(hijo, ruta, ctx);
  } else if ('no' in expr) {
    avisarInalcanzables(expr.no, ruta, ctx);
  }
}

// --- Nota final y estado final ------------------------------------------------------------

function validarNotaFinal(nota: unknown, ctx: Contexto): void {
  const ruta = 'nota_final';
  if (!esObjeto(nota)) {
    ctx.error('nodo_invalido', ruta, '«nota_final» debe ser un objeto.');
    return;
  }
  for (const propiedad of Object.keys(nota)) {
    if (!['ponderada', 'sobre', 'redondeo', 'faltantes'].includes(propiedad)) {
      ctx.error('nodo_invalido', `${ruta}.${propiedad}`, `Propiedad desconocida «${propiedad}».`);
    }
  }
  if ('sobre' in nota && (!esNumero(nota.sobre) || nota.sobre <= 0)) {
    ctx.error('rango_invalido', `${ruta}.sobre`, '«sobre» debe ser un número mayor que 0.');
  }
  if ('redondeo' in nota && !REDONDEOS.includes(nota.redondeo as string)) {
    ctx.error('rango_invalido', `${ruta}.redondeo`, `«redondeo» debe ser uno de: ${REDONDEOS.join(', ')}.`);
  }
  if ('faltantes' in nota && !FALTANTES.includes(nota.faltantes as string)) {
    ctx.error('rango_invalido', `${ruta}.faltantes`, `«faltantes» debe ser uno de: ${FALTANTES.join(', ')}.`);
  }

  const ponderada = nota.ponderada;
  if (!Array.isArray(ponderada) || ponderada.length === 0) {
    ctx.error('nodo_invalido', `${ruta}.ponderada`, '«ponderada» debe ser una lista de [componente, peso].');
    return;
  }
  let suma = 0;
  let pesosValidos = true;
  for (const [i, par] of (ponderada as unknown[]).entries()) {
    const rutaPar = `${ruta}.ponderada[${String(i)}]`;
    if (!Array.isArray(par) || par.length !== 2) {
      ctx.error('nodo_invalido', rutaPar, 'Cada elemento es un par [componente, peso].');
      pesosValidos = false;
      continue;
    }
    const [componente, peso] = par as [unknown, unknown];
    if (!esNumero(peso) || peso < 0 || peso > 1) {
      ctx.error('rango_invalido', `${rutaPar}[1]`, 'El peso debe estar entre 0 y 1.');
      pesosValidos = false;
    } else {
      suma += peso;
    }
    validarComponente(componente, `${rutaPar}[0]`, ctx);
  }
  if (pesosValidos && Math.abs(suma - 1) > TOLERANCIA) {
    ctx.error('pesos_no_suman_uno', `${ruta}.ponderada`, `Los pesos suman ${String(suma)}, no 1.`);
  }
}

function validarComponente(componente: unknown, ruta: string, ctx: Contexto): void {
  if (typeof componente === 'string' && componente !== '') {
    verificarClaveNumerica(componente, ruta, ctx);
    return;
  }
  if (esObjeto(componente) && Object.keys(componente).length === 1 && 'promedio' in componente) {
    const claves = componente.promedio;
    if (!Array.isArray(claves) || claves.length === 0 || !claves.every((c) => typeof c === 'string' && c !== '')) {
      ctx.error('nodo_invalido', `${ruta}.promedio`, '«promedio» recibe una lista de claves de actividad.');
      return;
    }
    (claves as string[]).forEach((clave, i) => {
      verificarClaveNumerica(clave, `${ruta}.promedio[${String(i)}]`, ctx);
    });
    return;
  }
  ctx.error('nodo_invalido', ruta, 'Un componente es una clave o {promedio: [claves]}.');
}

function verificarClaveNumerica(clave: string, ruta: string, ctx: Contexto): void {
  const actividad = ctx.actividades.get(clave);
  if (actividad === undefined) {
    ctx.error('clave_desconocida', ruta, `La actividad «${clave}» no está en el catálogo.`);
  } else if (tieneEtiquetas(actividad)) {
    ctx.error('nota_min_sobre_escala', ruta, `«${clave}» es una escala de texto y no se puede usar en la nota final.`);
  }
}

function validarEstadoFinal(estado: unknown, ctx: Contexto): void {
  const ruta = 'estado_final';
  if (!Array.isArray(estado) || estado.length === 0) {
    ctx.error('estado_final_invalido', ruta, '«estado_final» debe ser una lista de pares [condición, etiqueta].');
    return;
  }
  estado.forEach((par: unknown, i) => {
    const rutaPar = `${ruta}[${String(i)}]`;
    if (!Array.isArray(par) || par.length !== 2 || typeof par[0] !== 'string' || typeof par[1] !== 'string') {
      ctx.error('estado_final_invalido', rutaPar, 'Cada elemento es un par [id de condición, etiqueta].');
      return;
    }
    const id = par[0];
    if (id === '*') {
      if (i !== estado.length - 1) {
        ctx.error('estado_final_invalido', rutaPar, 'El comodín «*» debe ser el último par.');
      }
    } else if (!ctx.ids.has(id)) {
      ctx.error('condicion_inexistente', `${rutaPar}[0]`, `No existe la condición «${id}».`);
    }
  });
}

function validarCatalogo(catalogo: readonly ActividadCatalogo[], ctx: Contexto): void {
  catalogo.forEach((actividad, i) => {
    const { nota_max: max, aprobacion_min: min } = actividad;
    if (actividad.incluida && max !== null && min !== null && min > max) {
      ctx.agregar(
        'aviso',
        'aprobacion_min_mayor_que_nota_max',
        `catalogo[${String(i)}]`,
        `«${actividad.clave}»: aprobacion_min (${String(min)}) supera nota_max (${String(max)}); ¿está en porcentaje?`,
      );
    }
  });
}
