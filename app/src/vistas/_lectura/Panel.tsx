import { Paper, Stack, Text, Title } from '@mantine/core';
import { useId } from 'react';
import type { ReactNode } from 'react';

import { PanelSeguro } from '../../ui';

/**
 * Panel de una vista de lectura: sección con título, aislada con `PanelSeguro` (si algo falla solo cae
 * este panel y el resto de la vista sigue).
 */
export function Panel({
  titulo,
  descripcion,
  acciones,
  children,
}: {
  titulo: string;
  descripcion?: string;
  acciones?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <PanelSeguro titulo={titulo}>
      <Paper withBorder p="md" component="section" aria-labelledby={id}>
        <Stack gap="sm">
          <Stack gap={2}>
            <Title order={2} size="h4" id={id}>
              {titulo}
            </Title>
            {descripcion !== undefined && (
              <Text size="sm" c="dimmed">
                {descripcion}
              </Text>
            )}
          </Stack>
          {acciones}
          {children}
        </Stack>
      </Paper>
    </PanelSeguro>
  );
}
