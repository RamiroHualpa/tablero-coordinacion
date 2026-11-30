import { useCallback } from 'react';

import { codificarLista, escribirParametros, leerParametros } from './serializar';
import { useBusqueda } from './useBusqueda';

/**
 * Arma enlaces internos que conservan los filtros globales de la URL actual y descartan las
 * selecciones cruzadas `x.*`. `extra` agrega o pisa parámetros (por ejemplo una selección que la vista
 * de destino debe aplicar al cargar: `{ 'x.comision': [id] }`).
 *
 * `const enlace = useEnlaceConFiltros(); <Link to={enlace('/materia/' + id)}>`
 */
export function useEnlaceConFiltros(): (ruta: string, extra?: Record<string, string | readonly string[]>) => string {
  const { search } = useBusqueda();
  return useCallback(
    (ruta, extra = {}) => {
      const parametros = leerParametros(search);
      for (const clave of [...parametros.keys()]) if (clave.startsWith('x.')) parametros.delete(clave);
      for (const [clave, valor] of Object.entries(extra)) {
        parametros.set(clave, typeof valor === 'string' ? codificarLista([valor]) : codificarLista(valor));
      }
      return `${ruta}${escribirParametros(parametros)}`;
    },
    [search],
  );
}
