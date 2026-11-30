import { useCallback, useMemo } from 'react';

import {
  PREFIJO_SELECCION,
  codificarLista,
  decodificarLista,
  esClaveDeSeleccion,
  leerParametros,
} from './serializar';
import type { ParametrosCrudos } from './serializar';
import { useBusqueda } from './useBusqueda';

export type Seleccion = Record<string, string[]>;

export interface ModificadorSeleccion {
  /** Ctrl, Mayús o Cmd + clic: suma el valor a la selección de esa dimensión en vez de reemplazarla. */
  sumar: boolean;
}

export type FilaConsultable = Record<string, unknown>;

export interface SeleccionCruzada {
  vistaId: string;
  /** Valores seleccionados por dimensión (`{ comision: ['id1'], estado: ['en_riesgo'] }`). */
  seleccion: Seleccion;
  /** Alterna un valor: lo quita si ya estaba, lo suma con `sumar` o reemplaza la selección de la dimensión. */
  alternar: (dimension: string, valor: string, modificador?: ModificadorSeleccion) => void;
  /** Quita un valor puntual (chips removibles). */
  quitar: (dimension: string, valor: string) => void;
  /** Quita todas las selecciones (botón «Limpiar selección»). */
  limpiar: () => void;
  /**
   * Predicado para filtrar las filas que alimentan a un elemento: aplica las selecciones de TODAS las
   * dimensiones salvo `excluyendoDim` (cada elemento filtra a los demás pero no a sí mismo). Sin
   * argumento aplica todas. La fila debe tener una propiedad por dimensión (`fila[dimension]`).
   */
  predicado: (excluyendoDim?: string) => (fila: FilaConsultable) => boolean;
  /** `true` si hay alguna selección. */
  hayEleccion: boolean;
}

/** Selecciones `x.<dimension>` de unos parámetros de URL. */
export function seleccionDesdeParametros(parametros: ParametrosCrudos): Seleccion {
  const seleccion: Seleccion = {};
  for (const [clave, crudo] of parametros) {
    if (!esClaveDeSeleccion(clave)) continue;
    const valores = decodificarLista(crudo);
    if (valores.length > 0) seleccion[clave.slice(PREFIJO_SELECCION.length)] = valores;
  }
  return seleccion;
}

export function parametrosConSeleccion(base: ParametrosCrudos, seleccion: Seleccion): ParametrosCrudos {
  const resultado = new Map(base);
  for (const clave of [...resultado.keys()]) if (esClaveDeSeleccion(clave)) resultado.delete(clave);
  for (const [dimension, valores] of Object.entries(seleccion)) {
    if (valores.length > 0) resultado.set(`${PREFIJO_SELECCION}${dimension}`, codificarLista(valores));
  }
  return resultado;
}

/** Alterna `valor` en la selección (función pura). */
export function alternarSeleccion(
  actual: Seleccion,
  dimension: string,
  valor: string,
  modificador: ModificadorSeleccion = { sumar: false },
): Seleccion {
  const previos = actual[dimension] ?? [];
  if (previos.includes(valor)) return sinValor(actual, dimension, valor);
  return { ...actual, [dimension]: modificador.sumar ? [...previos, valor] : [valor] };
}

/** Quita `valor` de la selección de `dimension` (y la dimensión si queda vacía). */
export function sinValor(actual: Seleccion, dimension: string, valor: string): Seleccion {
  const resultado: Seleccion = {};
  for (const [clave, valores] of Object.entries(actual)) {
    const resto = clave === dimension ? valores.filter((v) => v !== valor) : valores;
    if (resto.length > 0) resultado[clave] = resto;
  }
  return resultado;
}

function textoDe(valor: unknown): string {
  return typeof valor === 'string' ? valor : typeof valor === 'number' || typeof valor === 'boolean' ? String(valor) : '';
}

export function crearPredicado(seleccion: Seleccion, excluyendoDim?: string): (fila: FilaConsultable) => boolean {
  const activas = Object.entries(seleccion).filter(([dimension]) => dimension !== excluyendoDim);
  if (activas.length === 0) return () => true;
  return (fila) =>
    activas.every(([dimension, valores]) => {
      const valor = fila[dimension];
      return valor !== null && valor !== undefined && valores.includes(textoDe(valor));
    });
}

/**
 * Selección cruzada de una vista: clic en una barra, celda o fila filtra a los demás elementos. Vive en
 * la URL (`x.<dimension>=valor`), así que se comparte por enlace, y se descarta sola al navegar a otra
 * vista desde el menú (los enlaces internos no llevan parámetros `x.*`).
 */
export function useSeleccionCruzada(vistaId: string): SeleccionCruzada {
  const { search, modificar } = useBusqueda();
  const parametros = useMemo(() => leerParametros(search), [search]);
  const seleccion = useMemo(() => seleccionDesdeParametros(parametros), [parametros]);

  const aplicar = useCallback(
    (transformar: (actual: Seleccion) => Seleccion) => {
      modificar((base) => parametrosConSeleccion(base, transformar(seleccionDesdeParametros(base))));
    },
    [modificar],
  );

  const alternar = useCallback(
    (dimension: string, valor: string, modificador?: ModificadorSeleccion) => {
      aplicar((actual) => alternarSeleccion(actual, dimension, valor, modificador));
    },
    [aplicar],
  );
  const quitar = useCallback(
    (dimension: string, valor: string) => {
      aplicar((actual) => sinValor(actual, dimension, valor));
    },
    [aplicar],
  );
  const limpiar = useCallback(() => {
    aplicar(() => ({}));
  }, [aplicar]);
  const predicado = useCallback(
    (excluyendoDim?: string) => crearPredicado(seleccion, excluyendoDim),
    [seleccion],
  );

  return useMemo(
    () => ({
      vistaId,
      seleccion,
      alternar,
      quitar,
      limpiar,
      predicado,
      hayEleccion: Object.keys(seleccion).length > 0,
    }),
    [vistaId, seleccion, alternar, quitar, limpiar, predicado],
  );
}
