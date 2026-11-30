import { Stack, Table, Text } from '@mantine/core';

import type { MatrizEstados } from '../calculo/delta';

/** Matriz de transición del estado final: estado vigente (filas) por estado simulado (columnas). */
export function MatrizDeEstados({ matriz }: { matriz: MatrizEstados }) {
  if (matriz.estados.length === 0) return null;
  return (
    <Stack gap="xs">
      <Text size="sm" c="dimmed">
        {matriz.cambian === 0
          ? 'Ningún alumno cambia de estado final.'
          : `${String(matriz.cambian)} ${matriz.cambian === 1 ? 'alumno cambia' : 'alumnos cambian'} de estado final. Las celdas fuera de la diagonal son los cambios.`}
      </Text>
      <Table.ScrollContainer minWidth={420}>
        <Table withTableBorder aria-label="Estado final: vigente por simulado">
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">Vigente ↓ · Simulado →</Table.Th>
              {matriz.estados.map((e) => (
                <Table.Th key={e} scope="col" ta="right">
                  {e}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {matriz.estados.map((de) => (
              <Table.Tr key={de}>
                <Table.Th scope="row">{de}</Table.Th>
                {matriz.estados.map((a) => {
                  const n = matriz.celdas[de]?.[a] ?? 0;
                  const cambia = de !== a && n > 0;
                  return (
                    <Table.Td key={a} ta="right" fw={cambia ? 700 : 400} {...(de === a ? { c: 'dimmed' } : {})}>
                      {cambia ? `${String(n)} ↔` : n}
                    </Table.Td>
                  );
                })}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
}
