import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { escribirParametros, leerParametros } from './serializar';
import type { ParametrosCrudos } from './serializar';

/**
 * Lectura y modificación de los parámetros de la URL actual. `modificar` parte de la última búsqueda
 * conocida (incluso la que se acaba de escribir en este mismo ciclo), así que dos cambios seguidos se
 * acumulan en lugar de pisarse.
 */
export function useBusqueda() {
  const { search, pathname } = useLocation();
  const navegar = useNavigate();
  const ultima = useRef(search);
  useEffect(() => {
    ultima.current = search;
  }, [search]);

  const modificar = useCallback(
    (transformar: (actuales: ParametrosCrudos) => ParametrosCrudos) => {
      const nueva = escribirParametros(transformar(leerParametros(ultima.current)));
      ultima.current = nueva;
      void navegar({ pathname, search: nueva });
    },
    [navegar, pathname],
  );

  return { search, pathname, modificar };
}
