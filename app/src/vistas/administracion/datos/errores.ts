/**
 * Traducción de los errores de la base a mensajes para el usuario. La interfaz oculta lo que el rol no
 * puede hacer, pero toda operación se envía igual: si RLS la rechaza se muestra un mensaje claro y no
 * queda ningún cambio local (la consulta que falla no modifica la caché).
 */

import type { ErrorDatos } from '../../../datos/cliente';

export const MENSAJE_SIN_PERMISO = 'Tu usuario no tiene permiso para esta operación';
export const MENSAJE_UUID_INEXISTENTE =
  'Ese identificador no existe en Authentication; revisá que la persona haya sido invitada';
export const MENSAJE_ULTIMO_ADMIN = 'El sistema debe conservar al menos un administrador activo';
export const MENSAJE_SIN_RED = 'No hay conexión con el servidor. Revisá tu red y reintentá.';

export type ResultadoEscritura<T = undefined> =
  | { ok: true; datos: T }
  | { ok: false; mensaje: string; permiso: boolean; codigo: string | null };

/** Qué se estaba escribiendo, para elegir el mensaje más claro. */
export type ContextoDeError = 'perfil' | 'alcance' | 'catalogo' | 'clasificacion' | 'dictado' | 'bitacora';

export function mensajeDeError(error: ErrorDatos, contexto?: ContextoDeError): string {
  if (error.esRed) return MENSAJE_SIN_RED;
  const texto = error.message;
  switch (error.code) {
    case '42501':
      return MENSAJE_SIN_PERMISO;
    case '23503':
      if (contexto === 'perfil' || texto.includes('perfil_user_id_fkey')) return MENSAJE_UUID_INEXISTENTE;
      if (contexto === 'alcance') return 'El nodo elegido ya no existe en el catálogo.';
      return 'La operación referencia algo que no existe.';
    case '23505':
      if (texto.includes('actividad_dictado_clave_uk')) return 'Esa clave ya la usa otra actividad del dictado.';
      if (texto.includes('alcance_usuario_tipo_ref_uk')) return 'Esa persona ya tiene ese alcance.';
      if (texto.includes('perfil_pkey')) return 'Esa persona ya tiene un perfil.';
      if (texto.includes('dictado_campus_curso_uk')) return 'Ese curso de Moodle ya está cargado en otro dictado del campus.';
      if (texto.includes('comision_dictado_grupo_uk')) return 'Ese grupo de Moodle ya está cargado en otra comisión del dictado.';
      if (texto.includes('materia_carrera_codigo_uk')) return 'Ya existe una materia con ese código en la carrera.';
      return 'Ya existe un registro con esos datos.';
    case '23514':
      return `El valor no cumple una restricción de la base: ${texto}`;
    case 'P0001':
      return /administrador activo/i.test(texto) ? MENSAJE_ULTIMO_ADMIN : texto;
    default:
      return texto === '' ? 'No se pudo completar la operación.' : texto;
  }
}

export function fallo(error: ErrorDatos, contexto?: ContextoDeError): ResultadoEscritura<never> {
  return { ok: false, mensaje: mensajeDeError(error, contexto), permiso: error.code === '42501', codigo: error.code };
}

/** Rechazo silencioso de RLS: un UPDATE que no encuentra filas visibles/escribibles afecta cero filas. */
export function sinPermiso(): ResultadoEscritura<never> {
  return { ok: false, mensaje: MENSAJE_SIN_PERMISO, permiso: true, codigo: '42501' };
}
