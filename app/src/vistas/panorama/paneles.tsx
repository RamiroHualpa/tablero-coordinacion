import { Anchor, Badge, Button, Group, List, ScrollArea, SimpleGrid, Stack, Table, Text } from '@mantine/core';
import { Link } from 'react-router-dom';

import type { Catalogo } from '../../datos/consultas';
import type { Alerta } from '../../datos/tipos';
import { marcaDeNivel } from '../../nucleo/tema';
import {
  ChipFrescura,
  EstadoVacio,
  formatearCorte,
  formatearEntero,
  formatearPorcentaje,
  GraficoBase,
  MapaDeCalor,
  TarjetaKpi,
} from '../../ui';
import type { ModificadoresClic } from '../../ui';
import { claveCelda } from '../../ui';
import { diaMes } from '../_lectura/fechas';
import { Panel } from '../_lectura/Panel';
import { ETIQUETA_MEDIDA, etiquetaTipoAlerta, nivelCorreccion, nivelDesercion, nivelEntregas, textoMedidaAlerta } from './logica';
import type { MapaPanorama, MedidaPanorama, PuntoSemanal, ResumenKpis } from './logica';

const numeroDecimal = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });

/** Los siete KPI del panorama: recuentos sumados de los últimos indicadores de las comisiones elegidas. */
export function PanelKpis({ resumen, totalComisiones }: { resumen: ResumenKpis; totalComisiones: number }) {
  const { matriculados } = resumen;
  const sobreMatriculados = (n: number): string => (matriculados > 0 ? formatearPorcentaje(n / matriculados) : '—');
  const hayDatos = resumen.conDatos > 0;
  const mostrar = (n: number): string => (hayDatos ? formatearEntero(n) : '—');
  const nivelDeserc = nivelDesercion(resumen.tasaDesercion);
  const nivelEntr = nivelEntregas(resumen.entregasAlDia);
  const nivelCorr = nivelCorreccion(resumen.esperaMaxDias);
  return (
    <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm" aria-label="Indicadores principales" role="group">
      <TarjetaKpi
        titulo="Matriculados"
        valor={mostrar(matriculados)}
        detalle={`${String(resumen.conDatos)} de ${String(totalComisiones)} comisiones con datos`}
      />
      <TarjetaKpi titulo="Activos" valor={mostrar(resumen.activos)} detalle={`${sobreMatriculados(resumen.activos)} de los matriculados`} />
      <TarjetaKpi titulo="En riesgo" valor={mostrar(resumen.enRiesgo)} detalle={`${sobreMatriculados(resumen.enRiesgo)} de los matriculados`} />
      <TarjetaKpi titulo="Inactivos" valor={mostrar(resumen.inactivos)} detalle={`${sobreMatriculados(resumen.inactivos)} de los matriculados`} />
      <TarjetaKpi
        titulo="Tasa de deserción"
        valor={formatearPorcentaje(resumen.tasaDesercion)}
        detalle={
          resumen.baseInicial > 0
            ? `${String(resumen.desertores)} de ${String(resumen.baseInicial)} de la base inicial${resumen.baseTardia ? ' · medida desde la primera carga' : ''}`
            : 'Sin base de deserción'
        }
        {...(nivelDeserc === null ? {} : { nivel: nivelDeserc })}
      />
      <TarjetaKpi
        titulo="Entregas al día"
        valor={formatearPorcentaje(resumen.entregasAlDia)}
        detalle={
          resumen.entregasEsperadas > 0
            ? `${formatearEntero(resumen.entregasHechas)} de ${formatearEntero(resumen.entregasEsperadas)} entregas esperadas`
            : 'Sin actividades vencidas'
        }
        {...(nivelEntr === null ? {} : { nivel: nivelEntr })}
      />
      <TarjetaKpi
        titulo="Corrección pendiente"
        valor={mostrar(resumen.correccionPendiente)}
        detalle={
          resumen.esperaMaxDias === null
            ? 'Sin entregas por corregir'
            : `Espera máxima: ${numeroDecimal.format(resumen.esperaMaxDias)} días`
        }
        {...(nivelCorr === null ? {} : { nivel: nivelCorr })}
      />
    </SimpleGrid>
  );
}

interface PropsPanelMapa {
  medida: MedidaPanorama;
  mapa: MapaPanorama;
  seleccionComision: readonly string[];
  alElegirComision: (comisionId: string, mod: ModificadoresClic) => void;
  catalogo: Catalogo;
  enlace: (ruta: string) => string;
}

