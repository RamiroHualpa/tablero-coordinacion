/**
 * Serie del minigráfico de una alerta: la evolución, en las últimas 10 semanas, del indicador que la originó.
 * Una alerta de comisión tiene una serie; una de dictado, una por comisión (en orden de nombre, no de valor).
 */

import type { Catalogo } from '../../../datos/consultas/catalogo';
import type { IndicadorComision } from '../../../datos/tipos';
import { diaLocal, sumarDias } from '../../_lectura/fechas';
import { definicionDeTipo } from '../contexto/tipos';
import type { AlertaGestion } from './tipos';

export const SEMANAS_DE_SERIE = 10;
export const MINIMO_DE_PUNTOS = 3;

export interface PuntoSerie {
  fecha: string;
  valor: number | null;
}

export interface SerieAlerta {
  nombre: string;
  puntos: PuntoSerie[];
}

export type DatosMinigrafico =
  | { tipo: 'sin_serie'; motivo: string }
  | { tipo: 'corta' }
  | {
      tipo: 'serie';
      series: SerieAlerta[];
      /** Fechas del eje, de la más vieja a la más nueva. */
      fechas: string[];
      unidad: 'fraccion' | 'dias';
      umbral: number | null;
      /** Primera fecha del eje desde la apertura de la alerta (para marcarla), o `null` si es anterior a la serie. */
      apertura: string | null;
    };

export function construirSerie(
  alerta: AlertaGestion,
  catalogo: Catalogo,
  filas: readonly IndicadorComision[],
): DatosMinigrafico {
  const definicion = definicionDeTipo(alerta.tipo);
  if (definicion === undefined || definicion.unidad === 'desconocida') {
    return { tipo: 'sin_serie', motivo: 'Este tipo de alerta no tiene una serie propia.' };
  }
  if (alerta.ambito === 'carrera') {
    return { tipo: 'sin_serie', motivo: 'Una alerta de carrera no tiene serie propia: mirá las comisiones desde el Panorama.' };
  }
  const comisiones =
    alerta.ambito === 'comision'
      ? [{ id: alerta.ambito_id, nombre: catalogo.completaPorComisionId.get(alerta.ambito_id)?.comision.nombre ?? 'Comisión' }]
      : (catalogo.comisionesDeDictado.get(alerta.ambito_id) ?? []).map((c) => ({ id: c.id, nombre: c.nombre }));

  const serieDe = (comisionId: string): PuntoSerie[] =>
    filas
      .filter((f) => f.comision_id === comisionId)
      .map((f) => ({ fecha: f.fecha, valor: definicion.serie(f) }))
      .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));

  const crudas = comisiones.map((c) => ({ nombre: c.nombre, puntos: serieDe(c.id) }));
  const todas = crudas.flatMap((s) => s.puntos.map((p) => p.fecha));
  if (todas.length === 0) return { tipo: 'corta' };
  const ultimaFecha = todas.reduce((max, f) => (f > max ? f : max), todas[0] ?? '');
  const desde = sumarDias(ultimaFecha, -7 * SEMANAS_DE_SERIE);
  const series = crudas.map((s) => ({ nombre: s.nombre, puntos: s.puntos.filter((p) => p.fecha > desde) }));
  if (series.every((s) => s.puntos.filter((p) => p.valor !== null).length < MINIMO_DE_PUNTOS)) return { tipo: 'corta' };

  const fechas = [...new Set(series.flatMap((s) => s.puntos.map((p) => p.fecha)))].sort();
  const diaApertura = diaLocal(alerta.abierta_en);
  const apertura = fechas.find((f) => f >= diaApertura) ?? null;
  return {
    tipo: 'serie',
    series,
    fechas,
    unidad: definicion.unidad,
    umbral: alerta.umbral,
    apertura: apertura !== null && diaApertura >= (fechas[0] ?? '') ? apertura : null,
  };
}
