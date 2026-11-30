import { Alert } from '@mantine/core';
import type { ReactNode } from 'react';

export interface MensajeDeAviso {
  tipo: 'ok' | 'error' | 'info' | 'aviso';
  texto: ReactNode;
}

const COLORES = { ok: 'green', error: 'red', info: 'blue', aviso: 'yellow' } as const;

/** Resultado de una operación: los errores se anuncian como alerta y el resto como estado. */
export function Aviso({ mensaje, alCerrar }: { mensaje: MensajeDeAviso | null; alCerrar?: () => void }) {
  if (mensaje === null) return null;
  return (
    <Alert
      color={COLORES[mensaje.tipo]}
      role={mensaje.tipo === 'error' ? 'alert' : 'status'}
      {...(alCerrar === undefined ? {} : { withCloseButton: true, closeButtonLabel: 'Cerrar aviso', onClose: alCerrar })}
    >
      {mensaje.texto}
    </Alert>
  );
}