/** Mapa de calor materia × comisión con la marca de nivel en cada celda y el acceso a la comisión elegida. */
export function PanelMapa({ medida, mapa, seleccionComision, alElegirComision, catalogo, enlace }: PropsPanelMapa) {
  const posiciones = seleccionComision.flatMap((id) => {
    const p = mapa.posicionDeComision.get(id);
    return p === undefined ? [] : [p];
  });
  const seleccion = {
    dictado: [...new Set(posiciones.map((p) => p.fila))],
    comision_nombre: [...new Set(posiciones.map((p) => p.columna))],
  };
  const titulo = `${ETIQUETA_MEDIDA[medida]} por materia y comisión`;
  return (
    <Panel
      titulo={titulo}
      descripcion="Hacé clic en una celda para limitar las demás secciones a esa comisión (Ctrl o Mayús para sumar). Las celdas «sin datos» no cuentan como 0 %."
    >
      <MapaDeCalor
        titulo={titulo}
        filas={mapa.filas}
        columnas={mapa.columnas}
        celdas={mapa.celdas}
        dominio={medida === 'desercion' ? [0, 25] : [0, 100]}
        formato={(n) => formatearPorcentaje(n, { escala: 'porcentaje' })}
        dimensionFila="dictado"
        dimensionColumna="comision_nombre"
        seleccion={seleccion}
        alClicCelda={(filaId, columnaId, mod) => {
          const id = mapa.comisionDeCelda.get(claveCelda(filaId, columnaId));
          if (id !== undefined) alElegirComision(id, mod);
        }}
      />
      {seleccionComision.length > 0 && (
        <Group gap="xs" aria-label="Abrir la comisión elegida">
          {seleccionComision.map((id) => {
            const completa = catalogo.completaPorComisionId.get(id);
            if (completa === undefined) return null;
            const nombre = `${completa.materia.codigo} · ${completa.comision.nombre}`;
            return (
              <Button key={id} component={Link} to={enlace(`/comision/${id}`)} size="compact-sm" variant="light">
                {`Abrir comisión ${nombre}`}
              </Button>
            );
          })}
        </Group>
      )}
    </Panel>
  );
}

/** Tendencia semanal de la medida elegida (con tabla equivalente). */
export function PanelTendencia({
  medida,
  puntos,
  acotada,
}: {
  medida: MedidaPanorama;
  puntos: readonly PuntoSemanal[];
  acotada: boolean;
}) {
  const titulo = `Tendencia semanal: ${ETIQUETA_MEDIDA[medida].toLowerCase()}`;
  if (puntos.length === 0) {
    return (
      <Panel titulo={titulo}>
        <EstadoVacio titulo="Todavía no hay cortes para mostrar" descripcion="La tendencia aparece cuando se carga el primer corte de las comisiones elegidas." />
      </Panel>
    );
  }
  const etiquetas = puntos.map((p) => `Sem. ${diaMes(p.semana)}`);
  return (
    <Panel titulo={titulo}>
      <GraficoBase
        titulo={titulo}
        descripcion={`Suma de los recuentos de ${acotada ? 'las comisiones elegidas' : 'las comisiones filtradas'}. Una comisión que no cargó esa semana conserva su último valor.`}
        opcion={{
          tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => (typeof v === 'number' ? `${numeroDecimal.format(v)} %` : '—') },
          grid: { left: 48, right: 16, top: 16, bottom: 32 },
          xAxis: { type: 'category', data: etiquetas },
          yAxis: { type: 'value', min: 0, axisLabel: { formatter: '{value} %' } },
          series: [
            {
              type: 'line',
              name: ETIQUETA_MEDIDA[medida],
              data: puntos.map((p) => p.valor),
              symbolSize: 8,
              connectNulls: false,
            },
          ],
        }}
        tabla={{
          columnas: [
            { id: 'semana', titulo: 'Semana' },
            { id: 'valor', titulo: ETIQUETA_MEDIDA[medida], formato: (v) => (typeof v === 'number' ? formatearPorcentaje(v, { escala: 'porcentaje' }) : '—') },
            { id: 'comisiones', titulo: 'Comisiones con datos' },
          ],
          filas: puntos.map((p, i) => ({ semana: etiquetas[i] ?? p.semana, valor: p.valor, comisiones: p.comisiones })),
        }}
      />
    </Panel>
  );
}

interface PropsPanelAlertas {
  alertas: readonly Alerta[];
  catalogo: Catalogo;
  enlace: (ruta: string) => string;
  acotada: boolean;
}

