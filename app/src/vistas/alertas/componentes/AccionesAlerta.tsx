import { Alert, Button, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import { useState } from 'react';

import { etiquetaAccion, TRANSICIONES } from '../datos/estados';
import { useGestionarAlerta, validarTexto } from '../datos/mutaciones';
import { LIMITE_TEXTO } from '../datos/tipos';
import type { AlertaGestion, CambiosAlerta, EstadoAlerta } from '../datos/tipos';
import { SelectorResponsable } from './SelectorResponsable';

/**
 * Controles de gestión de una alerta (solo para roles con `gestion_escribir`): transiciones de estado, motivo
 * obligatorio al descartar y asignación de responsable. Todo pasa por `gestionar_alerta`.
 */
export function AccionesAlerta({ alerta, usuarioId }: { alerta: AlertaGestion; usuarioId: string }) {
  const gestionar = useGestionarAlerta();
  const [error, setError] = useState<string | null>(null);
  const [descartando, setDescartando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const destinos = TRANSICIONES[alerta.estado];
  const problemaMotivo = validarTexto(motivo);

  function aplicar(cambios: CambiosAlerta, nota: string | null = null, alTerminar?: () => void) {
    setError(null);
    gestionar.mutate(
      { alertaId: alerta.id, cambios, nota },
      {
        onSuccess: (resultado) => {
          if (resultado.ok) alTerminar?.();
          else setError(resultado.mensaje);
        },
      },
    );
  }

  function irA(destino: EstadoAlerta) {
    if (destino === 'descartada') {
      setMotivo('');
      setDescartando(true);
      return;
    }
    // Al tomarla, queda asignada a quien la toma si no tenía responsable.
    const asigna = destino === 'en_revision' && alerta.responsable_id === null;
    aplicar(asigna ? { estado: destino, responsable_id: usuarioId } : { estado: destino });
  }

  return (
    <Stack gap="sm">
      {destinos.length > 0 ? (
        <Group gap="xs" role="group" aria-label="Cambiar estado">
          {destinos.map((destino) => (
            <Button
              key={destino}
              size="xs"
              variant={destino === 'descartada' ? 'default' : 'light'}
              disabled={gestionar.isPending}
              onClick={() => {
                irA(destino);
              }}
            >
              {etiquetaAccion(alerta.estado, destino)}
            </Button>
          ))}
        </Group>
      ) : (
        <Text size="sm" c="dimmed">
          Una alerta resuelta no cambia de estado; si la condición vuelve, el sistema abre una nueva.
        </Text>
      )}
      <Group align="flex-end" gap="xs" wrap="wrap">
        <div style={{ flex: '1 1 14rem' }}>
          <SelectorResponsable
            valor={alerta.responsable_id}
            alCambiar={(id) => {
              aplicar({ responsable_id: id });
            }}
            deshabilitado={gestionar.isPending}
          />
        </div>
        {alerta.responsable_id !== usuarioId && (
          <Button
            size="xs"
            variant="default"
            disabled={gestionar.isPending}
            onClick={() => {
              aplicar({ responsable_id: usuarioId });
            }}
          >
            Asignármela
          </Button>
        )}
      </Group>
      {error !== null && (
        <Alert color="red" role="alert">
          {error}
        </Alert>
      )}
      <Modal opened={descartando} onClose={() => { setDescartando(false); }} title="Descartar la alerta" transitionProps={{ duration: 0 }} centered>
        <Stack>
          <Textarea
            label="Motivo del descarte"
            description={`Queda en el historial de la alerta. Hasta ${String(LIMITE_TEXTO)} caracteres.`}
            value={motivo}
            onChange={(e) => { setMotivo(e.currentTarget.value); }}
            rows={3}
            data-autofocus
          />
          {problemaMotivo !== null && (
            <Text size="sm" c="red.8">
              {motivo.trim() === '' ? 'El motivo es obligatorio' : problemaMotivo}
            </Text>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => { setDescartando(false); }}>
              Cancelar
            </Button>
            <Button
              color="red"
              disabled={problemaMotivo !== null || gestionar.isPending}
              onClick={() => {
                aplicar({ estado: 'descartada' }, motivo.trim(), () => { setDescartando(false); });
              }}
            >
              Descartar alerta
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
