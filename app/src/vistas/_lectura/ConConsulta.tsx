import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Cargando, EstadoError } from '../../ui';

/** Estados de carga y error de una consulta; con datos, dibuja el contenido. */
export function ConConsulta<T>({
  consulta,
  etiqueta = 'Cargando…',
  children,
}: {
  consulta: Pick<UseQueryResult<T>, 'isPending' | 'isError' | 'error' | 'data' | 'refetch'>;
  etiqueta?: string;
  children: (datos: T) => ReactNode;
}) {
  if (consulta.isPending) return <Cargando etiqueta={etiqueta} />;
  if (consulta.isError || consulta.data === undefined) {
    return (
      <EstadoError
        error={consulta.error}
        alReintentar={() => {
          void consulta.refetch();
        }}
      />
    );
  }
  return <>{children(consulta.data)}</>;
}
