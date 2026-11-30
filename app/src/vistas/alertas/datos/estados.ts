/**
 * Máquina de estados de la gestión (réplica de `calculo.aplicar_gestion` del change 7) y textos de estado.
 * La base es la que decide; esto solo evita ofrecer botones que la función rechazaría.
 */

import type { AlertaGestion, EstadoAlerta } from './tipos';

export const TRANSICIONES: Readonly<Record<EstadoAlerta, readonly EstadoAlerta[]>> = {
  abierta: ['en_revision', 'resuelta', 'descartada'],
  en_revision: ['abierta', 'resuelta', 'descartada'],
  resuelta: [],
  descartada: ['abierta'],
};

export const ETIQUETA_ESTADO: Readonly<Record<EstadoAlerta, string>> = {
  abierta: 'Abierta',
  en_revision: 'En revisión',
  resuelta: 'Resuelta',
  descartada: 'Descartada',
};

export function transicionValida(desde: EstadoAlerta, hacia: EstadoAlerta): boolean {
  return TRANSICIONES[desde].includes(hacia);
}

/** Etiqueta del botón que lleva a cada estado, según desde dónde se parte. */
export function etiquetaAccion(desde: EstadoAlerta, hacia: EstadoAlerta): string {
  if (hacia === 'abierta') return desde === 'descartada' ? 'Reabrir' : 'Volver a abierta';
  if (hacia === 'en_revision') return 'Tomar (en revisión)';
  if (hacia === 'resuelta') return 'Marcar como resuelta';
  return 'Descartar';
}

/** `true` si la alerta se cerró sola porque la condición dejó de cumplirse. */
export function esCierreAutomatico(alerta: AlertaGestion): boolean {
  if (alerta.estado !== 'resuelta') return false;
  // El seed del demo no trae la columna: una resuelta sin responsable ni notas se cerró sola.
  return alerta.cerrada_automaticamente ?? (alerta.responsable_id === null && alerta.notas === null);
}

/** «Condición resuelta, pendiente de cierre»: la gestión sigue pero la condición ya no se cumple. */
export function condicionResuelta(alerta: AlertaGestion): boolean {
  return (alerta.estado === 'abierta' || alerta.estado === 'en_revision') && alerta.condicion_vigente === false;
}

/** ¿Está viva (abierta o en revisión)? */
export function estaViva(alerta: Pick<AlertaGestion, 'estado'>): boolean {
  return alerta.estado === 'abierta' || alerta.estado === 'en_revision';
}

/** Traducción de los códigos de dominio de `gestionar_alerta` y `gestionar_alertas`. */
const MENSAJES: Readonly<Record<string, string>> = {
  NO_AUTENTICADO: 'Tu sesión venció. Ingresá de nuevo para gestionar alertas.',
  SIN_PERFIL: 'Tu usuario no tiene un perfil activo.',
  SIN_PERMISO: 'Tu rol no puede gestionar alertas.',
  ALERTA_NO_ENCONTRADA: 'La alerta ya no existe o está fuera de tu alcance.',
  CAMBIO_VACIO: 'El cambio no modifica nada: la alerta ya estaba así.',
  ESTADO_INVALIDO: 'El estado elegido no es válido.',
  RESPONSABLE_INVALIDO: 'Esa persona no puede ser responsable: no es un perfil activo dentro de tu alcance.',
  NOTAS_INVALIDAS: 'El texto de las notas no es válido.',
  TRANSICION_INVALIDA: 'Esa alerta no admite ese cambio de estado desde su estado actual.',
  ALERTA_VIGENTE_DUPLICADA: 'No se puede reabrir: ya hay otra alerta abierta o en revisión por la misma condición.',
  LOTE_VACIO: 'No hay alertas seleccionadas.',
  LOTE_DEMASIADO_GRANDE: 'Se pueden gestionar hasta 200 alertas por vez.',
  ERROR_DE_RED: 'No se pudo conectar. Revisá la conexión y probá de nuevo.',
};

export function mensajeDeCodigo(codigo: string): string {
  return MENSAJES[codigo] ?? `No se pudo aplicar el cambio (${codigo}).`;
}
