/**
 * Validación del texto de reglas en tres capas, sin reimplementar el lenguaje:
 * (a) JSON bien formado (con la posición del error), (b) JSON Schema 2020-12 `reglas.schema.json` con
 * `ajv` y (c) `validarReglas` del motor (change 6), que cubre ids, claves, ciclos, pesos y estado final.
 * Cada hallazgo se lleva a su línea del editor. También resume el cambio para la bitácora y calcula la
 * vista previa «Probar» (agregados por comisión y condición, sin nombres de alumnos).
 */

import Ajv2020 from 'ajv/dist/2020';
import type { ErrorObject, ValidateFunction } from 'ajv/dist/2020';

import schemaDeReglas from '../../../../../contrato/reglas/reglas.schema.json';
import { catalogoDeReglas, esReglasVacias, evaluarCondiciones } from '../../../datos/evaluarCondiciones';
import type { Actividad, FilasDetalle } from '../../../datos/tipos';
import { soloErrores, validarReglas } from '../../../reglas';
import type { Hallazgo } from '../../../reglas';
import { leerJsonConRutas, lineaYColumna, posicionDeRuta } from './jsonRutas';

export interface Problema {
  nivel: 'error' | 'aviso';
  /** `json_invalido`, `esquema` o el código del hallazgo de `validarReglas`. */
  codigo: string;
  ruta: string;
  mensaje: string;
  /** Línea (desde 1) del editor a la que apunta. */
  linea: number;
  /** Clave de actividad involucrada (`clave_desconocida`), para enlazar a la clasificación. */
  clave: string | null;
}

export interface ResultadoDeValidacion {
  /** El texto está en blanco: equivale a «sin reglas» (`{}`). */
  vacio: boolean;
  jsonValido: boolean;
  /** Documento leído (`undefined` si el JSON está mal formado). */
  valor: unknown;
  problemas: Problema[];
  hayErrores: boolean;
}

let validadorDeEsquema: ValidateFunction | null = null;

function esquema(): ValidateFunction {
  validadorDeEsquema ??= new Ajv2020({ allErrors: true, strict: false }).compile(schemaDeReglas);
  return validadorDeEsquema;
}

/** `/condiciones/0/si` → `condiciones[0].si`. */
export function rutaDeAjv(instancePath: string): string {
  let ruta = '';
  for (const segmento of instancePath.split('/').slice(1)) {
    const texto = segmento.replaceAll('~1', '/').replaceAll('~0', '~');
    ruta += /^\d+$/.test(texto) ? `[${texto}]` : ruta === '' ? texto : `.${texto}`;
  }
  return ruta;
}

function mensajeDeAjv(error: ErrorObject): string {
  const p = error.params as Record<string, unknown>;
  switch (error.keyword) {
    case 'required':
      return `Falta la propiedad «${String(p.missingProperty)}»`;
    case 'additionalProperties':
      return `Propiedad desconocida «${String(p.additionalProperty)}»`;
    case 'type':
      return `Debe ser de tipo ${String(p.type)}`;
    case 'enum':
      return 'El valor no es uno de los permitidos';
    case 'const':
      return `Debe valer ${JSON.stringify(p.allowedValue)}`;
    case 'pattern':
      return `No cumple el formato ${String(p.pattern)}`;
    case 'minItems':
      return `Debe tener al menos ${String(p.limit)} elemento(s)`;
    case 'maxItems':
      return `Debe tener como máximo ${String(p.limit)} elemento(s)`;
    case 'minLength':
      return 'No puede estar vacío';
    case 'minimum':
    case 'maximum':
    case 'exclusiveMinimum':
    case 'exclusiveMaximum':
      return `El valor debe cumplir ${String(p.comparison)} ${String(p.limit)}`;
    case 'oneOf':
    case 'anyOf':
      return 'No coincide con ninguna forma válida del lenguaje de reglas';
    default:
      return error.message ?? 'No cumple el esquema de reglas';
  }
}

/** Los errores de ramas descartadas de `oneOf` / `anyOf` son ruido: se queda con el del propio nodo. */
function esRuidoDeRama(error: ErrorObject): boolean {
  return /\/(?:oneOf|anyOf)\/\d+\//.test(error.schemaPath);
}

