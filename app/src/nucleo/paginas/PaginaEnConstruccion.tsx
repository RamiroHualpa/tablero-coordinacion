import { Stack, Text, Title } from '@mantine/core';

import { VERSION_APP } from '../../version';

export function PaginaEnConstruccion() {
  return (
    <Stack gap="xs">
      <Title order={1}>Tablero de coordinación</Title>
      <Text>Página en construcción.</Text>
      <Text c="dimmed" size="sm">
        Versión de la aplicación: {VERSION_APP}
      </Text>
    </Stack>
  );
}
