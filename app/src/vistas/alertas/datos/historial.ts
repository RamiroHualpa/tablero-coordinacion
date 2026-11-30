/**
 * Lógica pura de la bitácora y del historial de una alerta: orden, composición del historial con los hechos de
 * la alerta, texto de las entradas automáticas, búsqueda sin acentos y agrupación por día.
 */

import { ETIQUETA_ESTADO, esCierreAutomatico } from './estados';
import type { AlertaGestion, EntradaBitacora } from './tipos';

export type TipoItem = 'apertura' | 'cambio' | 'nota' | 'cierre' | 'heredada';

export interface ItemHistorial {
  id: string;
  tipo: TipoItem;
  /** Instante ISO o `null` (la nota heredada no tiene hora). */
  cuando: string | null;
  texto: string;
  autorId: string | null;
}

/** Instante de una entrada: `creado_en` si lo trae; si no, el mediodía de su fecha (hora de Mendoza, UTC-3). */
export function instanteDe(entrada: Pick<EntradaBitacora, 'fecha' | 'creado_en'>): string {
  return entrada.creado_en ?? `${entrada.fecha}T15:00:00.000Z`;
}

/** Orden cronológico (más viejas primero); el empate conserva el orden de llegada. */
export function ordenarEntradas<T extends Pick<EntradaBitacora, 'fecha' | 'creado_en'>>(entradas: readonly T[], descendente = false): T[] {
  const con = entradas.map((e, indice) => ({ e, indice, t: new Date(instanteDe(e)).getTime() }));
  con.sort((a, b) => (descendente ? b.t - a.t || b.indice - a.indice : a.t - b.t || a.indice - b.indice));
  return con.map((c) => c.e);
}

const ESTADOS_POR_CODIGO: Readonly<Record<string, string>> = {
  abierta: ETIQUETA_ESTADO.abierta,
  en_revision: ETIQUETA_ESTADO.en_revision,
  resuelta: ETIQUETA_ESTADO.resuelta,
  descartada: ETIQUETA_ESTADO.descartada,
};

/** «Estado: abierta → en_revision; Responsable asignado» pasa a «Estado: Abierta → En revisión; …». */
export function textoDeEntradaAutomatica(texto: string): string {
  return texto.replace(/Estado: (\w+) → (\w+)/g, (_todo, desde: string, hacia: string) => {
    return `Estado: ${ESTADOS_POR_CODIGO[desde] ?? desde} → ${ESTADOS_POR_CODIGO[hacia] ?? hacia}`;
  });
}

/**
 * Historial de una alerta: apertura, entradas de bitácora vinculadas (cambios automáticos y notas
 * humanas), cierre automático y, si hay texto previo en `alerta.notas`, la «nota heredada».
 */
export function componerHistorial(alerta: AlertaGestion, entradas: readonly EntradaBitacora[]): ItemHistorial[] {
  const items: ItemHistorial[] = [];
  const nivel = alerta.nivel === 'critica' ? 'crítica' : 'de aviso';
  const propias = ordenarEntradas(entradas.filter((e) => e.alerta_id === alerta.id));
  for (const e of propias) {
    items.push({
      id: e.id,
      tipo: e.automatica ? 'cambio' : 'nota',
      cuando: instanteDe(e),
      texto: e.automatica ? textoDeEntradaAutomatica(e.texto) : e.texto,
      autorId: e.autor_id,
    });
  }
  if (alerta.cerrada_en !== null && esCierreAutomatico(alerta)) {
    items.push({ id: `cierre:${alerta.id}`, tipo: 'cierre', cuando: alerta.cerrada_en, texto: 'Resuelta automáticamente: la condición dejó de cumplirse.', autorId: null });
  }
  items.sort((a, b) => (a.cuando === null || b.cuando === null ? 0 : new Date(a.cuando).getTime() - new Date(b.cuando).getTime()));
  // La apertura va siempre primera y la nota heredada, justo después: son anteriores a lo que registró la gestión.
  const inicio: ItemHistorial[] = [
    { id: `apertura:${alerta.id}`, tipo: 'apertura', cuando: alerta.abierta_en, texto: `Alerta ${nivel} abierta.`, autorId: null },
  ];
  if (alerta.notas !== null && alerta.notas.trim() !== '') {
    inicio.push({ id: `heredada:${alerta.id}`, tipo: 'heredada', cuando: null, texto: alerta.notas, autorId: null });
  }
  return [...inicio, ...items];
}

/** Minúsculas y sin acentos: la búsqueda no distingue ni una ni otra cosa. */
export function sinAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

export function coincideTexto(texto: string, busqueda: string): boolean {
  const buscado = sinAcentos(busqueda).trim();
  return buscado === '' || sinAcentos(texto).includes(buscado);
}

export interface GrupoDia<T> {
  dia: string;
  entradas: T[];
}

/** Agrupa por día conservando el orden recibido (la línea de tiempo llega ya en orden descendente). */
export function agruparPorDia<T extends Pick<EntradaBitacora, 'fecha'>>(entradas: readonly T[]): GrupoDia<T>[] {
  const grupos: GrupoDia<T>[] = [];
  for (const e of entradas) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.dia === e.fecha) ultimo.entradas.push(e);
    else grupos.push({ dia: e.fecha, entradas: [e] });
  }
  return grupos;
}

/** `2026-11-18` → `18/11/2026`. */
export function formatearDia(fecha: string): string {
  return `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}`;
}

/** Prefijo de una corrección: «Corrige la entrada del 18/11/2026: ». */
export function prefijoDeCorreccion(fecha: string): string {
  return `Corrige la entrada del ${formatearDia(fecha)}: `;
}
