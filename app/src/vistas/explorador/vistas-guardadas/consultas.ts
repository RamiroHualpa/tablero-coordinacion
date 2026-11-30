/**
 * Consultas y mutaciones de `vista_guardada`. La seguridad la da RLS: cada persona lee las suyas y las
 * compartidas, y solo la propietaria escribe (ni siquiera `admin`). Acá solo se evita ofrecer lo que la base
 * va a rechazar y se valida que el nombre no se repita entre las vistas propias.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { ErrorConsulta, useCliente } from '../../../datos/cliente';
import type { ClienteDatos } from '../../../datos/cliente';
import { clavesConsulta } from '../../../datos/consultas';
import { leerTodo } from '../../../datos/paginar';
import type { VistaGuardada } from '../../../datos/tipos';
import { useSesion } from '../../../nucleo/sesion/contexto';
import type { ConfigPivot } from '../pivot/config';

export const clavesVistas = {
  todas: () => [...clavesConsulta.todo(), 'explorador', 'vistas'] as const,
  lista: () => [...clavesConsulta.todo(), 'explorador', 'vistas', 'lista'] as const,
  una: (id: string) => [...clavesConsulta.todo(), 'explorador', 'vistas', 'una', id] as const,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const porNombre = (a: VistaGuardada, b: VistaGuardada): number => a.nombre.localeCompare(b.nombre, 'es', { numeric: true });

/** Vistas propias y compartidas conmigo, por separado y ordenadas por nombre. */
export function separarVistas(vistas: readonly VistaGuardada[], usuarioId: string): { propias: VistaGuardada[]; compartidas: VistaGuardada[] } {
  return {
    propias: vistas.filter((v) => v.usuario_id === usuarioId).sort(porNombre),
    compartidas: vistas.filter((v) => v.usuario_id !== usuarioId && v.compartida).sort(porNombre),
  };
}

/** ¿Ya hay una vista propia con ese nombre (sin distinguir mayúsculas)? Devuelve la existente. */
export function vistaConNombre(vistas: readonly VistaGuardada[], usuarioId: string, nombre: string, exceptoId?: string): VistaGuardada | undefined {
  const buscado = nombre.trim().toLocaleLowerCase('es');
  return vistas.find((v) => v.usuario_id === usuarioId && v.id !== exceptoId && v.nombre.trim().toLocaleLowerCase('es') === buscado);
}

/** Nombre libre para una copia: «X (copia)», «X (copia 2)»… */
export function nombreDeCopia(vistas: readonly VistaGuardada[], usuarioId: string, nombre: string): string {
  let candidato = `${nombre} (copia)`;
  for (let n = 2; vistaConNombre(vistas, usuarioId, candidato) !== undefined; n++) candidato = `${nombre} (copia ${String(n)})`;
  return candidato;
}

/** Todas las vistas que la persona puede leer (propias y compartidas). */
export function leerVistas(cliente: ClienteDatos): Promise<VistaGuardada[]> {
  return leerTodo(() => cliente.from('vista_guardada').select('*'));
}

/** Una vista por identificador; `null` si no existe o no está dentro del alcance (no se distingue). */
export async function leerVistaPorId(cliente: ClienteDatos, id: string): Promise<VistaGuardada | null> {
  if (!UUID.test(id)) return null;
  const r = await cliente.from('vista_guardada').select('*').eq('id', id).maybeSingle();
  if (r.error !== null) throw new ErrorConsulta(r.error);
  return r.data;
}

/** Vistas visibles para la persona (propias y compartidas), refrescadas siempre que se piden. */
export function useVistasGuardadas(): UseQueryResult<VistaGuardada[]> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesVistas.lista(),
    staleTime: 0,
    queryFn: () => leerVistas(cliente),
  });
}

/**
 * Una vista por identificador. Devuelve `null` si no existe o no está dentro del alcance de la persona (sin
 * distinguir las dos cosas: el mensaje no revela si existe).
 */
export function useVistaGuardada(id: string | null): UseQueryResult<VistaGuardada | null> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesVistas.una(id ?? ''),
    enabled: id !== null,
    staleTime: 0,
    queryFn: () => (id === null ? Promise.resolve(null) : leerVistaPorId(cliente, id)),
  });
}

