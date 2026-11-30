import { Alert, Badge, Stack, Table, Text, Title } from '@mantine/core';

import { pct, puntos } from '../../planificacion/componentes/formato';
import type { DeltaCompleto, FilaDelta } from '../calculo/delta';

/** `+14 (+3,8 pp)` con símbolo y signo: el cambio no se comunica solo con el color. */
function textoDelta(f: FilaDelta): string {
  const signo = f.delta > 0 ? '+' : f.delta < 0 ? '−' : '';
  return `${signo}${String(Math.abs(f.delta))} (${puntos(f.puntos)})`;
}

function Diferencia({ fila }: { fila: FilaDelta }) {
  const color = fila.delta > 0 ? 'green' : fila.delta < 0 ? 'red' : 'gray';
  const simbolo = fila.delta > 0 ? '▲' : fila.delta < 0 ? '▼' : '=';
  return (
    <Badge color={color} variant="light" radius="sm" style={{ textTransform: 'none' }}>
      <span aria-hidden="true">{simbolo} </span>
      {textoDelta(fila)}
    </Badge>
  );
}

const celda = (n: number, p: number | null): string => `${String(n)} (${pct(p === null ? null : p / 100)})`;

/** Delta por comisión y total para cada condición: cantidad y porcentaje en cada versión y la diferencia. */
export function TablaDelta({ delta }: { delta: DeltaCompleto }) {
  return (
    <Stack gap="md">
      {delta.sinDiferencias ? (
        <Alert color="gray" role="status">
          Sin diferencias con las reglas vigentes
        </Alert>
      ) : null}
      {delta.condiciones.map((c) => (
        <Stack key={c.id} gap={4}>
          <Title order={3} size="h5">
            {c.nombre}
            {c.cambian > 0 && (
              <Text component="span" size="sm" c="dimmed">
                {' '}
                · cambia para {c.cambian} {c.cambian === 1 ? 'alumno' : 'alumnos'}
              </Text>
            )}
          </Title>
          <Table.ScrollContainer minWidth={560}>
            <Table withTableBorder aria-label={`Delta de ${c.nombre}`}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th scope="col">Comisión</Table.Th>
                  <Table.Th scope="col" ta="right">Matriculados</Table.Th>
                  <Table.Th scope="col" ta="right">Reglas vigentes</Table.Th>
                  <Table.Th scope="col" ta="right">Simulado</Table.Th>
                  <Table.Th scope="col" ta="right">Diferencia</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {c.filas.map((f) => (
                  <Table.Tr key={f.comisionId}>
                    <Table.Th scope="row" fw={500}>{f.nombre}</Table.Th>
                    <Table.Td ta="right">{f.base}</Table.Td>
                    <Table.Td ta="right">{celda(f.vigente, f.pctVigente)}</Table.Td>
                    <Table.Td ta="right">{celda(f.simulada, f.pctSimulada)}</Table.Td>
                    <Table.Td ta="right"><Diferencia fila={f} /></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
              <Table.Tfoot>
                <Table.Tr>
                  <Table.Th scope="row">Total</Table.Th>
                  <Table.Td ta="right">{c.total.base}</Table.Td>
                  <Table.Td ta="right">{celda(c.total.vigente, c.total.pctVigente)}</Table.Td>
                  <Table.Td ta="right">{celda(c.total.simulada, c.total.pctSimulada)}</Table.Td>
                  <Table.Td ta="right"><Diferencia fila={c.total} /></Table.Td>
                </Table.Tr>
              </Table.Tfoot>
            </Table>
          </Table.ScrollContainer>
        </Stack>
      ))}
    </Stack>
  );
}
