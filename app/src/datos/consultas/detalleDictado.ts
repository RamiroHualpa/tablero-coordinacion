import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import { useDatos, useUsuarioId } from '../contexto';
import { DETALLE_INACTIVO } from '../detalle';
import type { InstantaneaDetalle, OpcionesCarga } from '../detalle';

export interface DetalleDictado extends InstantaneaDetalle {
  /** Continúa desde el último cursor: solo pide lo que falta. */
  reintentar: () => void;
}

const SIN_SUSCRIPCION = (): (() => void) => () => undefined;
const INACTIVO = (): InstantaneaDetalle => DETALLE_INACTIVO;

/**
 * Detalle de un dictado bajo demanda: `{ estado, progreso, filas: { alumnos, inscripciones, actividades,
 * resultados, estados }, error, desdeCache, ultimoCorte, reintentar }`.
 *
 * - Pasar `dictadoId = null` deja el hook inactivo (no se pide nada).
 * - `estado`: `cargando` (las filas ya recibidas se pueden dibujar), `completo`, `incompleto` (falló una
 *   página: lo recibido se conserva, `reintentar()` pide solo lo que falta) o `error`.
 * - `opciones.comisiones` carga solo esas comisiones (cuando el filtro ya fija una).
 * - Con el detalle en caché (IndexedDB, mismo `ultimo_corte`) no se consulta `resultado` en la red.
 */
export function useDetalleDictado(
  dictadoId: string | null | undefined,
  opciones: Pick<OpcionesCarga, 'comisiones'> = {},
): DetalleDictado {
  const datos = useDatos();
  const usuarioId = useUsuarioId();
  const comisiones = opciones.comisiones;
  const clave = comisiones === undefined ? 'todas' : [...comisiones].sort().join(',');
  const carga = useMemo(
    () =>
      dictadoId === null || dictadoId === undefined || usuarioId === null
        ? null
        : datos.obtenerCarga(usuarioId, dictadoId, comisiones === undefined ? {} : { comisiones }),
    // `clave` representa a `comisiones` por valor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [datos, usuarioId, dictadoId, clave],
  );
  const instantanea = useSyncExternalStore(
    carga === null ? SIN_SUSCRIPCION : carga.suscribir,
    carga === null ? INACTIVO : carga.obtener,
  );
  useEffect(() => {
    carga?.iniciar();
  }, [carga]);
  const reintentar = useCallback(() => {
    carga?.reintentar();
  }, [carga]);
  return useMemo(() => ({ ...instantanea, reintentar }), [instantanea, reintentar]);
}