function relacionadas(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}.`) || a.startsWith(`${b}[`) || b.startsWith(`${a}.`) || b.startsWith(`${a}[`);
}

function claveDeHallazgo(h: Hallazgo): string | null {
  if (h.codigo !== 'clave_desconocida') return null;
  return /«([^»]+)»/.exec(h.mensaje)?.[1] ?? null;
}

export function validarTextoDeReglas(texto: string, actividades: readonly Actividad[]): ResultadoDeValidacion {
  if (texto.trim() === '') return { vacio: true, jsonValido: true, valor: {}, problemas: [], hayErrores: false };

  const lectura = leerJsonConRutas(texto);
  if (!lectura.ok) {
    const { linea, columna } = lineaYColumna(texto, lectura.error.posicion);
    return {
      vacio: false,
      jsonValido: false,
      valor: undefined,
      problemas: [
        {
          nivel: 'error',
          codigo: 'json_invalido',
          ruta: '',
          mensaje: `JSON mal formado en la línea ${String(linea)}, columna ${String(columna)}: ${lectura.error.mensaje}`,
          linea,
          clave: null,
        },
      ],
      hayErrores: true,
    };
  }
  const valor = JSON.parse(texto) as unknown;
  const lineaDe = (ruta: string): number => lineaYColumna(texto, posicionDeRuta(lectura.rutas, ruta)).linea;
  if (esReglasVacias(valor)) return { vacio: true, jsonValido: true, valor, problemas: [], hayErrores: false };

  const semanticos = validarReglas(valor, catalogoDeReglas(actividades));
  const problemas: Problema[] = semanticos.map((h) => ({
    nivel: h.nivel,
    codigo: h.codigo,
    ruta: h.ruta,
    mensaje:
      h.codigo === 'clave_desconocida' && claveDeHallazgo(h) !== null
        ? `La clave ${claveDeHallazgo(h) ?? ''} no existe en este dictado`
        : h.mensaje,
    linea: lineaDe(h.ruta),
    clave: claveDeHallazgo(h),
  }));

  const validador = esquema();
  if (!validador(valor)) {
    const vistos = new Set<string>();
    for (const e of validador.errors ?? []) {
      if (esRuidoDeRama(e)) continue;
      const ruta = rutaDeAjv(e.instancePath);
      if (semanticos.some((h) => h.nivel === 'error' && relacionadas(h.ruta, ruta))) continue;
      const mensaje = mensajeDeAjv(e);
      const clave = `${ruta}|${mensaje}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      problemas.push({ nivel: 'error', codigo: 'esquema', ruta, mensaje, linea: lineaDe(ruta), clave: null });
    }
  }
  problemas.sort((a, b) => a.linea - b.linea);
  return { vacio: false, jsonValido: true, valor, problemas, hayErrores: problemas.some((p) => p.nivel === 'error') };
}

/** Texto del editor para unas reglas guardadas: vacío si no hay reglas, JSON con sangría si las hay. */
export function textoDeReglas(reglas: unknown): string {
  return esReglasVacias(reglas) ? '' : JSON.stringify(reglas, null, 2);
}

/** Reglas a guardar a partir del texto ya validado: `{}` si está en blanco. */
export function reglasDeTexto(texto: string): unknown {
  return texto.trim() === '' ? {} : (JSON.parse(texto) as unknown);
}

/** Da formato (sangría de 2) al texto; `null` si no es JSON válido. */
export function formatearTexto(texto: string): string | null {
  if (texto.trim() === '') return '';
  try {
    return JSON.stringify(JSON.parse(texto), null, 2);
  } catch {
    return null;
  }
}

// --- Resumen del cambio para la bitácora -------------------------------------------------------

interface CondicionLeve {
  id?: unknown;
  nombre?: unknown;
  si?: unknown;
}

function condicionesDe(reglas: unknown): Map<string, string> {
  const mapa = new Map<string, string>();
  const lista = (reglas as { condiciones?: unknown } | null)?.condiciones;
  if (!Array.isArray(lista)) return mapa;
  for (const c of lista as CondicionLeve[]) {
    if (typeof c.id === 'string') mapa.set(c.id, JSON.stringify([c.nombre, c.si]));
  }
  return mapa;
}

