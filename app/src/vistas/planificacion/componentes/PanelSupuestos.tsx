import { Alert, List, Table, Text } from '@mantine/core';

import type { Base, Criterio, FuenteTasa, SegmentoAlumno, Supuestos, Tasa } from '../calculo';
import { pct } from './formato';

export interface PropsSupuestos {
  supuestos: Supuestos | null;
  base: Base;
  criterio: Criterio;
  /** Comisiones elegidas por selección cruzada (vacío = todas). */
  seleccion: readonly string[];
}

const SEGMENTO: Record<SegmentoAlumno | 'todos', string> = {
  activo: 'Activos',
  en_riesgo: 'En riesgo',
  inactivo: 'Inactivos',
  otro: 'Sin clasificar',
  todos: 'Todos',
};
const FUENTE: Record<FuenteTasa, string> = {
  segmento: 'del segmento',
  comision: 'de la comisión (pocos datos en el segmento)',
  dictado: 'del dictado (pocos datos en la comisión)',
  manual: 'supuesto manual',
  sin_datos: 'sin datos',
};
const NOMBRE_VENTANA = {
  '4s': 'las últimas 4 semanas',
  '2s': 'las últimas 2 semanas',
  todo: 'todo el periodo',
  manual: 'valores manuales',
  ninguna: 'ninguna',
} as const;

function Celda({ tasa }: { tasa: Tasa }) {
  return (
    <>
      {pct(tasa.valor)}
      <Text size="xs" c="dimmed" component="span">
        {' '}
        · {FUENTE[tasa.fuente]}
        {tasa.fuente !== 'manual' && tasa.observaciones > 0 ? ` (${String(tasa.observaciones)} obs.)` : ''}
      </Text>
    </>
  );
}

/** Supuestos de la proyección, siempre visibles: ventana, tasas usadas por segmento y límites del modelo. */
export function PanelSupuestos({ supuestos, base, criterio, seleccion }: PropsSupuestos) {
  return (
    <>
      <Alert color="gray" role="note" title="Cómo leer la proyección">
        <List size="sm" spacing={2}>
          <List.Item>Es una proyección con un modelo simple de tasas, no una predicción: no recomienda ninguna fecha ni ninguna exigencia.</List.Item>
          <List.Item>
            Cada TP pendiente se supone que pasa a contar con la tasa de entrega observada (a tiempo, o tardía si ya venció) por la tasa de aprobación; los
            que se desaprobaron no vuelven a contar. No se proyectan recuperatorios ni prórrogas.
          </List.Item>
          <List.Item>El rango va de la peor a la mejor semana de la ventana de ritmo; es una cota de sensibilidad, no un intervalo de confianza.</List.Item>
          <List.Item>
            Base del porcentaje: {base === 'activos' ? 'activos (activos y en riesgo)' : 'matriculados (inscripciones activas)'}. Criterio:{' '}
            {criterio === 'aprobado' ? 'solo TP aprobados' : 'TP aprobados o entregados pendientes de corrección (la entrega futura sin corregir no se proyecta como aprobada)'}.
          </List.Item>
        </List>
      </Alert>
      {supuestos === null || supuestos.ventanaUsada === 'ninguna' ? (
        <Text size="sm" mt="sm">
          {supuestos?.aviso ?? 'No hay ritmo observado: se muestra solo el estado de hoy.'}
        </Text>
      ) : (
        <>
          <Text size="sm" mt="sm">
            Ritmo estimado con <b>{NOMBRE_VENTANA[supuestos.ventanaUsada]}</b>
            {supuestos.ventanaUsada !== 'manual'
              ? ` (${String(supuestos.actividadesVentana)} TP vencidos, ${String(supuestos.semanas)} ${supuestos.semanas === 1 ? 'semana' : 'semanas'})`
              : ' (supuesto manual)'}
            . {supuestos.hayRango ? 'Rango según el ritmo de las últimas semanas.' : 'No hay rango: una sola semana de datos o ritmo manual.'}
          </Text>
          {supuestos.aviso !== null && (
            <Alert color="yellow" role="status" mt="xs" py={6}>
              {supuestos.aviso}
            </Alert>
          )}
          <Table.ScrollContainer minWidth={640} mt="sm">
            <Table withTableBorder aria-label="Tasas usadas en la proyección">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th scope="col">Comisión</Table.Th>
                  <Table.Th scope="col">Segmento</Table.Th>
                  <Table.Th scope="col" ta="right">Alumnos</Table.Th>
                  <Table.Th scope="col">Entrega a tiempo</Table.Th>
                  <Table.Th scope="col">Entrega tardía</Table.Th>
                  <Table.Th scope="col">Aprobación</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                <Table.Tr>
                  <Table.Th scope="row">Dictado completo</Table.Th>
                  <Table.Td>{SEGMENTO.todos}</Table.Td>
                  <Table.Td ta="right">—</Table.Td>
                  <Table.Td><Celda tasa={supuestos.dictado.aTiempo} /></Table.Td>
                  <Table.Td><Celda tasa={supuestos.dictado.tardia} /></Table.Td>
                  <Table.Td><Celda tasa={supuestos.dictado.aprobacion} /></Table.Td>
                </Table.Tr>
                {supuestos.filas
                  .filter((f) => seleccion.length === 0 || seleccion.includes(f.comisionId))
                  .map((f) => (
                    <Table.Tr key={`${f.comisionId}-${f.segmento}`}>
                      <Table.Th scope="row" fw={500}>{f.comision}</Table.Th>
                      <Table.Td>{SEGMENTO[f.segmento]}</Table.Td>
                      <Table.Td ta="right">{f.alumnos}</Table.Td>
                      <Table.Td><Celda tasa={f.tasas.aTiempo} /></Table.Td>
                      <Table.Td><Celda tasa={f.tasas.tardia} /></Table.Td>
                      <Table.Td><Celda tasa={f.tasas.aprobacion} /></Table.Td>
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </>
      )}
    </>
  );
}
