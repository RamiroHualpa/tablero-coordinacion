/**
 * Tipos propios de la vista de alertas. Extienden las filas de `datos/tipos` con las columnas que agregan
 * los changes 3 y 7 (`cerrada_automaticamente`, `condicion_vigente`, `evaluada_en`, `creado_en`): el seed del
 * modo demo puede no traerlas, por eso son opcionales y se leen con tolerancia.
 */

import type { Alerta, AmbitoAlerta, Bitacora, EstadoAlerta } from '../../../datos/tipos';

export type { AmbitoAlerta, EstadoAlerta };

export interface AlertaGestion extends Alerta {
  cerrada_automaticamente?: boolean | null;
  condicion_vigente?: boolean | null;
  evaluada_en?: string | null;
}

export interface EntradaBitacora extends Bitacora {
  /** Instante de alta (desempata el orden dentro del día). */
  creado_en?: string | null;
}

/** Cambios que acepta `gestionar_alerta`: las claves ausentes no se tocan. */
export interface CambiosAlerta {
  estado?: EstadoAlerta;
  /** `null` quita el responsable. */
  responsable_id?: string | null;
}

/** Respuesta de `gestionar_alerta` (los errores de dominio vienen como valor, no como excepción). */
export type RespuestaGestion = { ok: true; alerta: AlertaGestion } | { ok: false; codigo: string };

/** Respuesta de `gestionar_alertas`: todo o nada; si falla, la primera alerta que lo impidió. */
export type RespuestaLote =
  | { ok: true; alertas: AlertaGestion[] }
  | { ok: false; codigo: string; alerta?: string };

/** Resultado que ve la interfaz: el código de dominio ya traducido a un mensaje. */
export type ResultadoGestion = { ok: true } | { ok: false; codigo: string; mensaje: string; alertaId?: string };

export const LIMITE_LOTE = 200;
export const LIMITE_TEXTO = 2000;

export const ESTADOS: readonly EstadoAlerta[] = ['abierta', 'en_revision', 'resuelta', 'descartada'];
