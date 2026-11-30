import { Alert, Button, Group, Progress, ScrollArea, SegmentedControl, Stack, Table, Text } from '@mantine/core';

import type { Actividad } from '../../datos/tipos';
import type { ProgresoCarga } from '../../datos/detalle';
import type { ModificadoresClic } from '../../ui';
import { Cargando, EstadoError, EstadoVacio, formatearEntero, formatearFechaHora, formatearPorcentaje, GraficoBase } from '../../ui';
import { Panel } from '../_lectura/Panel';
import { claveCurva, entregasDeActividad, ETIQUETA_COMPARATIVA, ETIQUETA_ESTADO_ACTIVIDAD, ETIQUETA_TIPO, filasDeActividades } from './logica';
import type { AvanceCurso, CurvaEntregas, FilaComparativa, FilaDemora, MedidaComparativa, OrdenComparativa } from './logica';

type Alternar = (dimension: string, valor: string, mod: ModificadoresClic) => void;

const decimal = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });

interface ItemBarra {
  id: string;
  nombre: string;
  valor: number | null;
}

/** Opción de un gráfico de barras por comisión: el valor del elemento es el id (selección) y el eje muestra el nombre. */
function opcionBarras(items: readonly ItemBarra[], unidad: '%' | 'días') {
  const nombres = new Map(items.map((i) => [i.id, i.nombre]));
  const texto = (v: number | null): string => (v === null ? 'sin datos' : `${decimal.format(v)} ${unidad}`);
  return {
    grid: { left: 52, right: 16, top: 28, bottom: 32 },
    tooltip: {
      trigger: 'item',
      formatter: (p: { name: string; value: number | null }) => `${nombres.get(p.name) ?? p.name}: ${texto(p.value)}`,
    },
    xAxis: { type: 'category', data: items.map((i) => i.id), axisLabel: { formatter: (id: string) => nombres.get(id) ?? id } },
    yAxis: { type: 'value', min: 0, axisLabel: { formatter: `{value} ${unidad}` } },
    series: [
      {
        type: 'bar',
        data: items.map((i) => ({ name: i.id, value: i.valor })),
        label: { show: true, position: 'top', formatter: (p: { value: number | null }) => (p.value === null ? '' : decimal.format(p.value)) },
      },
    ],
  };
}

interface PropsComparativa {
  filas: readonly FilaComparativa[];
  medida: MedidaComparativa;
  alCambiarMedida: (m: MedidaComparativa) => void;
  orden: OrdenComparativa;
  alCambiarOrden: (o: OrdenComparativa) => void;
  seleccion: readonly string[];
  alAlternar: Alternar;
}

/** Comparativa de comisiones en la medida elegida. Orden por nombre salvo que el usuario pida el de valor. */
export function PanelComparativa({ filas, medida, alCambiarMedida, orden, alCambiarOrden, seleccion, alAlternar }: PropsComparativa) {
  const titulo = `${ETIQUETA_COMPARATIVA[medida]} por comisión`;
  const nombres = new Map(filas.map((f) => [f.comision, f.nombre]));
  return (
    <Panel
      titulo="Comparativa de comisiones"
      descripcion="Hechos por comisión, ordenados por nombre. Hacé clic en una barra para ver solo esa comisión en la tabla de actividades."
      acciones={
        <Group gap="md">
          <SegmentedControl
            size="xs"
            aria-label="Medida de la comparativa"
            value={medida}
            onChange={(v) => {
              alCambiarMedida(v);
            }}
            data={(Object.keys(ETIQUETA_COMPARATIVA) as MedidaComparativa[]).map((m) => ({ value: m, label: ETIQUETA_COMPARATIVA[m] }))}
          />
          <SegmentedControl
            size="xs"
            aria-label="Orden de la comparativa"
            value={orden}
            onChange={(v) => {
              alCambiarOrden(v);
            }}
            data={[
              { value: 'nombre', label: 'Por comisión' },
              { value: 'valor', label: 'Por valor' },
            ]}
          />
        </Group>
      }
    >
      <GraficoBase
        titulo={titulo}
        opcion={opcionBarras(filas.map((f) => ({ id: f.comision, nombre: f.nombre, valor: f.valor })), '%')}
        tabla={{
          columnas: [
            { id: 'comision', titulo: 'Comisión', esDimension: true, formato: (v) => nombres.get(String(v)) ?? String(v) },
            { id: 'valor', titulo: ETIQUETA_COMPARATIVA[medida], formato: (v) => (typeof v === 'number' ? formatearPorcentaje(v, { escala: 'porcentaje' }) : 'sin datos') },
            { id: 'matriculados', titulo: 'Matriculados', formato: (v) => (typeof v === 'number' ? formatearEntero(v) : '—') },
          ],
          filas: filas.map((f) => ({ comision: f.comision, valor: f.valor, matriculados: f.matriculados })),
        }}
        dimension="comision"
        seleccion={seleccion}
        alAlternar={alAlternar}
      />
    </Panel>
  );
}