function ambitoDe(alerta: Alerta, catalogo: Catalogo): { texto: string; ruta: string | null } {
  if (alerta.ambito === 'comision') {
    const c = catalogo.completaPorComisionId.get(alerta.ambito_id);
    return {
      texto: c === undefined ? 'Comisión' : `${c.materia.codigo} · ${c.comision.nombre}`,
      ruta: `/comision/${alerta.ambito_id}`,
    };
  }
  if (alerta.ambito === 'dictado') {
    const d = catalogo.dictadoPorId.get(alerta.ambito_id);
    const materia = d === undefined ? undefined : catalogo.materiaPorId.get(d.materia_id);
    const periodo = d === undefined ? undefined : catalogo.periodoPorId.get(d.periodo_id);
    return {
      texto: materia === undefined ? 'Materia' : `${materia.codigo} · todas las comisiones${periodo === undefined ? '' : ` (${periodo.codigo})`}`,
      ruta: `/materia/${alerta.ambito_id}`,
    };
  }
  const carrera = catalogo.carreraPorId.get(alerta.ambito_id);
  return { texto: carrera === undefined ? 'Carrera' : `${carrera.nombre} (toda la carrera)`, ruta: null };
}

/** Alertas abiertas o en revisión, en solo lectura (la gestión es de otra vista). */
export function PanelAlertas({ alertas, catalogo, enlace, acotada }: PropsPanelAlertas) {
  return (
    <Panel
      titulo="Alertas abiertas"
      descripcion={acotada ? 'Limitadas a las comisiones elegidas en el mapa.' : 'Críticas primero; después, las más nuevas.'}
    >
      {alertas.length === 0 ? (
        <EstadoVacio
          titulo="No hay alertas abiertas"
          descripcion={acotada ? 'Las comisiones elegidas no tienen alertas abiertas.' : 'Ninguna comisión dentro de los filtros tiene alertas abiertas o en revisión.'}
        />
      ) : (
        <ScrollArea type="auto">
          <Table aria-label="Alertas abiertas" striped withRowBorders miw={720}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th scope="col">Nivel</Table.Th>
                <Table.Th scope="col">Tipo</Table.Th>
                <Table.Th scope="col">Ámbito</Table.Th>
                <Table.Th scope="col">Valor</Table.Th>
                <Table.Th scope="col">Umbral</Table.Th>
                <Table.Th scope="col">Estado</Table.Th>
                <Table.Th scope="col">Abierta</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {alertas.map((a) => {
                const marca = marcaDeNivel(a.nivel);
                const ambito = ambitoDe(a, catalogo);
                return (
                  <Table.Tr key={a.id}>
                    <Table.Td>
                      <Text size="sm" fw={600}>
                        <span aria-hidden="true">{marca.simbolo} </span>
                        {marca.texto}
                      </Text>
                    </Table.Td>
                    <Table.Td>{etiquetaTipoAlerta(a.tipo)}</Table.Td>
                    <Table.Td>
                      {ambito.ruta === null ? (
                        ambito.texto
                      ) : (
                        <Anchor component={Link} to={enlace(ambito.ruta)} size="sm">
                          {ambito.texto}
                        </Anchor>
                      )}
                    </Table.Td>
                    <Table.Td>{textoMedidaAlerta(a.tipo, a.valor)}</Table.Td>
                    <Table.Td>{textoMedidaAlerta(a.tipo, a.umbral)}</Table.Td>
                    <Table.Td>
                      {a.estado === 'en_revision' ? <Badge variant="light">En revisión</Badge> : <Badge variant="outline">Abierta</Badge>}
                    </Table.Td>
                    <Table.Td>{formatearCorte(a.abierta_en)}</Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      )}
    </Panel>
  );
}

interface PropsPanelFrescura {
  ultimoCorte: string | null;
  desactualizadas: readonly { comisionId: string; nombre: string; ultimoCorte: string | null }[];
  umbralDias: number;
}

/** Estado de frescura de los datos: último corte y comisiones sin datos recientes. */
export function PanelFrescura({ ultimoCorte, desactualizadas, umbralDias }: PropsPanelFrescura) {
  return (
    <Panel titulo="Frescura de los datos">
      <Stack gap="xs" align="flex-start">
        <ChipFrescura
          ultimoCorte={ultimoCorte}
          desactualizadas={desactualizadas.map((d) => ({ nombre: d.nombre, ultimoCorte: d.ultimoCorte }))}
          umbralDias={umbralDias}
        />
        {desactualizadas.length === 0 ? (
          <Text size="sm">{`Todas las comisiones tienen un corte de los últimos ${String(umbralDias)} días.`}</Text>
        ) : (
          <List size="sm" aria-label="Comisiones sin datos recientes">
            {desactualizadas.map((d) => (
              <List.Item key={d.comisionId}>
                {d.ultimoCorte === null ? `${d.nombre}: sin cortes cargados` : `${d.nombre}: último corte ${formatearCorte(d.ultimoCorte)}`}
              </List.Item>
            ))}
          </List>
        )}
      </Stack>
    </Panel>
  );
}
