/**
 * Escrituras genéricas de la vista con el cliente y la sesión del usuario (nunca con una clave de
 * servicio): la autoridad es RLS. Un UPDATE que RLS deja sin filas no da error en la base, así que acá se
 * trata «cero filas afectadas» como rechazo de permiso.
 */

import type { ClienteDatos } from '../../../datos/cliente';
import type { AmbitoAlerta, NombreTabla, TablasDatos } from '../../../datos/tipos';
import { ZONA_HORARIA } from '../../../ui/formato';
import { fallo, sinPermiso } from './errores';
import type { ContextoDeError, ResultadoEscritura } from './errores';

/** Fecha `AAAA-MM-DD` de un instante en la zona del tablero (la columna `bitacora.fecha` es `date`). */
export function fechaLocal(instante: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_HORARIA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instante);
}

/**
 * Inserta una fila. No pide la fila de vuelta (`RETURNING`): las políticas de lectura que usan funciones
 * `STABLE` (por ejemplo `carreras_visibles()`) no ven la fila que se está insertando en la misma
 * sentencia y la base rechazaría el alta de carreras, dictados y comisiones. La vista recarga el
 * catálogo después de escribir.
 */
export async function insertarFila<N extends NombreTabla>(
  cliente: ClienteDatos,
  tabla: N,
  valores: Partial<TablasDatos[N]>,
  contexto?: ContextoDeError,
): Promise<ResultadoEscritura> {
  const respuesta = await cliente.from(tabla).insert(valores);
  if (respuesta.error !== null) return fallo(respuesta.error, contexto);
  return { ok: true, datos: undefined };
}

export async function actualizarFila<N extends NombreTabla>(
  cliente: ClienteDatos,
  tabla: N,
  columnaId: string,
  id: string,
  valores: Partial<TablasDatos[N]>,
  contexto?: ContextoDeError,
): Promise<ResultadoEscritura<TablasDatos[N]>> {
  const respuesta = await cliente.from(tabla).update(valores).eq(columnaId, id).select('*');
  if (respuesta.error !== null) return fallo(respuesta.error, contexto);
  const fila = respuesta.data?.[0];
  if (fila === undefined) return sinPermiso();
  return { ok: true, datos: fila };
}

export async function borrarFila(
  cliente: ClienteDatos,
  tabla: 'alcance',
  id: string,
  contexto?: ContextoDeError,
): Promise<ResultadoEscritura> {
  const respuesta = await cliente.from(tabla).delete().eq('id', id).select('id');
  if (respuesta.error !== null) return fallo(respuesta.error, contexto);
  if ((respuesta.data?.length ?? 0) === 0) return sinPermiso();
  return { ok: true, datos: undefined };
}

export interface EntradaDeBitacora {
  ambito: AmbitoAlerta;
  ambitoId: string;
  texto: string;
  autorId: string;
  ahora: Date;
}

/** Entrada automática de la bitácora (solo se inserta; la lee la vista de alertas y bitácora). */
export async function registrarEnBitacora(cliente: ClienteDatos, entrada: EntradaDeBitacora): Promise<ResultadoEscritura> {
  const respuesta = await cliente.from('bitacora').insert({
    ambito: entrada.ambito,
    ambito_id: entrada.ambitoId,
    fecha: fechaLocal(entrada.ahora),
    texto: entrada.texto.slice(0, 400),
    autor_id: entrada.autorId,
    alerta_id: null,
    automatica: true,
  });
  if (respuesta.error !== null) return fallo(respuesta.error, 'bitacora');
  return { ok: true, datos: undefined };
}
