import { useCallback, useMemo } from 'react';

import { useCatalogo } from '../datos/consultas/catalogo';
import { resolverFiltros } from './resolver';
import { useBusqueda } from './useBusqueda';
import type { FiltrosResueltos } from './resolver';
import { codificarLista, codificarValor, decodificarLista, decodificarValor, escribirParametros, leerParametros } from './serializar';
import type { ParametrosCrudos } from './serializar';
import { CLAVES_FILTRO, CLAVES_MULTIPLES, FILTROS_VACIOS } from './tipos';
import type { FiltrosDeDatos, ValoresFiltros } from './tipos';

/** Valores crudos de la URL (sin validar contra el catálogo). */
export function filtrosDesdeParametros(parametros: ParametrosCrudos): ValoresFiltros {
  const valores: ValoresFiltros = { ...FILTROS_VACIOS };
  for (const clave of CLAVES_MULTIPLES) valores[clave] = decodificarLista(parametros.get(clave));
  const desde = parametros.get('desde');
  const hasta = parametros.get('hasta');
  valores.desde = desde === undefined || desde === '' ? null : decodificarValor(desde);
  valores.hasta = hasta === undefined || hasta === '' ? null : decodificarValor(hasta);
  return valores;
}

/** Aplica los filtros a un conjunto de parámetros (conserva el resto, por ejemplo las selecciones `x.*`). */
export function parametrosConFiltros(base: ParametrosCrudos, valores: ValoresFiltros): ParametrosCrudos {
  const resultado = new Map(base);
  for (const clave of CLAVES_FILTRO) resultado.delete(clave);
  for (const clave of CLAVES_MULTIPLES) {
    if (valores[clave].length > 0) resultado.set(clave, codificarLista(valores[clave]));
  }
  if (valores.desde !== null) resultado.set('desde', codificarValor(valores.desde));
  if (valores.hasta !== null) resultado.set('hasta', codificarValor(valores.hasta));
  return resultado;
}

export interface ResultadoFiltros
  extends Omit<FiltrosResueltos, 'carreraIds' | 'comisionIds' | 'dictadoIds' | 'hayFiltros'>,
    FiltrosDeDatos {
  /** Reemplaza los filtros indicados (los demás se conservan) y actualiza la URL. */
  set: (parcial: Partial<ValoresFiltros>) => void;
  /** Quita todos los filtros globales (las selecciones cruzadas `x.*` no se tocan). */
  limpiar: () => void;
  /**
   * Filtra filas ya cargadas: una fila con `comision_id` se queda si la comisión cumple los filtros; con
   * `dictado_id`, si el dictado cumple (se prueba primero `comision_id`).
   */
  aplicarAFilas: <T extends { comision_id?: string | null; dictado_id?: string | null }>(filas: readonly T[]) => T[];
  /** Búsqueda (`?a=b`) de la URL actual con los filtros y sin selecciones, para armar enlaces. */
  busquedaDeFiltros: string;
}

/**
 * Filtros globales sincronizados con la URL (`#/ruta?carrera=TUP&periodo=2026-2C`): `valores` (ya
 * validados contra el catálogo y el alcance), `descartados` (lo que se ignoró), `opciones` en cascada,
 * `comisionIds`/`dictadoIds`/`carreraIds` (lo que cumple), `set`, `limpiar` y `aplicarAFilas`.
 * Es el objeto que se le pasa a `useIndicadores`, `useAlertasAbiertas` y `useSnapshots`.
 */
export function useFiltros(): ResultadoFiltros {
  const catalogo = useCatalogo();
  const { search, modificar } = useBusqueda();

  const parametros = useMemo(() => leerParametros(search), [search]);
  const crudos = useMemo(() => filtrosDesdeParametros(parametros), [parametros]);
  const resueltos = useMemo(() => resolverFiltros(catalogo.data, crudos), [catalogo.data, crudos]);
  const catalogoDatos = catalogo.data;

  const set = useCallback(
    (parcial: Partial<ValoresFiltros>) => {
      modificar((actuales) => {
        // Se parte de los valores válidos: lo que la URL traía de más no se arrastra.
        const base = resolverFiltros(catalogoDatos, filtrosDesdeParametros(actuales)).valores;
        return parametrosConFiltros(actuales, { ...base, ...parcial });
      });
    },
    [catalogoDatos, modificar],
  );

  const limpiar = useCallback(() => {
    modificar((actuales) => parametrosConFiltros(actuales, FILTROS_VACIOS));
  }, [modificar]);

  const { comisionIds, dictadoIds, hayFiltros, listo } = resueltos;
  const aplicarAFilas = useCallback(
    <T extends { comision_id?: string | null; dictado_id?: string | null }>(filas: readonly T[]): T[] => {
      if (!listo) return [...filas];
      return filas.filter((fila) => {
        if (fila.comision_id !== undefined && fila.comision_id !== null) return comisionIds.has(fila.comision_id);
        if (fila.dictado_id !== undefined && fila.dictado_id !== null) return dictadoIds.has(fila.dictado_id);
        return true;
      });
    },
    [comisionIds, dictadoIds, listo],
  );

  const busquedaDeFiltros = useMemo(() => {
    const sin = new Map(parametros);
    for (const clave of [...sin.keys()]) if (clave.startsWith('x.')) sin.delete(clave);
    return escribirParametros(sin);
  }, [parametros]);

  return useMemo(
    () => ({
      ...resueltos,
      hayFiltros,
      desde: resueltos.valores.desde,
      hasta: resueltos.valores.hasta,
      tipos: resueltos.valores.tipo,
      set,
      limpiar,
      aplicarAFilas,
      busquedaDeFiltros,
    }),
    [resueltos, hayFiltros, set, limpiar, aplicarAFilas, busquedaDeFiltros],
  );
}
