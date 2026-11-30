import { QueryErrorResetBoundary } from '@tanstack/react-query';
import { Component } from 'react';
import type { ReactNode } from 'react';

import { EstadoError } from './Estados';

interface PropsLimite {
  children: ReactNode;
  alReintentar: () => void;
  titulo?: string | undefined;
}

interface EstadoLimite {
  fallo: boolean;
}

/**
 * Límite de errores de render: aísla el panel, muestra un mensaje genérico y NO registra el error ni su
 * pila (podrían contener datos de alumnos): no define `componentDidCatch` ni escribe en consola.
 */
class LimiteInterno extends Component<PropsLimite, EstadoLimite> {
  override state: EstadoLimite = { fallo: false };

  static getDerivedStateFromError(): EstadoLimite {
    return { fallo: true };
  }

  override render(): ReactNode {
    if (this.state.fallo) {
      return (
        <EstadoError
          error={new Error(this.props.titulo === undefined ? 'Este panel tuvo un problema.' : `El panel «${this.props.titulo}» tuvo un problema.`)}
          alReintentar={() => {
            this.props.alReintentar();
            this.setState({ fallo: false });
          }}
        />
      );
    }
    return this.props.children;
  }
}

/**
 * Panel aislado: si un componente lanza (o una consulta con `throwOnError` falla) se muestra el error
 * en ese panel con «Reintentar» y el resto de la vista sigue funcionando.
 */
export function PanelSeguro({ children, titulo }: { children: ReactNode; titulo?: string }) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <LimiteInterno alReintentar={reset} titulo={titulo}>
          {children}
        </LimiteInterno>
      )}
    </QueryErrorResetBoundary>
  );
}
