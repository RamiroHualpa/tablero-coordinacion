/**
 * Registro en `bitacora` (de solo agregado). Es la única escritura de Planificación y del Simulador: la
 * persona la pide explícitamente («Registrar decisión», «Proponer el cambio»). Es una decisión humana, así
 * que `automatica = false`. La seguridad la da RLS (capacidad `gestion_escribir` y alcance sobre el ámbito).
 */

import type { QueryClient } from '@tanstack/react-query';

import type { ClienteDatos } from '../../../datos/cliente';
import { clavesConsulta } from '../../../datos/consultas';
import type { AmbitoAlerta } from '../../../datos/tipos';
import { diaLocal } from '../../_lectura/fechas';

export interface EntradaBitacora {
  ambito: Extract<AmbitoAlerta, 'dictado' | 'carrera'>;
  ambitoId: string;
  texto: string;
  autorId: string;
  /** «Hoy» de la aplicación. */
  ahora: Date;
}

/** Inserta la entrada. Devuelve `null` si salió bien o el mensaje de error de la base. */
export async function registrarEnBitacora(
  cliente: ClienteDatos,
  consultas: QueryClient,
  entrada: EntradaBitacora,
): Promise<string | null> {
  const respuesta = await cliente.from('bitacora').insert({
    ambito: entrada.ambito,
    ambito_id: entrada.ambitoId,
    fecha: diaLocal(entrada.ahora.toISOString()),
    texto: entrada.texto,
    autor_id: entrada.autorId,
    alerta_id: null,
    automatica: false,
  });
  if (respuesta.error !== null) {
    return respuesta.error.code === '42501'
      ? 'No tenés permiso para registrar en la bitácora de este ámbito.'
      : respuesta.error.message;
  }
  await consultas.invalidateQueries({ queryKey: clavesConsulta.alertas() });
  return null;
}

/** Enlace a la bitácora (la ofrece el change 10; se comunica por URL). */
export const RUTA_BITACORA = '/alertas/bitacora';
/** Enlace a la edición de reglas de Administración (change 9). */
export const RUTA_REGLAS = '/administracion/reglas';
export const RUTA_ACTIVIDADES = '/administracion/actividades';
