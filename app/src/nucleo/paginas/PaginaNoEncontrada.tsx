import { Anchor, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';

export function PaginaNoEncontrada() {
  return (
    <Stack gap="xs">
      <Title order={1}>No encontrada</Title>
      <Text>La página que buscás no existe.</Text>
      <Anchor component={Link} to="/">
        Volver al inicio
      </Anchor>
    </Stack>
  );
}
