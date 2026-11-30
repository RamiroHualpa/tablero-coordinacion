/**
 * Lógica pura de la bandeja: filtros (nivel, tipo, estado, ámbito, responsable, antigüedad), orden por defecto
 * (críticas primero y luego las más antiguas), conteo por pestaña y qué alertas de una selección admiten un
 * cambio en lote. Sin métricas por persona: el responsable es solo un dato de contacto.
 */

import { diaLocal } from '../../_lectura/fechas';
import { claveAmbito, dentroDeFiltros } from '../contexto/ambitos';
import type { IdsDeFiltros } from '../contexto/ambitos';
import { ETIQUETA_ESTADO, estaViva, transicionValida } from './estados';
import type { AlertaGestion, CambiosAlerta, EstadoAlerta } from './tipos';

export type Pestana = 'vigentes' | EstadoAlerta;
export const PESTANAS: readonly Pestana[] = ['vigentes', 'abierta', 'en_revision', 'resuelta', 'descartada'];

export const ETIQUETA_PESTANA: Readonly<Record<Pestana, string>> = {
  vigentes: 'Abiertas y en revisión',
  abierta: 'Abiertas',
  en_revision: 'En revisión',
  resuelta: 'Resueltas',
  descartada: 'Descartadas',
};

export type Antiguedad = '' | 'hasta7' | 'de8a30' | 'mas30';

export interface FiltrosBandeja {
  pestana: Pestana;
  nivel: '' | 'aviso' | 'critica';
  tipo: string;
  /** `ambito:id` o vacío. */
  ambito: string;
  /** Vacío, `ninguno`, `yo` o el id de una persona. */
  responsable: string;
  antiguedad: Antiguedad;
  /** Abiertas desde un día (`AAAA-MM-DD`) o un instante ISO (el enlace del aviso de alertas nuevas). */
  desde: string | null;
}

export const FILTROS_BANDEJA_VACIOS: FiltrosBandeja = {
  pestana: 'vigentes',
  nivel: '',
  tipo: '',
  ambito: '',
  responsable: '',
  antiguedad: '',
  desde: null,
};

const DIA_MS = 86_400_000;

/** Días enteros transcurridos desde la apertura. */
export function diasAbierta(alerta: Pick<AlertaGestion, 'abierta_en'>, ahora: Date): number {
  return Math.max(0, Math.floor((ahora.getTime() - new Date(alerta.abierta_en).getTime()) / DIA_MS));
}

export function enPestana(alerta: Pick<AlertaGestion, 'estado'>, pestana: Pestana): boolean {
  return pestana === 'vigentes' ? estaViva(alerta) : alerta.estado === pestana;
}

function coincideAntiguedad(alerta: AlertaGestion, antiguedad: Antiguedad, ahora: Date): boolean {
  if (antiguedad === '') return true;
  const dias = diasAbierta(alerta, ahora);
  if (antiguedad === 'hasta7') return dias <= 7;
  if (antiguedad === 'de8a30') return dias > 7 && dias <= 30;
  return dias > 30;
}

function coincideDesde(alerta: AlertaGestion, desde: string | null): boolean {
  if (desde === null) return true;
  if (desde.length <= 10) return diaLocal(alerta.abierta_en) >= desde;
  return new Date(alerta.abierta_en).getTime() > new Date(desde).getTime();
}

function coincideResponsable(alerta: AlertaGestion, responsable: string, yo: string): boolean {
  if (responsable === '') return true;
  if (responsable === 'ninguno') return alerta.responsable_id === null;
  if (responsable === 'yo') return alerta.responsable_id === yo;
  return alerta.responsable_id === responsable;
}

/** Aplica los filtros de la bandeja (menos la pestaña, que cuenta aparte) y los filtros globales del encabezado. */
export function filtrarSinPestana(
  alertas: readonly AlertaGestion[],
  filtros: FiltrosBandeja,
  contexto: { ahora: Date; yo: string; globales: IdsDeFiltros },
): AlertaGestion[] {
  return alertas.filter(
    (a) =>
      dentroDeFiltros(a.ambito, a.ambito_id, contexto.globales) &&
      (filtros.nivel === '' || a.nivel === filtros.nivel) &&
      (filtros.tipo === '' || a.tipo === filtros.tipo) &&
      (filtros.ambito === '' || claveAmbito(a.ambito, a.ambito_id) === filtros.ambito) &&
      coincideResponsable(a, filtros.responsable, contexto.yo) &&
      coincideAntiguedad(a, filtros.antiguedad, contexto.ahora) &&
      coincideDesde(a, filtros.desde),
  );
}

/** Críticas primero y, dentro de cada nivel, las más antiguas arriba (las vigentes) o las cerradas más recientes. */
export function ordenarBandeja(alertas: readonly AlertaGestion[]): AlertaGestion[] {
  return [...alertas].sort((a, b) => {
    if (a.nivel !== b.nivel) return a.nivel === 'critica' ? -1 : 1;
    if (estaViva(a) && estaViva(b)) return a.abierta_en < b.abierta_en ? -1 : a.abierta_en > b.abierta_en ? 1 : 0;
    const ca = a.cerrada_en ?? a.abierta_en;
    const cb = b.cerrada_en ?? b.abierta_en;
    return ca < cb ? 1 : ca > cb ? -1 : 0;
  });
}

export function contarPorPestana(alertasSinPestana: readonly AlertaGestion[]): Record<Pestana, number> {
  const cuenta = { vigentes: 0, abierta: 0, en_revision: 0, resuelta: 0, descartada: 0 } satisfies Record<Pestana, number>;
  for (const a of alertasSinPestana) {
    cuenta[a.estado] += 1;
    if (estaViva(a)) cuenta.vigentes += 1;
  }
  return cuenta;
}

export interface PlanDeLote {
  /** Alertas que admiten el cambio. */
  aplicables: AlertaGestion[];
  /** Alertas que quedan fuera, con el motivo. */
  excluidas: { alerta: AlertaGestion; motivo: string }[];
}

/**
 * Separa lo que admite un cambio masivo de lo que no (transición inválida o cambio que no modifica nada):
 * como el lote es de todo o nada, una sola alerta inválida lo frenaría entero.
 */
export function planificarLote(seleccion: readonly AlertaGestion[], cambios: CambiosAlerta): PlanDeLote {
  const aplicables: AlertaGestion[] = [];
  const excluidas: PlanDeLote['excluidas'] = [];
  for (const alerta of seleccion) {
    if (cambios.estado !== undefined && !transicionValida(alerta.estado, cambios.estado)) {
      excluidas.push({ alerta, motivo: `no admite pasar de ${ETIQUETA_ESTADO[alerta.estado]} a ${ETIQUETA_ESTADO[cambios.estado]}` });
    } else if (cambios.estado === undefined && cambios.responsable_id !== undefined && alerta.responsable_id === cambios.responsable_id) {
      excluidas.push({ alerta, motivo: 'ya tiene ese responsable' });
    } else {
      aplicables.push(alerta);
    }
  }
  return { aplicables, excluidas };
}
