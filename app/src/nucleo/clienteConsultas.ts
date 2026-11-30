import { QueryClient } from '@tanstack/react-query';

import { ErrorConsulta } from '../datos/cliente';

/** Un error de permiso (RLS) o de la base no se arregla reintentando; la red caída sí, una vez. */
function reintentarConsulta(cantidad: number, error: unknown): boolean {
  if (error instanceof ErrorConsulta && !error.detalle.esRed) return false;
  return cantidad < 1;
}

export function crearClienteDeConsultas(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        retry: reintentarConsulta,
      },
    },
  });
}