/** Demora de corrección: espera máxima por comisión y entregas pendientes. */
export function PanelDemora({
  filas,
  seleccion,
  alAlternar,
}: {
  filas: readonly FilaDemora[];
  seleccion: readonly string[];
  alAlternar: Alternar;
}) {
  const nombres = new Map(filas.map((f) => [f.comision, f.nombre]));
  return (
    <Panel
      titulo="Demora de corrección"
      descripcion="Espera máxima, en días, de una entrega que sigue sin corregir. Sin barra: no hay entregas pendientes."
    >
      <GraficoBase
        titulo="Espera máxima de corrección por comisión"
        opcion={opcionBarras(filas.map((f) => ({ id: f.comision, nombre: f.nombre, valor: f.espera })), 'días')}
        tabla={{
          columnas: [
            { id: 'comision', titulo: 'Comisión', esDimension: true, formato: (v) => nombres.get(String(v)) ?? String(v) },
            { id: 'espera', titulo: 'Espera máxima (días)', formato: (v) => (typeof v === 'number' ? decimal.format(v) : '—') },
            { id: 'pendientes', titulo: 'Entregas por corregir', formato: (v) => (typeof v === 'number' ? formatearEntero(v) : '—') },
          ],
          filas: filas.map((f) => ({ comision: f.comision, espera: f.espera, pendientes: f.pendientes })),
        }}
        dimension="comision"
        seleccion={seleccion}
        alAlternar={alAlternar}
      />
    </Panel>
  );
}

/** Avance del curso: actividades vencidas sobre el total de las que cuentan. */
export function PanelAvance({ avance }: { avance: AvanceCurso }) {
  return (
    <Panel titulo="Avance del curso">
      {avance.fraccion === null ? (
        <EstadoVacio titulo="Todavía no hay actividades incluidas" descripcion="Se muestran cuando se clasifican las actividades del dictado." />
      ) : (
        <Stack gap="xs">
          <Progress value={avance.fraccion * 100} aria-label="Avance del curso" size="lg" />
          <Text size="sm">
            {`${String(avance.vencidas)} de ${String(avance.total)} actividades vencidas (${formatearPorcentaje(avance.fraccion, { decimales: 0 })})`}
          </Text>
          {avance.sinFecha > 0 && (
            <Text size="sm" c="dimmed">
              {`${String(avance.sinFecha)} ${avance.sinFecha === 1 ? 'actividad no tiene' : 'actividades no tienen'} fecha de vencimiento y no cuenta${avance.sinFecha === 1 ? '' : 'n'} como vencida.`}
            </Text>
          )}
        </Stack>
      )}
    </Panel>
  );
}

interface PropsCurva {
  curva: CurvaEntregas;
  comisiones: readonly { id: string; nombre: string }[];
  seleccion: readonly string[];
  alAlternar: Alternar;
  incompleto: boolean;
  alReintentar: () => void;
}

