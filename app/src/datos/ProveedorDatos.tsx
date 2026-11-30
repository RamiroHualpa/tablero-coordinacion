import { useMemo } from 'react';
import type { ReactNode } from 'react';

import type { CacheDetalle } from './cache-idb';
import { ContextoCliente } from './cliente';
import type { ClienteDatos } from './cliente';
import { ContextoDatos, crearValorDatos } from './contexto';
import { ContextoEntorno } from './entorno';
import type { Entorno } from './entorno';

interface Props {
  cliente: ClienteDatos;
  entorno: Entorno;
  /** Para las pruebas: reemplaza la caché de IndexedDB. */
  cache?: CacheDetalle;
  children: ReactNode;
}

export function ProveedorDatos({ cliente, entorno, cache, children }: Props) {
  const valor = useMemo(() => crearValorDatos(cliente, entorno, cache), [cliente, entorno, cache]);
  return (
    <ContextoEntorno.Provider value={entorno}>
      <ContextoCliente.Provider value={cliente}>
        <ContextoDatos.Provider value={valor}>{children}</ContextoDatos.Provider>
      </ContextoCliente.Provider>
    </ContextoEntorno.Provider>
  );
}
