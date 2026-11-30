/**
 * Escrituras de la vista. Todo cambio de estado, responsable o notas pasa por `gestionar_alerta` (o
 * `gestionar_alertas` en lote), que valida y registra la bitácora automática en una sola transacción: la vista
 * nunca escribe `alerta` por otra vía. Las notas y decisiones humanas son filas nuevas de `bitacora`.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { UseMutationResult } from '@tanstack/react-query';

import { useCliente } from '../../../datos/cliente';
import type { ClienteDatos } from '../../../datos/cliente';
import { clavesConsulta } from '../../../datos/consultas';
import { mensajeDeCodigo } from './estados';
import { LIMITE_LOTE, LIMITE_TEXTO } from './tipos';
import type { AmbitoAlerta, CambiosAlerta, RespuestaGestion, RespuestaLote, ResultadoGestion } from './tipos';

const ERROR_RED = (mensaje: string): ResultadoGestion => ({ ok: false, codigo: 'ERROR_DE_RED', mensaje: `${mensajeDeCodigo('ERROR_DE_RED')} (${mensaje})` });

/** Cambia el estado y/o el responsable de una alerta; `nota` agrega una entrada humana (el motivo al descartar). */
export async function gestionarAlerta(
  cliente: ClienteDatos,
  alertaId: string,
  cambios: CambiosAlerta,
  nota: string | null = null,
): Promise<ResultadoGestion> {
  const respuesta = await cliente.rpc<RespuestaGestion>('gestionar_alerta', { p_alerta: alertaId, p_cambios: cambios, p_nota: nota });
  if (respuesta.error !== null) return ERROR_RED(respuesta.error.message);
  const datos = respuesta.data;
  if (datos === null) return ERROR_RED('sin respuesta');
  if (datos.ok) return { ok: true };
  return { ok: false, codigo: datos.codigo, mensaje: mensajeDeCodigo(datos.codigo), alertaId };
}

/** El mismo cambio sobre varias alertas en una sola llamada (todas o ninguna, hasta 200). */
export async function gestionarLote(
  cliente: ClienteDatos,
  alertaIds: readonly string[],
  cambios: CambiosAlerta,
  nota: string | null = null,
): Promise<ResultadoGestion> {
  if (alertaIds.length === 0) return { ok: false, codigo: 'LOTE_VACIO', mensaje: mensajeDeCodigo('LOTE_VACIO') };
  if (alertaIds.length > LIMITE_LOTE) {
    return { ok: false, codigo: 'LOTE_DEMASIADO_GRANDE', mensaje: mensajeDeCodigo('LOTE_DEMASIADO_GRANDE') };
  }
  const respuesta = await cliente.rpc<RespuestaLote>('gestionar_alertas', { p_alertas: [...alertaIds], p_cambios: cambios, p_nota: nota });
  if (respuesta.error !== null) return ERROR_RED(respuesta.error.message);
  const datos = respuesta.data;
  if (datos === null) return ERROR_RED('sin respuesta');
  if (datos.ok) return { ok: true };
  return { ok: false, codigo: datos.codigo, mensaje: mensajeDeCodigo(datos.codigo), ...(datos.alerta === undefined ? {} : { alertaId: datos.alerta }) };
}

export interface NuevaEntrada {
  ambito: AmbitoAlerta;
  ambitoId: string;
  /** Texto plano, 1 a 2000 caracteres (se recorta). */
  texto: string;
  autorId: string;
  /** Día local `AAAA-MM-DD` (se pasa explícito: el valor por omisión de la base es UTC). */
  fecha: string;
  alertaId?: string | null;
}

/** Valida el texto de una entrada: `null` si está bien, o el motivo. */
export function validarTexto(texto: string): string | null {
  const limpio = texto.trim();
  if (limpio === '') return 'El texto es obligatorio.';
  if (limpio.length > LIMITE_TEXTO) return `El texto no puede superar los ${String(LIMITE_TEXTO)} caracteres.`;
  return null;
}

/** Agrega una entrada humana a la bitácora (solo inserta: nunca edita ni borra). */
export async function agregarEntrada(cliente: ClienteDatos, entrada: NuevaEntrada): Promise<ResultadoGestion> {
  const problema = validarTexto(entrada.texto);
  if (problema !== null) return { ok: false, codigo: 'TEXTO_INVALIDO', mensaje: problema };
  const respuesta = await cliente.from('bitacora').insert({
    ambito: entrada.ambito,
    ambito_id: entrada.ambitoId,
    fecha: entrada.fecha,
    texto: entrada.texto.trim(),
    autor_id: entrada.autorId,
    alerta_id: entrada.alertaId ?? null,
    automatica: false,
  });
  if (respuesta.error === null) return { ok: true };
  if (respuesta.error.code === '42501') {
    return { ok: false, codigo: 'SIN_PERMISO', mensaje: 'No tenés permiso para registrar entradas en ese ámbito.' };
  }
  return ERROR_RED(respuesta.error.message);
}

function useRefrescar(): () => Promise<void> {
  const consultas = useQueryClient();
  return () => consultas.invalidateQueries({ queryKey: clavesConsulta.alertas() });
}

export interface ArgumentosGestion {
  alertaId: string;
  cambios: CambiosAlerta;
  nota?: string | null;
}

export function useGestionarAlerta(): UseMutationResult<ResultadoGestion, Error, ArgumentosGestion> {
  const cliente = useCliente();
  const refrescar = useRefrescar();
  return useMutation({
    mutationFn: ({ alertaId, cambios, nota }) => gestionarAlerta(cliente, alertaId, cambios, nota ?? null),
    onSettled: refrescar,
  });
}

export interface ArgumentosLote {
  alertaIds: readonly string[];
  cambios: CambiosAlerta;
  nota?: string | null;
}

export function useGestionarLote(): UseMutationResult<ResultadoGestion, Error, ArgumentosLote> {
  const cliente = useCliente();
  const refrescar = useRefrescar();
  return useMutation({
    mutationFn: ({ alertaIds, cambios, nota }) => gestionarLote(cliente, alertaIds, cambios, nota ?? null),
    onSettled: refrescar,
  });
}

export function useAgregarEntrada(): UseMutationResult<ResultadoGestion, Error, NuevaEntrada> {
  const cliente = useCliente();
  const refrescar = useRefrescar();
  return useMutation({
    mutationFn: (entrada) => agregarEntrada(cliente, entrada),
    onSettled: refrescar,
  });
}