/** Texto corto del cambio: «Reglas: condición habilitado_p2 modificada; nota final modificada». */
export function resumenDeCambioReglas(antes: unknown, despues: unknown): string {
  if (esReglasVacias(despues)) return esReglasVacias(antes) ? 'Reglas: sin cambios' : 'Reglas: quitadas (el dictado queda sin reglas)';
  const posteriores = condicionesDe(despues);
  if (esReglasVacias(antes)) return `Reglas: cargadas desde cero (${String(posteriores.size)} condiciones)`;
  const previas = condicionesDe(antes);
  const partes: string[] = [];
  for (const [id, definicion] of posteriores) {
    const previa = previas.get(id);
    if (previa === undefined) partes.push(`condición ${id} agregada`);
    else if (previa !== definicion) partes.push(`condición ${id} modificada`);
  }
  for (const id of previas.keys()) if (!posteriores.has(id)) partes.push(`condición ${id} quitada`);
  const notaA = JSON.stringify((antes as { nota_final?: unknown }).nota_final ?? null);
  const notaD = JSON.stringify((despues as { nota_final?: unknown }).nota_final ?? null);
  if (notaA !== notaD) partes.push('nota final modificada');
  const estadoA = JSON.stringify((antes as { estado_final?: unknown }).estado_final ?? null);
  const estadoD = JSON.stringify((despues as { estado_final?: unknown }).estado_final ?? null);
  if (estadoA !== estadoD) partes.push('estado final modificado');
  if (partes.length === 0) return 'Reglas: guardadas sin cambios de contenido';
  const texto = `Reglas: ${partes.slice(0, 4).join('; ')}`;
  return partes.length > 4 ? `${texto} y ${String(partes.length - 4)} más` : texto;
}

// --- Probar: agregados por comisión y condición ------------------------------------------------

export interface CeldaDePrueba {
  cumplen: number;
  /** Proporción sobre los alumnos de la comisión (`null` si no hay alumnos). */
  fraccion: number | null;
}

export interface FilaDePrueba {
  comisionId: string;
  nombre: string;
  alumnos: number;
  porCondicion: Record<string, CeldaDePrueba>;
}

export type ResultadoDePrueba =
  | { estado: 'ok'; condiciones: { id: string; nombre: string }[]; filas: FilaDePrueba[]; total: FilaDePrueba }
  | { estado: 'sin_reglas' }
  | { estado: 'invalidas'; hallazgos: Hallazgo[] };

/**
 * Evalúa unas reglas sobre el detalle ya cargado de un dictado con `evaluarCondiciones` (que usa
 * `evaluarVarios` del change 6) y agrega por comisión. Solo cuenta inscripciones activas y no
 * devuelve nombres ni identificadores de alumnos.
 */
export function probarReglas(
  reglas: unknown,
  actividades: readonly Actividad[],
  filas: Pick<FilasDetalle, 'inscripciones' | 'resultados'>,
  nombreDeComision: (comisionId: string) => string,
): ResultadoDePrueba {
  const resultadosPorInscripcion = new Map<string, FilasDetalle['resultados']>();
  for (const r of filas.resultados) {
    const lista = resultadosPorInscripcion.get(r.inscripcion_id) ?? [];
    lista.push(r);
    resultadosPorInscripcion.set(r.inscripcion_id, lista);
  }
  const activas = filas.inscripciones.filter((i) => i.estado === 'activa');
  const evaluacion = evaluarCondiciones(
    { reglas },
    actividades,
    activas.map((i) => ({ id: i.id, resultados: resultadosPorInscripcion.get(i.id) ?? [] })),
  );
  if (evaluacion.estado === 'sin_reglas') return { estado: 'sin_reglas' };
  if (evaluacion.estado === 'invalidas') return { estado: 'invalidas', hallazgos: soloErrores(evaluacion.hallazgos) };

  const acumulado = new Map<string, { alumnos: number; cumplen: Record<string, number> }>();
  const sumar = (clave: string, inscripcionId: string): void => {
    const entrada = acumulado.get(clave) ?? { alumnos: 0, cumplen: Object.fromEntries(evaluacion.condiciones.map((c) => [c.id, 0])) };
    entrada.alumnos += 1;
    const porAlumno = evaluacion.porAlumno.get(inscripcionId);
    for (const c of evaluacion.condiciones) {
      if (porAlumno?.condiciones[c.id]?.cumple === true) entrada.cumplen[c.id] = (entrada.cumplen[c.id] ?? 0) + 1;
    }
    acumulado.set(clave, entrada);
  };
  for (const i of activas) {
    sumar(i.comision_id, i.id);
    sumar('', i.id);
  }
  const armar = (comisionId: string, nombre: string): FilaDePrueba => {
    const entrada = acumulado.get(comisionId) ?? { alumnos: 0, cumplen: {} };
    return {
      comisionId,
      nombre,
      alumnos: entrada.alumnos,
      porCondicion: Object.fromEntries(
        evaluacion.condiciones.map((c) => {
          const cumplen = entrada.cumplen[c.id] ?? 0;
          return [c.id, { cumplen, fraccion: entrada.alumnos === 0 ? null : cumplen / entrada.alumnos }];
        }),
      ),
    };
  };
  const comisiones = [...new Set(activas.map((i) => i.comision_id))]
    .map((id) => armar(id, nombreDeComision(id)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
  return { estado: 'ok', condiciones: evaluacion.condiciones, filas: comisiones, total: armar('', 'Todas las comisiones') };
}
