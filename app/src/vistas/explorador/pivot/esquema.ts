/**
 * Validación y migración de la definición de una vista. Rechaza las versiones desconocidas con un mensaje,
 * valida la forma con `ajv` y descarta (con aviso) los campos que la fuente ya no tiene.
 */

import Ajv from 'ajv';
import type { ValidateFunction } from 'ajv';

import { campoDe } from '../fuentes/campos';
import { FUENTES } from '../fuentes/tipos';
import type { IdFuente } from '../fuentes/tipos';
import {
  LIMITE_COLUMNAS,
  LIMITE_FILAS,
  LIMITE_FILTROS,
  LIMITE_MEDIDAS,
  TIPOS_DE_MEDIDA,
  VERSION_CONFIG,
  configVacia,
} from './config';
import type { ConfigPivot, MedidaConfig } from './config';

const listaDeTexto = (maxItems: number, maxLength = 120): Record<string, unknown> => ({
  type: 'array',
  maxItems,
  items: { type: 'string', maxLength },
});

const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['version', 'fuente', 'filas', 'columnas', 'medidas', 'filtros', 'orden', 'totales', 'color', 'grafico', 'opciones', 'colapsados', 'globales'],
  properties: {
    version: { type: 'integer', const: VERSION_CONFIG },
    fuente: { type: 'string', enum: [...FUENTES] },
    filas: listaDeTexto(LIMITE_FILAS, 60),
    columnas: listaDeTexto(LIMITE_COLUMNAS, 60),
    medidas: {
      type: 'array',
      maxItems: LIMITE_MEDIDAS,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['tipo'],
        properties: {
          tipo: { type: 'string', enum: [...TIPOS_DE_MEDIDA] },
          campo: { type: 'string', maxLength: 60 },
          base: { type: 'string', enum: ['fila', 'columna', 'general'] },
        },
      },
    },
    filtros: {
      type: 'array',
      maxItems: LIMITE_FILTROS,
      items: {
        oneOf: [
          {
            type: 'object',
            additionalProperties: false,
            required: ['campo', 'tipo', 'valores'],
            properties: {
              campo: { type: 'string', maxLength: 60 },
              tipo: { const: 'valores' },
              valores: listaDeTexto(200, 200),
            },
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['campo', 'tipo', 'desde', 'hasta'],
            properties: {
              campo: { type: 'string', maxLength: 60 },
              tipo: { const: 'rango' },
              desde: { type: ['string', 'number', 'null'] },
              hasta: { type: ['string', 'number', 'null'] },
            },
          },
        ],
      },
    },
    orden: {
      type: 'object',
      additionalProperties: false,
      required: ['por', 'direccion', 'medida', 'columna'],
      properties: {
        por: { type: 'string', enum: ['etiqueta', 'valor'] },
        direccion: { type: 'string', enum: ['asc', 'desc'] },
        medida: { type: 'integer', minimum: 0, maximum: LIMITE_MEDIDAS - 1 },
        columna: { type: ['string', 'null'], maxLength: 300 },
      },
    },
    totales: {
      type: 'object',
      additionalProperties: false,
      required: ['totales', 'subtotales'],
      properties: { totales: { type: 'boolean' }, subtotales: { type: 'boolean' } },
    },
    color: {
      type: 'object',
      additionalProperties: false,
      required: ['activo', 'medida'],
      properties: { activo: { type: 'boolean' }, medida: { type: 'integer', minimum: 0, maximum: LIMITE_MEDIDAS - 1 } },
    },
    grafico: {
      type: 'object',
      additionalProperties: false,
      required: ['tipo', 'medida', 'series'],
      properties: {
        tipo: { type: 'string', enum: ['auto', 'barras', 'apiladas', 'lineas', 'calor'] },
        medida: { type: 'integer', minimum: 0, maximum: LIMITE_MEDIDAS - 1 },
        series: listaDeTexto(60, 200),
      },
    },
    opciones: {
      type: 'object',
      additionalProperties: false,
      required: ['decimales', 'porcentaje'],
      properties: {
        decimales: { type: 'integer', minimum: 0, maximum: 4 },
        porcentaje: { type: 'string', enum: ['0-100', '0-1'] },
      },
    },
    colapsados: { type: 'array', maxItems: 100, items: listaDeTexto(LIMITE_FILAS, 200) },
    globales: {
      type: ['object', 'null'],
      additionalProperties: false,
      required: ['filtros', 'seleccion'],
      properties: {
        filtros: {
          type: 'object',
          additionalProperties: false,
          required: ['carrera', 'campus', 'periodo', 'materia', 'tipo', 'desde', 'hasta'],
          properties: {
            carrera: listaDeTexto(50),
            campus: listaDeTexto(50),
            periodo: listaDeTexto(50),
            materia: listaDeTexto(50),
            tipo: listaDeTexto(10),
            desde: { type: ['string', 'null'], maxLength: 10 },
            hasta: { type: ['string', 'null'], maxLength: 10 },
          },
        },
        seleccion: {
          type: 'object',
          maxProperties: 10,
          additionalProperties: listaDeTexto(100, 200),
        },
      },
    },
  },
} as const;

// `ajv` es CommonJS: según el empaquetador el constructor llega como import por omisión o dentro de `default`.
const ConstructorAjv = (Ajv as unknown as { default?: typeof Ajv }).default ?? Ajv;

