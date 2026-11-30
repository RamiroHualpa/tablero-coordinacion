/** Lógica pura de usuarios y alcances: resumen del alcance efectivo, avisos y guardas de seguridad. */

import type { Catalogo } from '../../../datos/consultas';
import type { Alcance, Perfil, Rol } from '../../../datos/tipos';

export const ROLES: readonly { valor: Rol; etiqueta: string }[] = [
  { valor: 'admin', etiqueta: 'Administración' },
  { valor: 'coordinacion_carrera', etiqueta: 'Coordinación de carrera' },
  { valor: 'coordinacion_materia', etiqueta: 'Coordinación de materia' },
  { valor: 'tutor', etiqueta: 'Tutor' },
  { valor: 'lectura', etiqueta: 'Solo lectura' },
];

export function etiquetaDeRol(rol: Rol): string {
  return ROLES.find((r) => r.valor === rol)?.etiqueta ?? rol;
}

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esUuid(texto: string): boolean {
  return PATRON_UUID.test(texto.trim());
}

export interface ResumenDeAlcance {
  dictados: number;
  comisiones: number;
}

/** Dictados y comisiones que cubren los alcances (carrera ⊃ dictado ⊃ comisión). */
export function resumirAlcance(alcances: readonly Pick<Alcance, 'tipo' | 'ref_id'>[], catalogo: Catalogo): ResumenDeAlcance {
  // Dictados que el alcance cubre completos (por carrera o por dictado) y dictados que solo toca una comisión.
  const completos = new Set<string>();
  const dictados = new Set<string>();
  const comisiones = new Set<string>();
  for (const a of alcances) {
    if (a.tipo === 'carrera') {
      for (const d of catalogo.dictados) {
        if (catalogo.materiaPorId.get(d.materia_id)?.carrera_id === a.ref_id) completos.add(d.id);
      }
    } else if (a.tipo === 'dictado') {
      if (catalogo.dictadoPorId.has(a.ref_id)) completos.add(a.ref_id);
    } else {
      const comision = catalogo.comisionPorId.get(a.ref_id);
      if (comision !== undefined) {
        dictados.add(comision.dictado_id);
        comisiones.add(comision.id);
      }
    }
  }
  for (const id of completos) {
    dictados.add(id);
    for (const c of catalogo.comisionesDeDictado.get(id) ?? []) comisiones.add(c.id);
  }
  return { dictados: dictados.size, comisiones: comisiones.size };
}

export function textoDeResumen(resumen: ResumenDeAlcance): string {
  const comisiones = `${String(resumen.comisiones)} ${resumen.comisiones === 1 ? 'comisión' : 'comisiones'}`;
  const dictados = `${String(resumen.dictados)} ${resumen.dictados === 1 ? 'dictado' : 'dictados'}`;
  return `${comisiones} de ${dictados}`;
}

export interface NuevoAlcance {
  tipo: Alcance['tipo'];
  ref_id: string;
}

/** Carrera y dictado de un nodo del catálogo. */
function ubicar(catalogo: Catalogo, tipo: Alcance['tipo'], id: string): { carreraId: string | null; dictadoId: string | null } {
  if (tipo === 'carrera') return { carreraId: id, dictadoId: null };
  const dictadoId = tipo === 'dictado' ? id : (catalogo.comisionPorId.get(id)?.dictado_id ?? null);
  const dictado = dictadoId === null ? undefined : catalogo.dictadoPorId.get(dictadoId);
  const carreraId = dictado === undefined ? null : (catalogo.materiaPorId.get(dictado.materia_id)?.carrera_id ?? null);
  return { carreraId, dictadoId };
}

export type AvisoDeAlcance =
  | { tipo: 'repetido' }
  | { tipo: 'redundante'; cubiertoPor: 'carrera' | 'dictado' }
  | { tipo: 'amplio'; texto: string }
  | { tipo: 'admin' };

/**
 * Avisos al agregar un alcance: repetido (la base lo rechaza), redundante (ya lo cubre otro del mismo
 * usuario) o más amplio de lo que corresponde al rol.
 */
export function avisosDeAlcance(
  rol: Rol,
  existentes: readonly Pick<Alcance, 'tipo' | 'ref_id'>[],
  nuevo: NuevoAlcance,
  catalogo: Catalogo,
): AvisoDeAlcance[] {
  const avisos: AvisoDeAlcance[] = [];
  if (existentes.some((a) => a.tipo === nuevo.tipo && a.ref_id === nuevo.ref_id)) return [{ tipo: 'repetido' }];
  const { carreraId, dictadoId } = ubicar(catalogo, nuevo.tipo, nuevo.ref_id);
  if (nuevo.tipo !== 'carrera') {
    if (carreraId !== null && existentes.some((a) => a.tipo === 'carrera' && a.ref_id === carreraId)) {
      avisos.push({ tipo: 'redundante', cubiertoPor: 'carrera' });
    } else if (nuevo.tipo === 'comision' && dictadoId !== null && existentes.some((a) => a.tipo === 'dictado' && a.ref_id === dictadoId)) {
      avisos.push({ tipo: 'redundante', cubiertoPor: 'dictado' });
    }
  }
  if (rol === 'admin') avisos.push({ tipo: 'admin' });
  else if (rol === 'tutor' && nuevo.tipo === 'carrera') {
    avisos.push({ tipo: 'amplio', texto: 'Un tutor con alcance de carrera verá todos los datos de la carrera, no solo los de su comisión.' });
  } else if (rol === 'tutor' && nuevo.tipo === 'dictado') {
    avisos.push({ tipo: 'amplio', texto: 'Un tutor con alcance de dictado verá todas las comisiones del dictado, no solo la suya.' });
  } else if (rol === 'coordinacion_materia' && nuevo.tipo === 'carrera') {
    avisos.push({ tipo: 'amplio', texto: 'Coordinación de materia con alcance de carrera verá todos los datos de la carrera.' });
  }
  return avisos;
}

export interface CambioDePerfil {
  rol: Rol;
  activo: boolean;
}

export type BloqueoDePerfil = 'propio' | 'ultimo_admin' | null;

/**
 * Guardas del cambio de un perfil: nadie puede degradarse ni desactivarse a sí mismo y no puede quedar
 * el sistema sin un administrador activo (la base lo refuerza con un disparador).
 */
export function bloqueoDeCambioDePerfil(actorId: string, destino: Perfil, cambio: CambioDePerfil, perfiles: readonly Perfil[]): BloqueoDePerfil {
  const pierdeAdmin = destino.rol === 'admin' && destino.activo && (cambio.rol !== 'admin' || !cambio.activo);
  if (destino.user_id === actorId && (cambio.rol !== destino.rol || cambio.activo !== destino.activo)) return 'propio';
  if (pierdeAdmin) {
    const otros = perfiles.filter((p) => p.user_id !== destino.user_id && p.rol === 'admin' && p.activo);
    if (otros.length === 0) return 'ultimo_admin';
  }
  return null;
}

export const MENSAJES_DE_BLOQUEO: Record<Exclude<BloqueoDePerfil, null>, string> = {
  propio: 'No podés cambiar tu propio rol ni desactivarte: otro administrador debe hacerlo.',
  ultimo_admin: 'El sistema debe conservar al menos un administrador activo.',
};