/** Curva de entregas por actividad (eje X por vencimiento) con una línea por comisión. */
export function PanelCurva({ curva, comisiones, seleccion, alAlternar, incompleto, alReintentar }: PropsCurva) {
  const { actividades } = curva;
  const idPorNombre = new Map(comisiones.map((c) => [c.nombre, c.id]));
  const nombres = new Map(comisiones.map((c) => [c.id, c.nombre]));
  const hayEleccion = seleccion.length > 0;
  const filasTabla = actividades.flatMap((a) =>
    comisiones.map((c) => ({ actividad: a.etiqueta, comision: c.id, entregas: curva.valores.get(claveCurva(a.id, c.id)) ?? null })),
  );
  const descripcion =
    'Porcentaje de entregas sobre los matriculados activos de cada comisión. Las actividades que todavía no vencieron no tienen valor.';
  return (
    <Panel titulo="Curva de entregas por actividad" descripcion={descripcion}>
      {incompleto && (
        <Alert color="yellow" title="Resultados incompletos" role="alert">
          <Group gap="sm">
            <Text size="sm">No se pudieron leer todos los resultados: los porcentajes pueden estar por debajo del valor real.</Text>
            <Button size="xs" variant="light" onClick={alReintentar}>
              Reintentar
            </Button>
          </Group>
        </Alert>
      )}
      {actividades.length === 0 ? (
        <EstadoVacio titulo="No hay actividades incluidas para graficar" descripcion="Clasificá e incluí actividades en la administración del dictado." />
      ) : (
        <GraficoBase
          titulo="Entregas por actividad y comisión"
          alto={340}
          opcion={{
            grid: { left: 52, right: 16, top: 40, bottom: 72 },
            legend: { type: 'scroll', top: 0 },
            tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => (typeof v === 'number' ? `${decimal.format(v)} %` : 'sin valor') },
            dataset: {
              dimensions: ['actividad', ...comisiones.map((c) => c.id)],
              source: actividades.map((a) => ({
                actividad: a.etiqueta,
                ...Object.fromEntries(comisiones.map((c) => [c.id, curva.valores.get(claveCurva(a.id, c.id)) ?? null])),
              })),
            },
            xAxis: { type: 'category', axisLabel: { interval: 0, rotate: 30 } },
            yAxis: { type: 'value', min: 0, max: 100, axisLabel: { formatter: '{value} %' } },
            series: comisiones.map((c) => {
              const opacidad = !hayEleccion || seleccion.includes(c.id) ? 1 : 0.25;
              return {
                type: 'line',
                name: c.nombre,
                encode: { x: 'actividad', y: c.id },
                symbolSize: 7,
                lineStyle: { opacity: opacidad },
                itemStyle: { opacity: opacidad },
              };
            }),
          }}
          tabla={{
            columnas: [
              { id: 'actividad', titulo: 'Actividad' },
              { id: 'comision', titulo: 'Comisión', esDimension: true, formato: (v) => nombres.get(String(v)) ?? String(v) },
              { id: 'entregas', titulo: 'Entregas (% de matriculados activos)', formato: (v) => (typeof v === 'number' ? formatearPorcentaje(v, { escala: 'porcentaje' }) : 'sin valor') },
            ],
            filas: filasTabla,
          }}
          dimension="comision"
          seleccion={seleccion}
          alAlternar={alAlternar}
          valorDeClic={(p) => idPorNombre.get(p.seriesName ?? '')}
        />
      )}
    </Panel>
  );
}

/** Estado de la carga del detalle mientras se arma la curva. */
export function CargandoDetalle({ progreso }: { progreso: ProgresoCarga }) {
  const porcentaje = progreso.fraccion === null ? null : Math.round(progreso.fraccion * 100);
  return (
    <Panel titulo="Curva de entregas por actividad">
      <Stack gap="xs">
        <Cargando etiqueta="Cargando los resultados del dictado" lineas={4} />
        <Text size="sm" c="dimmed">
          {porcentaje === null ? 'Leyendo los resultados del dictado…' : `Leyendo los resultados del dictado: ${String(porcentaje)} %`}
        </Text>
      </Stack>
    </Panel>
  );
}

export function ErrorDetalle({ error, alReintentar }: { error: unknown; alReintentar: () => void }) {
  return (
    <Panel titulo="Curva de entregas por actividad">
      <EstadoError error={error} alReintentar={alReintentar} />
    </Panel>
  );
}

