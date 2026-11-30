/**
 * «Nuevas desde tu última visita»: la marca de tiempo de la última visita se guarda por usuario en el
 * almacenamiento local del navegador (comodidad por navegador, no estado crítico). Si el almacenamiento
 * falla, se omite el aviso y el resto sigue funcionando.
 */

import type { AlertaGestion } from './tipos';

/** Tiempo fuera de la pestaña a partir del cual, al volver, se evalúa de nuevo el aviso. */
export const AUSENCIA_PARA_AVISAR_MS = 60 * 60 * 1000;

export interface Almacen {
  getItem: (clave: string) => string | null;
  setItem: (clave: string, valor: string) => void;
}

export const claveDeVisita = (prefijo: string, usuarioId: string): string => `${prefijo}alertas-visita:${usuarioId}`;

/** Almacenamiento local, o `null` si el navegador no lo da (modo privado, datos bloqueados). */
export function almacenLocal(): Almacen | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function leerVisita(almacen: Almacen | null, clave: string): string | null {
  if (almacen === null) return null;
  try {
    const valor = almacen.getItem(clave);
    return valor !== null && !Number.isNaN(new Date(valor).getTime()) ? valor : null;
  } catch {
    return null;
  }
}

export function guardarVisita(almacen: Almacen | null, clave: string, instante: Date): boolean {
  if (almacen === null) return false;
  try {
    almacen.setItem(clave, instante.toISOString());
    return true;
  } catch {
    return false;
  }
}

export interface AvisoNuevas {
  cantidad: number;
  /** Primera alerta crítica nueva, si la hay (el aviso la nombra primero). */
  critica: AlertaGestion | null;
  /** Instante de la última visita (para enlazar a la bandeja filtrada). */
  desde: string;
}

/** Alertas abiertas o en revisión con `abierta_en` posterior a la última visita; `null` si no hay ninguna. */
export function evaluarAviso(ultimaVisita: string | null, vivas: readonly AlertaGestion[]): AvisoNuevas | null {
  if (ultimaVisita === null) return null;
  const limite = new Date(ultimaVisita).getTime();
  const nuevas = vivas.filter((a) => new Date(a.abierta_en).getTime() > limite);
  if (nuevas.length === 0) return null;
  const criticas = nuevas.filter((a) => a.nivel === 'critica').sort((a, b) => (a.abierta_en < b.abierta_en ? 1 : -1));
  return { cantidad: nuevas.length, critica: criticas[0] ?? null, desde: ultimaVisita };
}

export function cuentaDeAlertas(vivas: readonly Pick<AlertaGestion, 'nivel'>[]): { total: number; criticas: number } {
  return { total: vivas.length, criticas: vivas.filter((a) => a.nivel === 'critica').length };
}

export function etiquetaDeInsignia({ total, criticas }: { total: number; criticas: number }): string {
  const abiertas = `${String(total)} ${total === 1 ? 'alerta abierta' : 'alertas abiertas'}`;
  if (criticas === 0) return abiertas;
  return `${abiertas}, ${String(criticas)} ${criticas === 1 ? 'crítica' : 'críticas'}`;
}
