/**
 * Fábrica de claves de TanStack Query. Las vistas que escriben invalidan lo que modifican con
 * `queryClient.invalidateQueries({ queryKey: clavesConsulta.alertas() })`.
 */

export interface ParametrosSnapshots {
  pagina: number;
  porPagina: number;
  estado: string | null;
  comisionIds: readonly string[] | null;
  desde: string | null;
  hasta: string | null;
}

export const clavesConsulta = {
  /** Raíz: invalidar todo lo del tablero. */
  todo: () => ['tablero'] as const,
  catalogo: () => ['tablero', 'catalogo'] as const,
  indicadores: () => ['tablero', 'indicadores'] as const,
  alertas: () => ['tablero', 'alertas'] as const,
  snapshots: (parametros?: ParametrosSnapshots) =>
    parametros === undefined ? (['tablero', 'snapshots'] as const) : (['tablero', 'snapshots', parametros] as const),
  cortes: () => ['tablero', 'cortes'] as const,
  /** Detalle de un dictado: lo gestiona `useDetalleDictado`; invalidarlo se hace con `invalidarDetalle`. */
  detalle: (dictadoId: string) => ['tablero', 'detalle', dictadoId] as const,
  alumnos: (texto?: string) =>
    texto === undefined ? (['tablero', 'alumnos'] as const) : (['tablero', 'alumnos', texto] as const),
  perfiles: () => ['tablero', 'perfiles'] as const,
};