let validador: ValidateFunction | null = null;
function esquemaCompilado(): ValidateFunction {
  validador ??= new ConstructorAjv({ strict: true, allowUnionTypes: true }).compile(ESQUEMA);
  return validador;
}

type Objeto = Record<string, unknown>;

function esObjeto(valor: unknown): valor is Objeto {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/**
 * Migraciones de la definición, de la versión indicada a la siguiente. La versión 0 es la definición sin
 * `version` ni opciones de presentación (borradores anteriores a la publicación).
 */
const MIGRACIONES: Record<number, (definicion: Objeto) => Objeto> = {
  0: (definicion) => ({ ...configVacia(typeof definicion.fuente === 'string' ? (definicion.fuente as IdFuente) : 'resultados'), ...definicion, version: 1 }),
};

export function migrarDefinicion(definicion: Objeto): Objeto {
  let actual = definicion;
  let version = typeof actual.version === 'number' ? actual.version : 0;
  while (version < VERSION_CONFIG) {
    const paso = MIGRACIONES[version];
    if (paso === undefined) break;
    actual = paso(actual);
    version = typeof actual.version === 'number' ? actual.version : version + 1;
  }
  return actual;
}

export type ResultadoValidacion =
  | { ok: true; config: ConfigPivot; avisos: string[] }
  | { ok: false; error: string };

function mensajeDeErrores(errores: readonly { instancePath: string; message?: string | undefined }[] | null | undefined): string {
  const primero = errores?.[0];
  if (primero === undefined) return 'La definición de la vista no es válida.';
  const donde = primero.instancePath === '' ? 'la definición' : primero.instancePath.replaceAll('/', '.').slice(1);
  return `La definición de la vista no es válida (${donde}: ${primero.message ?? 'valor incorrecto'}).`;
}

/**
 * Valida una definición leída de la base o de la URL. Rechaza lo que no es un objeto o tiene una versión
 * mayor que la soportada; migra las anteriores; valida la forma; y descarta con aviso los campos que la
 * fuente ya no tiene.
 */
export function validarDefinicion(entrada: unknown): ResultadoValidacion {
  if (!esObjeto(entrada)) return { ok: false, error: 'La definición de la vista no es válida.' };
  const version = entrada.version;
  if (version !== undefined && (typeof version !== 'number' || !Number.isInteger(version) || version < 0)) {
    return { ok: false, error: 'La definición de la vista no tiene una versión válida.' };
  }
  if (typeof version === 'number' && version > VERSION_CONFIG) {
    return {
      ok: false,
      error: `Esta vista se guardó con una versión más nueva del Explorador (versión ${String(version)}; esta aplicación entiende hasta la ${String(VERSION_CONFIG)}). Actualizá la aplicación para abrirla.`,
    };
  }
  const migrada = migrarDefinicion(entrada);
  const valido = esquemaCompilado();
  if (!valido(migrada)) return { ok: false, error: mensajeDeErrores(valido.errors) };
  return depurar(migrada as unknown as ConfigPivot);
}

/** Descarta los campos desconocidos y deja los índices de medida dentro de rango. */
function depurar(entrada: ConfigPivot): ResultadoValidacion {
  const avisos: string[] = [];
  const fuente = entrada.fuente;
  const omitidos = new Set<string>();
  const existe = (id: string): boolean => campoDe(fuente, id) !== undefined;
  const avisarOmitido = (id: string): void => {
    if (!omitidos.has(id)) {
      omitidos.add(id);
      avisos.push(`Se omitió el campo «${id}» que ya no existe.`);
    }
  };

  const dimension = (id: string): boolean => {
    if (!existe(id)) {
      avisarOmitido(id);
      return false;
    }
    if (campoDe(fuente, id)?.rol !== 'dimension') {
      avisos.push(`Se omitió «${id}» de las filas o columnas porque es una medida, no una dimensión.`);
      return false;
    }
    return true;
  };

  const filas = [...new Set(entrada.filas)].filter(dimension);
  const columnas = [...new Set(entrada.columnas)].filter((c) => !filas.includes(c)).filter(dimension);

  let medidas: MedidaConfig[] = entrada.medidas.filter((m) => {
    if (m.campo === undefined) return true;
    if (!existe(m.campo)) {
      avisarOmitido(m.campo);
      return false;
    }
    return true;
  });
  if (medidas.length === 0) {
    medidas = [{ tipo: 'conteo' }];
    if (entrada.medidas.length > 0) avisos.push('La vista quedó sin medidas válidas: se usa el conteo de filas.');
  }

  const filtros = entrada.filtros.filter((f) => {
    if (!existe(f.campo)) {
      avisarOmitido(f.campo);
      return false;
    }
    return true;
  });

  const tope = medidas.length - 1;
  const dentro = (n: number): number => Math.min(Math.max(n, 0), tope);
  const config: ConfigPivot = {
    ...configVacia(fuente),
    ...entrada,
    filas,
    columnas,
    medidas,
    filtros,
    orden: { ...entrada.orden, medida: dentro(entrada.orden.medida) },
    color: { ...entrada.color, medida: dentro(entrada.color.medida) },
    grafico: { ...entrada.grafico, medida: dentro(entrada.grafico.medida) },
    colapsados: entrada.colapsados.filter((ruta) => ruta.length < Math.max(filas.length, 1)),
    globales: entrada.globales,
  };
  return { ok: true, config, avisos };
}
