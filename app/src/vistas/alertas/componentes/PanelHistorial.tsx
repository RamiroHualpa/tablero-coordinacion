import { Badge, Group, Stack, Text } from '@mantine/core';

import { formatearFechaHora } from '../../../ui';
import type { ItemHistorial, TipoItem } from '../datos/historial';

const SIMBOLO: Readonly<Record<TipoItem, string>> = { apertura: '●', cambio: '↻', nota: '✎', cierre: '✓', heredada: '✎' };
const TITULO: Readonly<Record<TipoItem, string>> = {
  apertura: 'Apertura',
  cambio: 'Cambio',
  nota: 'Nota',
  cierre: 'Cierre',
  heredada: 'Nota heredada',
};

/** Historial cronológico de una alerta. El texto de las notas se muestra siempre como texto literal. */
export function PanelHistorial({ items, nombreDe }: { items: readonly ItemHistorial[]; nombreDe: (userId: string | null) => string }) {
  return (
    <Stack component="ol" gap="xs" m={0} p={0} style={{ listStyle: 'none' }} aria-label="Historial de la alerta">
      {items.map((item) => (
        <li key={item.id}>
          <Stack gap={2}>
            <Group gap="xs" wrap="wrap">
              <span aria-hidden="true">{SIMBOLO[item.tipo]}</span>
              <Text size="sm" fw={600} component="span">
                {TITULO[item.tipo]}
              </Text>
              {item.tipo === 'cambio' && (
                <Badge size="xs" variant="light" color="gray">
                  Automática
                </Badge>
              )}
              {item.cuando !== null && (
                <Text size="xs" c="dimmed" component="span">
                  {formatearFechaHora(item.cuando)}
                </Text>
              )}
              {item.autorId !== null && (
                <Text size="xs" c="dimmed" component="span">
                  {`· ${nombreDe(item.autorId)}`}
                </Text>
              )}
            </Group>
            <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {item.texto}
            </Text>
          </Stack>
        </li>
      ))}
    </Stack>
  );
}