export interface DatosDeVista {
  nombre: string;
  definicion: ConfigPivot;
  compartida: boolean;
}

export interface AdministrarVistas {
  crear: (datos: DatosDeVista) => Promise<VistaGuardada>;
  /** Guarda de una vez el nombre, la definición y si se comparte (lo que cambió). */
  guardar: (id: string, cambios: Partial<DatosDeVista>) => Promise<VistaGuardada>;
  reemplazar: (id: string, definicion: ConfigPivot) => Promise<VistaGuardada>;
  renombrar: (id: string, nombre: string) => Promise<VistaGuardada>;
  compartir: (id: string, compartida: boolean) => Promise<VistaGuardada>;
  duplicar: (origen: VistaGuardada, nombre: string) => Promise<VistaGuardada>;
  borrar: (id: string) => Promise<void>;
}

function unica(filas: VistaGuardada[] | null, mensaje: string): VistaGuardada {
  const fila = filas?.[0];
  if (fila === undefined) throw new ErrorConsulta({ message: mensaje, code: null, esRed: false });
  return fila;
}

/** Operaciones sobre las vistas de la persona. Cada una lanza `ErrorConsulta` si la base las rechaza. */
export function crearAdministracion(cliente: ClienteDatos, usuarioId: string, alCambiar: () => void): AdministrarVistas {
  const tabla = () => cliente.from('vista_guardada');
  const NO_ES_TUYA = 'No se pudo guardar: la vista ya no existe o no es tuya.';

  async function insertar(datos: DatosDeVista): Promise<VistaGuardada> {
    const nueva: Partial<VistaGuardada> = {
      usuario_id: usuarioId,
      nombre: datos.nombre.trim(),
      definicion: datos.definicion,
      compartida: datos.compartida,
      // Sin `id`: lo genera la base (y el cliente demo), y la columna no se puede insertar.
    };
    const r = await tabla().insert(nueva).select('*');
    if (r.error !== null) throw new ErrorConsulta(r.error);
    alCambiar();
    return unica(r.data, 'No se pudo guardar la vista.');
  }

  async function actualizar(id: string, cambios: Partial<VistaGuardada>): Promise<VistaGuardada> {
    // Primero la operación y después los filtros: así lo exige el constructor de consultas real.
    const r = await tabla().update(cambios).eq('id', id).eq('usuario_id', usuarioId).select('*');
    if (r.error !== null) throw new ErrorConsulta(r.error);
    alCambiar();
    return unica(r.data, NO_ES_TUYA);
  }

  return {
    crear: insertar,
    guardar: (id, cambios) =>
      actualizar(id, {
        ...(cambios.nombre === undefined ? {} : { nombre: cambios.nombre.trim() }),
        ...(cambios.definicion === undefined ? {} : { definicion: cambios.definicion }),
        ...(cambios.compartida === undefined ? {} : { compartida: cambios.compartida }),
      }),
    reemplazar: (id, definicion) => actualizar(id, { definicion }),
    renombrar: (id, nombre) => actualizar(id, { nombre: nombre.trim() }),
    compartir: (id, compartida) => actualizar(id, { compartida }),
    duplicar: (origen, nombre) => insertar({ nombre, definicion: origen.definicion as ConfigPivot, compartida: false }),
    borrar: async (id) => {
      const r = await tabla().delete().eq('id', id).eq('usuario_id', usuarioId).select('id');
      if (r.error !== null) throw new ErrorConsulta(r.error);
      if ((r.data?.length ?? 0) === 0) throw new ErrorConsulta({ message: 'No se pudo borrar: la vista ya no existe o no es tuya.', code: null, esRed: false });
      alCambiar();
    },
  };
}

export function useAdministrarVistas(): AdministrarVistas {
  const cliente = useCliente();
  const { usuario } = useSesion();
  const queryClient = useQueryClient();
  const alCambiar = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: clavesVistas.todas() });
  }, [queryClient]);
  return useMemo(() => crearAdministracion(cliente, usuario.id, alCambiar), [cliente, usuario.id, alCambiar]);
}