interface PropsActividades {
  actividades: readonly Actividad[];
  /** Curva ya calculada (con el detalle cargado) o `null` mientras tanto. */
  curva: CurvaEntregas | null;
  comisionesElegidas: readonly string[];
  /** Cuántas comisiones elige la selección (0 = todas). */
  hayEleccion: boolean;
}

const TEXTO_FUERA = {
  sin_clasificar: ETIQUETA_ESTADO_ACTIVIDAD.sin_clasificar,
  excluida: ETIQUETA_ESTADO_ACTIVIDAD.excluida,
} as const;

/** Tabla de actividades con su clave y tipo; las no incluidas se listan aparte. */
export function PanelActividades({ actividades, curva, comisionesElegidas, hayEleccion }: PropsActividades) {
  const filas = filasDeActividades(actividades);
  const dentro = filas.filter((f) => f.estado === 'incluida' && !f.oculta);
  const fuera = filas.filter((f) => f.estado !== 'incluida' || f.oculta);
  const tituloEntregas = hayEleccion ? 'Entregas (comisiones elegidas)' : 'Entregas (todas las comisiones)';
  return (
    <Panel titulo="Actividades del dictado" descripcion="Por fecha de vencimiento. Las entregas se calculan sobre los matriculados activos de las comisiones elegidas.">
      {actividades.length === 0 ? (
        <EstadoVacio titulo="El dictado no tiene actividades cargadas" descripcion="Aparecen con el primer corte que se suba." />
      ) : (
        <Stack gap="md">
          <ScrollArea type="auto">
            <Table aria-label="Actividades incluidas" striped miw={640}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th scope="col">Actividad</Table.Th>
                  <Table.Th scope="col">Clave</Table.Th>
                  <Table.Th scope="col">Tipo</Table.Th>
                  <Table.Th scope="col">Sección</Table.Th>
                  <Table.Th scope="col">Vence</Table.Th>
                  <Table.Th scope="col">Obligatoria</Table.Th>
                  <Table.Th scope="col">{tituloEntregas}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {dentro.map((f) => {
                  const entregas = curva === null ? null : entregasDeActividad(curva, f.id, comisionesElegidas);
                  return (
                    <Table.Tr key={f.id}>
                      <Table.Td>{f.titulo}</Table.Td>
                      <Table.Td>{f.clave ?? '—'}</Table.Td>
                      <Table.Td>{ETIQUETA_TIPO[f.tipo]}</Table.Td>
                      <Table.Td>{f.seccion ?? '—'}</Table.Td>
                      <Table.Td>{f.vence === null ? 'Sin fecha' : formatearFechaHora(f.vence)}</Table.Td>
                      <Table.Td>{f.obligatoria ? 'Sí' : 'No'}</Table.Td>
                      <Table.Td>{curva === null ? '…' : entregas === null ? '—' : formatearPorcentaje(entregas, { escala: 'porcentaje' })}</Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </ScrollArea>
          {fuera.length > 0 && (
            <Stack gap="xs">
              <Text fw={600} size="sm">
                Fuera de los gráficos y porcentajes
              </Text>
              <ScrollArea type="auto">
                <Table aria-label="Actividades fuera de los gráficos" miw={480}>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th scope="col">Actividad</Table.Th>
                      <Table.Th scope="col">Clave</Table.Th>
                      <Table.Th scope="col">Tipo</Table.Th>
                      <Table.Th scope="col">Estado</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {fuera.map((f) => (
                      <Table.Tr key={f.id}>
                        <Table.Td>{f.titulo}</Table.Td>
                        <Table.Td>{f.clave ?? '—'}</Table.Td>
                        <Table.Td>{ETIQUETA_TIPO[f.tipo]}</Table.Td>
                        <Table.Td>{f.estado === 'incluida' ? 'Oculta en Moodle' : TEXTO_FUERA[f.estado]}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </ScrollArea>
            </Stack>
          )}
        </Stack>
      )}
    </Panel>
  );
}
