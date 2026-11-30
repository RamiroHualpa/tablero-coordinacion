/**
 * Carga en paralelo del detalle de varios dictados (una materia puede tener dictados en distintos
 * campus). Usa el mismo registro de cargas que `useDetalleDictado` (`useDatos().obtenerCarga`), de modo
 * que comparte caché y reanudación con el resto de las vistas, y publica el progreso de cada dictado.
 */

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';

import { useDatos, useUsuarioId } from '../../../datos/contexto';
import type { InstantaneaDetalle } from '../../../datos/detalle';

export interface DetalleDeDictado extends InstantaneaDetalle {
  dictadoId: string;
  reintentar: () => void;
}

export function useDetallesDictados(ids: readonly string[]): DetalleDeDictado[] {
  const datos = useDatos();
  const usuarioId = useUsuarioId();
  const clave = ids.join(',');
  const cargas = useMemo(
    () => (usuarioId === null ? [] : ids.map((id) => ({ id, carga: datos.obtenerCarga(usuarioId, id) }))),
    // `clave` representa a `ids` por valor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [datos, usuarioId, clave],
  );
  const suscribir = useCallback(
    (alCambiar: () => void) => {
      const bajas = cargas.map(({ carga }) => carga.suscribir(alCambiar));
      return () => {
        bajas.forEach((baja) => {
          baja();
        });
      };
    },
    [cargas],
  );
  const ultima = useRef<readonly InstantaneaDetalle[]>([]);
  const instantaneas = useSyncExternalStore(suscribir, () => {
    const actuales = cargas.map(({ carga }) => carga.obtener());
    const previas = ultima.current;
    if (actuales.length === previas.length && actuales.every((x, i) => x === previas[i])) return previas;
    ultima.current = actuales;
    return actuales;
  });
  useEffect(() => {
    cargas.forEach(({ carga }) => {
      carga.iniciar();
    });
  }, [cargas]);
  return useMemo(
    () =>
      cargas.map(({ id, carga }, i): DetalleDeDictado => {
        const instantanea = instantaneas[i] ?? carga.obtener();
        return { ...instantanea, dictadoId: id, reintentar: () => { carga.reintentar(); } };
      }),
    [cargas, instantaneas],
  );
}
