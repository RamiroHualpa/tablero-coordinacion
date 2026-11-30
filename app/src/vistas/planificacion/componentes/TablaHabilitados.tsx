import { Alert, Badge, Group, Table, Text } from '@mantine/core';

import { formatearCorte } from '../../../ui';
import type { Base, FilaComision, ResultadoDictado, ResultadoFecha } from '../calculo';
import { fechaCorta, pct, pctConRango } from './formato';

export interface PropsTablaHabilitados {
  resultado: ResultadoFecha;
  dictado: Pick<ResultadoDictado, 'alumnosFueraDeBase' | 'alumnosSinClasificar' | 'supuestos'>;
  base: Base;
  /** Comisiones elegidas por selección cruzada (vacío = todas). */
  seleccion: readonly string[];
}

const AVISO_ESTADO: Record<Exclude<ResultadoFecha['estado'], 'ok'>, string> = {
  fecha_anterior_al_corte:
    'La fecha es anterior al último corte de datos: los resultados corresponden al corte y no a esa fecha. No hay proyección.',
  sin_vencimientos: 'Todavía no venció ningún TP, así que no hay ritmo observado: se muestra solo el estado de hoy.',
  sin_tasas: 'No hay observaciones suficientes para estimar el ritmo: se muestra solo el estado de hoy.',
  sin_datos: 'El dictado todavía no tiene datos cargados.',
};

function Observaciones({ fila }: { fila: FilaComision }) {
  return (
    <Group gap={4}>
      {fila.excluida !== null && (
        <Badge color="yellow" variant="light">
          {fila.excluida === 'sin_datos' ? 'Sin datos' : `Datos desactualizados (corte ${formatearCorte(fila.ultimoCorte)})`}
        </Badge>
      )}
      {fila.dependeDePendientes && (
        <Badge color="blue" variant="light" title="Hay habilitados que cuentan una entrega todavía sin corregir">
          Depende de {fila.sinCorregir} entregas sin corregir
        </Badge>
      )}
      {fila.fuera > 0 && (
        <Badge color="gray" variant="light">
          {fila.fuera} fuera de la base
        </Badge>
      )}
    </Group>
  );
}

/** Habilitados por comisión: hoy y proyectado a la fecha con su rango, y el total del dictado. */
export function TablaHabilitados({ resultado, dictado, base, seleccion }: PropsTablaHabilitados) {
  const hayProyeccion = resultado.estado === 'ok';
  const hayRango = dictado.supuestos?.hayRango === true;
  const filas = seleccion.length === 0 ? resultado.filas : resultado.filas.filter((f) => seleccion.includes(f.comisionId));
  const total = resultado.total;
  const titulos = base === 'activos' ? 'Activos' : 'Matriculados';

  return (
    <>
      {resultado.estado !== 'ok' && (
        <Alert color="blue" role="status" mb="sm">
          {AVISO_ESTADO[resultado.estado]}
        </Alert>
      )}
      {resultado.exigenciaSuperaDisponibles && (
        <Alert color="yellow" role="status" mb="sm">
          La exigencia ({resultado.exigenciaN} TP) supera los TP que vencen hasta el {fechaCorta(resultado.fecha)} ({resultado.tabla.disponibles}): nadie queda habilitado.
        </Alert>
      )}
      <Table.ScrollContainer minWidth={640}>
        <Table striped withTableBorder aria-label={`Habilitados por comisión al ${fechaCorta(resultado.fecha)}`}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">Comisión</Table.Th>
              <Table.Th scope="col" ta="right">
                {titulos}
              </Table.Th>
              <Table.Th scope="col" ta="right">
                Habilitados hoy
              </Table.Th>
              <Table.Th scope="col" ta="right">
                {hayProyeccion ? (
                  <>
                    Proyección al {fechaCorta(resultado.fecha)} <Badge size="xs">proyección</Badge>
                  </>
                ) : (
                  'Proyección'
                )}
              </Table.Th>
              <Table.Th scope="col">Observaciones</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {filas.map((f) => (
              <Table.Tr key={f.comisionId}>
                <Table.Th scope="row" fw={500}>
                  {f.nombre}
                </Table.Th>
                <Table.Td ta="right">{f.base}</Table.Td>
                <Table.Td ta="right">
                  {f.hoy} ({pct(f.hoyFraccion)})
                </Table.Td>
                <Table.Td ta="right">
                  {hayProyeccion && f.proyectado !== null ? (
                    <span title={`Valor esperado sin redondear: ${f.proyectado.central.toFixed(1)} alumnos`}>
                      {Math.round(f.proyectado.central)} ({pctConRango(f.proyectadoFraccion, hayRango)})
                    </span>
                  ) : (
                    '—'
                  )}
                </Table.Td>
                <Table.Td>
                  <Observaciones fila={f} />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
          <Table.Tfoot>
            <Table.Tr>
              <Table.Th scope="row">
                Total
                <Text size="xs" c="dimmed" fw={400}>
                  {total.comisionesExcluidas > 0
                    ? `${String(total.comisiones)} comisiones (sin contar ${String(total.comisionesExcluidas)} con datos desactualizados o sin datos)`
                    : `${String(total.comisiones)} comisiones`}
                </Text>
              </Table.Th>
              <Table.Td ta="right">{total.base}</Table.Td>
              <Table.Td ta="right">
                {total.hoy} ({pct(total.hoyFraccion)})
              </Table.Td>
              <Table.Td ta="right">
                {hayProyeccion && total.proyectado !== null
                  ? `${String(Math.round(total.proyectado.central))} (${pctConRango(total.proyectadoFraccion, hayRango)})`
                  : '—'}
              </Table.Td>
              <Table.Td />
            </Table.Tr>
          </Table.Tfoot>
        </Table>
      </Table.ScrollContainer>
      {base === 'activos' && (
        <Text size="sm" c="dimmed" mt="xs">
          La base es «activos»: el porcentaje se calcula sin los inactivos ni los sin clasificar. Quedan fuera {dictado.alumnosFueraDeBase} alumnos
          {dictado.alumnosSinClasificar > 0 ? ` (${String(dictado.alumnosSinClasificar)} sin clasificar)` : ''}.
        </Text>
      )}
    </>
  );
}
