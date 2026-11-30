/**
 * Enlace «Ver en contexto»: a qué vista llevar y con qué filtros y selección ya aplicados en la URL, según el
 * tipo de alerta. Función pura (se prueba con una tabla de casos); la vista de destino se enlaza por URL.
 */

import type { Catalogo } from '../../../datos/consultas/catalogo';
import { codificarLista, PREFIJO_SELECCION } from '../../../filtros';
import type { AlertaGestion } from '../datos/tipos';

/** Estados que explican una deserción: los alumnos inactivos y en riesgo. */
export const ESTADOS_DE_DESERCION = ['inactivo', 'en_riesgo'] as const;

/** Actividad que identifica la `clave` (`entrega_baja:comision:<id>:<actividad>`), si la trae. */
export function actividadDeClave(clave: string): string | null {
  const partes = clave.split(':');
  if (partes[0] !== 'entrega_baja') return null;
  const actividad = partes[3];
  return actividad !== undefined && actividad !== '' ? actividad : null;
}

function conParametros(ruta: string, parametros: Record<string, readonly string[]>): string {
  const partes = Object.entries(parametros).map(([clave, valores]) => `${clave}=${codificarLista(valores)}`);
  return partes.length === 0 ? ruta : `${ruta}?${partes.join('&')}`;
}

/** Vista del propio ámbito de la alerta, sin selección. */
export function enlaceDeAmbito(alerta: Pick<AlertaGestion, 'ambito' | 'ambito_id'>, catalogo: Catalogo): string {
  if (alerta.ambito === 'comision') return `/comision/${alerta.ambito_id}`;
  if (alerta.ambito === 'dictado') return `/materia/${alerta.ambito_id}`;
  const carrera = catalogo.carreraPorId.get(alerta.ambito_id);
  return carrera === undefined ? '/' : conParametros('/', { carrera: [carrera.codigo] });
}

/**
 * Destino de «Ver en contexto»:
 * - deserción de una comisión → Comisión con `x.estado=inactivo,en_riesgo`;
 * - sin datos frescos → Cargas filtrada por la comisión;
 * - corrección demorada → Materia con la comisión seleccionada;
 * - entrega baja y saturación → Comisión, con la actividad seleccionada si la clave la identifica;
 * - cualquier otro caso (tipo desconocido, dictado o carrera) → la vista del ámbito sin selección.
 */
export function enlaceContexto(alerta: AlertaGestion, catalogo: Catalogo): string {
  if (alerta.ambito !== 'comision') return enlaceDeAmbito(alerta, catalogo);
  const id = alerta.ambito_id;
  const x = PREFIJO_SELECCION;
  switch (alerta.tipo) {
    case 'desercion':
      return conParametros(`/comision/${id}`, { [`${x}estado`]: ESTADOS_DE_DESERCION });
    case 'sin_datos_frescos':
      return conParametros('/cargas', { comision: [id] });
    case 'correccion_demorada': {
      const comision = catalogo.comisionPorId.get(id);
      return comision === undefined
        ? enlaceDeAmbito(alerta, catalogo)
        : conParametros(`/materia/${comision.dictado_id}`, { [`${x}comision`]: [id] });
    }
    case 'entrega_baja':
    case 'saturacion': {
      const actividad = alerta.tipo === 'entrega_baja' ? actividadDeClave(alerta.clave) : null;
      return conParametros(`/comision/${id}`, actividad === null ? {} : { [`${x}actividad`]: [actividad] });
    }
    default:
      return enlaceDeAmbito(alerta, catalogo);
  }
}

/** Enlace compartible a una alerta (dentro del hash del enrutador). */
export function rutaDeAlerta(id: string): string {
  return `/alertas/${id}`;
}
