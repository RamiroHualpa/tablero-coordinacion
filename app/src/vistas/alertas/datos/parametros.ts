/**
 * Filtros de la bandeja en la URL (`#/alertas?a_nivel=critica`). Llevan el prefijo `a_` para no chocar con los
 * filtros globales del encabezado (`tipo`, `desde` y `hasta` ya son de otras cosas) y sobreviven a la navegación
 * entre vistas junto con ellos.
 */

import { FILTROS_BANDEJA_VACIOS, PESTANAS } from './bandeja';
import type { Antiguedad, FiltrosBandeja, Pestana } from './bandeja';

const CLAVES = {
  pestana: 'a_estado',
  nivel: 'a_nivel',
  tipo: 'a_tipo',
  ambito: 'a_ambito',
  responsable: 'a_resp',
  antiguedad: 'a_edad',
  desde: 'a_desde',
} as const satisfies Record<keyof FiltrosBandeja, string>;

const ANTIGUEDADES: readonly Antiguedad[] = ['', 'hasta7', 'de8a30', 'mas30'];

export function leerFiltrosBandeja(parametros: URLSearchParams): FiltrosBandeja {
  const pestana = parametros.get(CLAVES.pestana);
  const nivel = parametros.get(CLAVES.nivel);
  const edad = parametros.get(CLAVES.antiguedad) ?? '';
  const desde = parametros.get(CLAVES.desde);
  return {
    pestana: (PESTANAS as readonly string[]).includes(pestana ?? '') ? (pestana as Pestana) : FILTROS_BANDEJA_VACIOS.pestana,
    nivel: nivel === 'aviso' || nivel === 'critica' ? nivel : '',
    tipo: parametros.get(CLAVES.tipo) ?? '',
    ambito: parametros.get(CLAVES.ambito) ?? '',
    responsable: parametros.get(CLAVES.responsable) ?? '',
    antiguedad: (ANTIGUEDADES as readonly string[]).includes(edad) ? (edad as Antiguedad) : '',
    desde: desde !== null && /^\d{4}-\d{2}-\d{2}(T[\w:.+-]+)?$/.test(desde) ? desde : null,
  };
}

/** Copia de los parámetros con los filtros indicados cambiados (los vacíos se quitan; el resto se conserva). */
export function escribirFiltrosBandeja(actuales: URLSearchParams, cambios: Partial<FiltrosBandeja>): URLSearchParams {
  const nuevos = new URLSearchParams(actuales);
  for (const [campo, valor] of Object.entries(cambios) as [keyof FiltrosBandeja, string | null][]) {
    const vacio = valor === null || valor === '' || (campo === 'pestana' && valor === FILTROS_BANDEJA_VACIOS.pestana);
    if (vacio) nuevos.delete(CLAVES[campo]);
    else nuevos.set(CLAVES[campo], valor);
  }
  return nuevos;
}

/** Enlace a la bandeja con filtros (por ejemplo `{ nivel: 'critica' }` desde la insignia). */
export function rutaDeBandeja(cambios: Partial<FiltrosBandeja> = {}): string {
  const texto = escribirFiltrosBandeja(new URLSearchParams(), cambios).toString();
  return texto === '' ? '/alertas' : `/alertas?${texto}`;
}
