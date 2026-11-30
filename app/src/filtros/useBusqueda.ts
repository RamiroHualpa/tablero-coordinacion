import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { escribirParametros, leerParametros } from './serializar';
import type { ParametrosCrudos } from './serializar';

/**
 * Búsqueda escrita y todavía no reflejada en `useLocation`. Es compartida por todas las instancias del
 * hook: así `useFiltros` y `useSeleccionCruzada` pueden modificar la URL en el mismo clic sin pisarse.
 * Se descarta en cuanto el router informa una ubicación nueva.
 */
let pendiente: { pathname: string; search: string } | null = null;

/**
 * Lectura y modificación de los parámetros de la URL actual. `modificar` parte de la última búsqueda
 * conocida (incluso la que se acaba de escribir en este mismo ciclo, desde este hook o desde otro), así
 * que dos cambios seguidos se acumulan en lugar de pisarse.
 */
export function useBusqueda() {
  const { search, pathname } = useLocation();
  const navegar = useNavigate();
  const ultima = useRef(search);
  useEffect(() => {
    ultima.current = search;
    pendiente = null;
  }, [search, pathname]);

  const modificar = useCallback(
    (transformar: (actuales: ParametrosCrudos) => ParametrosCrudos) => {
      const base = pendiente !== null && pendiente.pathname === pathname ? pendiente.search : ultima.current;
      const nueva = escribirParametros(transformar(leerParametros(base)));
      ultima.current = nueva;
      pendiente = { pathname, search: nueva };
      void navegar({ pathname, search: nueva });
    },
    [navegar, pathname],
  );

  return { search, pathname, modificar };
}
