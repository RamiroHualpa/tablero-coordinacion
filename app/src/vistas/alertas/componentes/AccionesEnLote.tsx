import { Alert, Button, Group, Modal, Paper, Stack, Text, Textarea } from '@mantine/core';
import { useState } from 'react';

import type { Catalogo } from '../../../datos/consultas/catalogo';
import { usePerfilesDelAlcance } from '../../../datos/consultas';
import { nombreDeAmbito } from '../contexto/ambitos';
import { tituloDeTipo } from '../contexto/tipos';
import { planificarLote } from '../datos/bandeja';
import { ETIQUETA_ESTADO, etiquetaAccion, TRANSICIONES } from '../datos/estados';
import { useGestionarLote, validarTexto } from '../datos/mutaciones';
import { LIMITE_LOTE, LIMITE_TEXTO } from '../datos/tipos';
import type { AlertaGestion, CambiosAlerta, EstadoAlerta } from '../datos/tipos';
import { SelectorResponsable } from './SelectorResponsable';

type Accion = { tipo: 'estado'; destino: EstadoAlerta } | { tipo: 'responsable'; id: string };

const DESTINOS: readonly EstadoAlerta[] = ['en_revision', 'resuelta', 'descartada', 'abierta'];

function descripcion(alerta: AlertaGestion, catalogo: Catalogo): string {
  return `${tituloDeTipo(alerta.tipo)} · ${nombreDeAmbito(alerta.ambito, alerta.ambito_id, catalogo)}`;
}

/**
 * Cambio de estado o de responsable sobre varias alertas, con confirmación que muestra la cantidad y una sola
 * llamada a `gestionar_alertas` (todas o ninguna). Las que no admiten el cambio quedan fuera, con aviso.
 */
export function AccionesEnLote({
  seleccionadas,
  catalogo,
  alTerminar,
}: {
  seleccionadas: readonly AlertaGestion[];
  catalogo: Catalogo;
  alTerminar: (mensaje: string) => void;
}) {
  const lote = useGestionarLote();
  const { nombre } = usePerfilesDelAlcance();
  const [accion, setAccion] = useState<Accion | null>(null);
  const [motivo, setMotivo] = useState('');
  const [responsable, setResponsable] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cambios: CambiosAlerta | null =
    accion === null ? null : accion.tipo === 'estado' ? { estado: accion.destino } : { responsable_id: accion.id };
  const plan = cambios === null ? null : planificarLote(seleccionadas, cambios);
  const pideMotivo = accion?.tipo === 'estado' && accion.destino === 'descartada';
  const problemaMotivo = pideMotivo ? validarTexto(motivo) : null;
  const excedido = (plan?.aplicables.length ?? 0) > LIMITE_LOTE;
  const puedeConfirmar = plan !== null && plan.aplicables.length > 0 && problemaMotivo === null && !excedido && !lote.isPending;

  function abrir(nueva: Accion) {
    setError(null);
    setMotivo('');
    setAccion(nueva);
  }

  function confirmar() {
    if (plan === null || cambios === null) return;
    const cantidad = plan.aplicables.length;
    lote.mutate(
      { alertaIds: plan.aplicables.map((a) => a.id), cambios, nota: pideMotivo ? motivo.trim() : null },
      {
        onSuccess: (resultado) => {
          if (resultado.ok) {
            setAccion(null);
            alTerminar(`Se aplicó el cambio a ${String(cantidad)} ${cantidad === 1 ? 'alerta' : 'alertas'}.`);
            return;
          }
          const culpable = seleccionadas.find((a) => a.id === resultado.alertaId);
          setError(
            `${resultado.mensaje}${culpable === undefined ? '' : ` La alerta que lo impidió: ${descripcion(culpable, catalogo)}.`} No se cambió ninguna alerta.`,
          );
        },
      },
    );
  }

  const disponibles = DESTINOS.filter((d) => seleccionadas.some((a) => TRANSICIONES[a.estado].includes(d)));
  const n = plan?.aplicables.length ?? 0;
  const mensaje =
    accion === null
      ? ''
      : accion.tipo === 'estado'
        ? `${String(n)} ${n === 1 ? 'alerta pasará' : 'alertas pasarán'} a ${ETIQUETA_ESTADO[accion.destino]}.`
        : `${String(n)} ${n === 1 ? 'alerta será asignada' : 'alertas serán asignadas'} a ${nombre(accion.id)}.`;

  return (
    <Paper withBorder p="sm" role="region" aria-label="Acciones en lote">
      <Stack gap="xs">
        <Text size="sm" fw={600}>
          {`${String(seleccionadas.length)} ${seleccionadas.length === 1 ? 'alerta seleccionada' : 'alertas seleccionadas'}`}
        </Text>
        <Group gap="xs" align="flex-end" wrap="wrap">
          {disponibles.map((destino) => (
            <Button
              key={destino}
              size="xs"
              variant="light"
              onClick={() => {
                abrir({ tipo: 'estado', destino });
              }}
            >
              {destino === 'abierta' ? 'Reabrir' : destino === 'en_revision' ? 'Pasar a en revisión' : etiquetaAccion('abierta', destino)}
            </Button>
          ))}
          <div style={{ minWidth: '14rem' }}>
            <SelectorResponsable etiqueta="Asignar responsable a la selección" valor={responsable} alCambiar={setResponsable} />
          </div>
          <Button
            size="xs"
            variant="light"
            disabled={responsable === null}
            onClick={() => {
              if (responsable !== null) abrir({ tipo: 'responsable', id: responsable });
            }}
          >
            Asignar
          </Button>
        </Group>
      </Stack>
      <Modal opened={accion !== null} onClose={() => { setAccion(null); }} title="Confirmar el cambio en lote" transitionProps={{ duration: 0 }} centered>
        <Stack>
          <Text>{mensaje}</Text>
          {plan !== null && plan.excluidas.length > 0 && (
            <Alert color="yellow" title="Quedan fuera de este cambio">
              <Text size="sm">
                {`${String(plan.excluidas.length)} ${plan.excluidas.length === 1 ? 'alerta' : 'alertas'}: ${plan.excluidas.slice(0, 3).map((e) => `${descripcion(e.alerta, catalogo)} (${e.motivo})`).join('; ')}${plan.excluidas.length > 3 ? '; …' : ''}.`}
              </Text>
            </Alert>
          )}
          {excedido && <Alert color="red">{`Se pueden gestionar hasta ${String(LIMITE_LOTE)} alertas por vez.`}</Alert>}
          {pideMotivo && (
            <>
              <Textarea
                label="Motivo del descarte"
                description={`Queda en el historial de cada alerta. Hasta ${String(LIMITE_TEXTO)} caracteres.`}
                value={motivo}
                onChange={(e) => { setMotivo(e.currentTarget.value); }}
                rows={3}
              />
              {problemaMotivo !== null && <Text size="sm" c="red.8">{motivo.trim() === '' ? 'El motivo es obligatorio' : problemaMotivo}</Text>}
            </>
          )}
          {error !== null && <Alert color="red" role="alert">{error}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => { setAccion(null); }}>Cancelar</Button>
            <Button disabled={!puedeConfirmar} loading={lote.isPending} onClick={confirmar}>Confirmar</Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
