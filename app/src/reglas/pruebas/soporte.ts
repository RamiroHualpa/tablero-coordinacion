/**
 * Soporte de las pruebas del motor de reglas: lectura de plantillas y vectores de `contrato/reglas/`
 * y normalización de la notación abreviada que usan los vectores.
 *
 * Solo lo importan las pruebas; no forma parte del paquete que usa el tablero.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { ActividadCatalogo, Entrada, Resultado } from '../tipos';

/** `contrato/reglas/` con barra final; sale de la ubicación de este archivo (`app/src/reglas/pruebas`). */
export const RAIZ_REGLAS = `${resolve(import.meta.dirname, '../../../../contrato/reglas').replaceAll('\\', '/')}/`;

export function leerJson(ruta: string): unknown {
  return JSON.parse(readFileSync(ruta, 'utf-8')) as unknown;
}

// --- Plantillas ---------------------------------------------------------------------------

export interface Plantilla {
  id: string;
  nombre: string;
  descripcion: string;
  catalogo_sugerido: ActividadCatalogo[];
  reglas: unknown;
}

export function listarPlantillas(): { archivo: string; plantilla: Plantilla }[] {
  const carpeta = `${RAIZ_REGLAS}plantillas/`;
  return readdirSync(carpeta)
    .filter((nombre) => nombre.endsWith('.json'))
    .sort()
    .map((archivo) => ({ archivo, plantilla: leerJson(`${carpeta}${archivo}`) as Plantilla }));
}

// --- Vectores -----------------------------------------------------------------------------

export type ResultadoAbreviado = number | string | Partial<Resultado>;

export interface CasoVector {
  nombre: string;
  resultados?: Record<string, ResultadoAbreviado>;
  catalogo?: Partial<ActividadCatalogo>[];
  catalogo_cambios?: Record<string, Partial<ActividadCatalogo>>;
  reglas?: unknown;
  tolerante?: boolean;
  esperado?: Record<string, unknown>;
}

export interface ArchivoVectores {
  descripcion: string;
  catalogo?: Partial<ActividadCatalogo>[];
  plantilla?: string;
  reglas?: unknown;
  casos: CasoVector[];
}

export const CLAVES_ESPERADO = [
  'condiciones',
  'faltan',
  'texto',
  'nota_final',
  'nota_final_faltan',
  'estado_final',
  'errores',
  'avisos',
] as const;

export function listarVectores(): { archivo: string; contenido: ArchivoVectores }[] {
  const carpeta = `${RAIZ_REGLAS}vectores/`;
  return readdirSync(carpeta)
    .filter((nombre) => nombre.endsWith('.json'))
    .sort()
    .map((archivo) => ({ archivo, contenido: leerJson(`${carpeta}${archivo}`) as ArchivoVectores }));
}

/** Completa los campos que los vectores omiten (ver `contrato/reglas/README.md`). */
export function completarActividad(parcial: Partial<ActividadCatalogo>): ActividadCatalogo {
  if (parcial.clave === undefined) throw new Error('Una actividad del catálogo necesita clave');
  return {
    tipo: 'tp',
    incluida: true,
    obligatoria: true,
    nota_max: null,
    aprobacion_min: null,
    aprobacion_etiquetas: null,
    ...parcial,
  } as ActividadCatalogo;
}

/** Convierte la notación abreviada de un resultado al `Resultado` completo del contrato. */
export function completarResultado(abreviado: ResultadoAbreviado): Resultado {
  if (typeof abreviado === 'number') {
    return { entrega: 'entregada', correccion: 'corregida', nota: abreviado, nota_texto: null };
  }
  if (typeof abreviado === 'string') {
    switch (abreviado) {
      case 'sin_entrega':
        return { entrega: 'sin_entrega', correccion: 'no_aplica', nota: null, nota_texto: null };
      case 'borrador':
        return { entrega: 'borrador', correccion: 'no_aplica', nota: null, nota_texto: null };
      case 'pendiente':
        return { entrega: 'entregada', correccion: 'pendiente', nota: null, nota_texto: null };
      default:
        return { entrega: 'entregada', correccion: 'corregida', nota: null, nota_texto: abreviado };
    }
  }
  return { entrega: 'entregada', correccion: 'corregida', nota: null, nota_texto: null, ...abreviado };
}

export function completarEntrada(resultados: Record<string, ResultadoAbreviado> | undefined): Entrada {
  return Object.fromEntries(
    Object.entries(resultados ?? {}).map(([clave, abreviado]) => [clave, completarResultado(abreviado)]),
  );
}

/** Operadores usados en un documento de reglas (recorre todas las expresiones). */
export function operadoresUsados(reglas: unknown, acumulado = new Set<string>()): Set<string> {
  if (Array.isArray(reglas)) {
    for (const elemento of reglas) operadoresUsados(elemento, acumulado);
  } else if (typeof reglas === 'object' && reglas !== null) {
    for (const [clave, valor] of Object.entries(reglas)) {
      acumulado.add(clave);
      operadoresUsados(valor, acumulado);
    }
  }
  return acumulado;
}
