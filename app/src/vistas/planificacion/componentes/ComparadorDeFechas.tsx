import { Alert, List, Stack, Table, Text } from '@mantine/core';

import { GraficoBase } from '../../../ui';
import type { ModificadoresClic } from '../../../ui';
import { cambiosEntreFechas, diferenciasContraLaPrimera } from '../calculo';
import type { FilaComision, ResultadoFecha, TotalEscenario } from '../calculo';
import { fechaCorta, pct, pctConRango, puntos } from './formato';

export interface PropsComparador {
  fechas: readonly ResultadoFecha[];
  hayRango: boolean;
  /** Comisiones elegidas por selección cruzada. */
  seleccion: readonly string[];
  alAlternar: (dimension: string, valor: string, mod: ModificadoresClic) => void;
}

type Fila = FilaComision | (TotalEscenario & { comisionId: 'total'; nombre: string });

function valorDe(f: Fila | undefined, usaProyeccion: boolean): { central: number; min: number; max: number } | null {
  if (f === undefined) return null;
  if (usaProyeccion) return f.proyectadoFraccion;
  return f.hoyFraccion === null ? null : { central: f.hoyFraccion, min: f.hoyFraccion, max: f.hoyFraccion };
}

/**
 * Comparación de 2 o 3 fechas candidatas lado a lado, con el mismo peso visual para todas: no se elige ni
 * se resalta una «mejor». La diferencia en puntos es contra la primera fecha de la lista.
 */
export function ComparadorDeFechas({ fechas, hayRango, seleccion, alAlternar }: PropsComparador) {
  const primera = fechas[0];
  if (primera === undefined) return null;
  const usaProyeccion = fechas.every((f) => f.estado === 'ok');
  const cambios = cambiosEntreFechas(fechas);
  const comisiones = seleccion.length === 0 ? primera.filas : primera.filas.filter((f) => seleccion.includes(f.comisionId));
  const filaDe = (r: ResultadoFecha, id: string): Fila | undefined => (id === 'total' ? { ...r.total, comisionId: 'total', nombre: 'Total' } : r.filas.find((f) => f.comisionId === id));
  const ids = [...comisiones.map((c) => c.comisionId), 'total'];
  const nombre = (id: string): string => (id === 'total' ? 'Total' : (primera.filas.find((f) => f.comisionId === id)?.nombre ?? id));

  const todasLasComisiones = primera.filas.map((f) => f.comisionId);
  const nombres = new Map(primera.filas.map((f) => [f.comisionId, f.nombre]));
  const valoresGrafico = (r: ResultadoFecha) =>
    todasLasComisiones.map((id) => {
      const v = valorDe(filaDe(r, id), usaProyeccion)?.central;
      return { name: id, value: v === undefined ? null : Math.round(v * 1000) / 10 };
    });
  const opcion = {
    grid: { left: 52, right: 16, top: 36, bottom: 32 },
    legend: { top: 0 },
    tooltip: { trigger: 'item' },
    xAxis: { type: 'category', data: todasLasComisiones, axisLabel: { formatter: (id: string) => nombres.get(id) ?? id } },
    yAxis: { type: 'value', min: 0, max: 100, axisLabel: { formatter: '{value} %' } },
    series: fechas.map((r) => ({ type: 'bar', name: fechaCorta(r.fecha), data: valoresGrafico(r) })),
  };
  const tabla = {
    columnas: [
      { id: 'comision', titulo: 'Comisión', esDimension: true },
      ...fechas.map((r) => ({ id: `f${r.fecha}`, titulo: `${usaProyeccion ? 'Proyección' : 'Hoy'} ${fechaCorta(r.fecha)} (%)` })),
    ],
    filas: todasLasComisiones.map((id) => ({
      comision: id,
      ...Object.fromEntries(fechas.map((r) => [`f${r.fecha}`, valoresGrafico(r).find((v) => v.name === id)?.value ?? null])),
    })),
  };

  return (
    <Stack gap="md">
      {!usaProyeccion && (
        <Alert color="blue" role="status">
          Alguna fecha es anterior al último corte o no tiene ritmo observado: la comparación usa el estado de hoy en lugar de la proyección.
        </Alert>
      )}
      <Table.ScrollContainer minWidth={560}>
        <Table withTableBorder aria-label="Comparación de fechas por comisión">
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">Comisión</Table.Th>
              {fechas.map((r, i) => (
                <Table.Th key={r.fecha} scope="col" ta="right">
                  {usaProyeccion ? 'Proyección' : 'Hoy'} {fechaCorta(r.fecha)}
                  {i > 0 && <Text size="xs" c="dimmed" fw={400}>(diferencia contra la primera)</Text>}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {ids.map((id) => {
              const dif = diferenciasContraLaPrimera(fechas, id).puntos;
              return (
                <Table.Tr key={id}>
                  <Table.Th scope="row" fw={id === 'total' ? 700 : 500}>
                    {nombre(id)}
                  </Table.Th>
                  {fechas.map((r, i) => {
                    const v = valorDe(filaDe(r, id), usaProyeccion);
                    return (
                      <Table.Td key={r.fecha} ta="right">
                        {usaProyeccion ? pctConRango(v, hayRango) : pct(v?.central)}
                        {i > 0 && <Text size="xs" c="dimmed" component="span"> · {puntos(dif[i] ?? null)}</Text>}
                      </Table.Td>
                    );
                  })}
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      <GraficoBase
        titulo="Comparación de fechas por comisión"
        descripcion="Una barra por fecha. Hacé clic en una comisión para limitar las tablas a ella."
        opcion={opcion}
        tabla={tabla}
        dimension="comision"
        seleccion={seleccion}
        alAlternar={alAlternar}
        alto={320}
      />

      <Stack gap={4}>
        <Text fw={600} size="sm">
          Qué cambia entre fechas
        </Text>
        <List size="sm" spacing={4}>
          {cambios.map((c, i) => (
            <List.Item key={c.fecha}>
              <b>{fechaCorta(c.fecha)}</b>:{' '}
              {i === 0
                ? `tiene ${String(fechas[0]?.tpDisponibles.length ?? 0)} TP disponibles (${(fechas[0]?.tpDisponibles ?? []).map((t) => t.clave).join(', ') || 'ninguno'}).`
                : c.suma.length === 0 && c.quita.length === 0
                  ? `no cambia la lista de TP respecto de ${fechaCorta(fechas[i - 1]?.fecha ?? c.fecha)}.`
                  : [
                      ...c.suma.map((t) => `Suma ${t.clave}${t.dia === null ? '' : ` (vence ${fechaCorta(t.dia)})`}`),
                      ...c.quita.map((t) => `Quita ${t.clave}${t.dia === null ? '' : ` (vence ${fechaCorta(t.dia)})`}`),
                    ].join('; ') + '.'}
            </List.Item>
          ))}
        </List>
      </Stack>
    </Stack>
  );
}
