import { Badge, Button, Group, List, Pagination, ScrollArea, Select, Stack, Table, Text } from '@mantine/core';
import { Fragment, useState } from 'react';

import type { Catalogo } from '../../datos/consultas';
import { SNAPSHOTS_POR_PAGINA } from '../../datos/consultas';
import type { Snapshot } from '../../datos/tipos';
import type { ModificadoresClic } from '../../ui';
import { EstadoVacio, formatearCorte, formatearEntero, formatearFechaHora, MapaDeCalor } from '../../ui';
import { Panel } from '../_lectura/Panel';
import { erroresDeCarga, resumenDeCarga } from './logica';
import type { CoberturaCargas } from './logica';

const MODO: Record<Snapshot['modo'], string> = { tutor: 'Tutor', materia: 'Materia', coordinacion: 'Coordinación' };

export type FiltroEstado = 'todos' | 'aplicado' | 'rechazado';

interface PropsHistorial {
  filas: readonly Snapshot[];
  total: number;
  pagina: number;
  alCambiarPagina: (pagina: number) => void;
  estado: FiltroEstado;
  alCambiarEstado: (estado: FiltroEstado) => void;
  catalogo: Catalogo;
  nombreDe: (userId: string | null) => string;
  /** Descripción de los filtros que acotan el historial (rango de fechas, comisión y semana elegidas). */
  acotado: string | null;
  cargando: boolean;
}

function ErroresDeLaCarga({ snapshot }: { snapshot: Snapshot }) {
  const errores = erroresDeCarga(snapshot.errores);
  if (errores.length === 0) return <Text size="sm">La carga fue rechazada y no guardó el detalle de los errores.</Text>;
  return (
    <List spacing="xs" size="sm" aria-label="Errores de validación">
      {errores.map((e, i) => (
        <List.Item key={`${e.codigo}-${String(i)}`}>
          <Text component="span" fw={600}>
            {e.codigo}
          </Text>
          {`: ${e.significado}`}
          {e.ruta !== null && <Text component="span" c="dimmed">{` (en ${e.ruta})`}</Text>}
          {e.detalles.length > 0 && (
            <List size="xs" withPadding>
              {e.detalles.map((d) => (
                <List.Item key={d}>{d}</List.Item>
              ))}
            </List>
          )}
        </List.Item>
      ))}
    </List>
  );
}

/** Historial de snapshots paginado de a 50, con los errores de validación de las cargas rechazadas. */
export function PanelHistorial({
  filas,
  total,
  pagina,
  alCambiarPagina,
  estado,
  alCambiarEstado,
  catalogo,
  nombreDe,
  acotado,
  cargando,
}: PropsHistorial) {
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  const paginas = Math.max(1, Math.ceil(total / SNAPSHOTS_POR_PAGINA));
  const alternar = (id: string) => {
    setAbiertas((previas) => {
      const nuevas = new Set(previas);
      if (nuevas.has(id)) nuevas.delete(id);
      else nuevas.add(id);
      return nuevas;
    });
  };
  return (
    <Panel
      titulo="Historial de cargas"
      descripcion="Por fecha de carga, de la más reciente a la más antigua. El nombre de quien subió la carga es solo un dato de trazabilidad."
      acciones={
        <Group gap="md" align="flex-end">
          <Select
            label="Estado de la carga"
            size="xs"
            allowDeselect={false}
            value={estado}
            onChange={(v) => {
              if (v === 'todos' || v === 'aplicado' || v === 'rechazado') alCambiarEstado(v);
            }}
            data={[
              { value: 'todos', label: 'Todas' },
              { value: 'aplicado', label: 'Aplicadas' },
              { value: 'rechazado', label: 'Rechazadas' },
            ]}
            style={{ width: 160 }}
          />
          {acotado !== null && <Text size="sm">{`Acotado a ${acotado}`}</Text>}
        </Group>
      }
    >
      {cargando && filas.length === 0 ? null : filas.length === 0 ? (
        <EstadoVacio
          titulo="No hay cargas para mostrar"
          descripcion="Ningún snapshot cumple los filtros elegidos."
          causas={['Probá otro estado o quitá la selección de la matriz de cobertura.']}
        />
      ) : (
        <Stack gap="sm">
          <Group gap="sm">
            <Text size="sm" aria-live="polite">{`${formatearEntero(total)} ${total === 1 ? 'carga' : 'cargas'} · página ${String(pagina + 1)} de ${String(paginas)}`}</Text>
            {cargando && (
              <Text size="xs" c="dimmed">
                Actualizando…
              </Text>
            )}
          </Group>
          <ScrollArea type="auto">
            <Table aria-label="Historial de cargas" striped miw={900}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th scope="col">Corte</Table.Th>
                  <Table.Th scope="col">Comisión</Table.Th>
                  <Table.Th scope="col">Modo</Table.Th>
                  <Table.Th scope="col">Herramienta</Table.Th>
                  <Table.Th scope="col">Contrato</Table.Th>
                  <Table.Th scope="col">Estado</Table.Th>
                  <Table.Th scope="col">Resumen</Table.Th>
                  <Table.Th scope="col">Subida</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {filas.map((s) => {
                  const completa = catalogo.completaPorComisionId.get(s.comision_id);
                  const rechazada = s.estado === 'rechazado';
                  const abierta = abiertas.has(s.id);
                  return (
                    <Fragment key={s.id}>
                      <Table.Tr>
                        <Table.Td>{formatearFechaHora(s.fecha_corte)}</Table.Td>
                        <Table.Td>{completa === undefined ? '—' : `${completa.materia.codigo} · ${completa.comision.nombre}`}</Table.Td>
                        <Table.Td>{MODO[s.modo]}</Table.Td>
                        <Table.Td>{s.herramienta}</Table.Td>
                        <Table.Td>{s.version_contrato}</Table.Td>
                        <Table.Td>
                          {rechazada ? (
                            <Group gap="xs" wrap="nowrap">
                              <Badge color="red" variant="light">
                                ■ Rechazada
                              </Badge>
                              <Button
                                size="compact-xs"
                                variant="subtle"
                                aria-expanded={abierta}
                                aria-controls={`errores-${s.id}`}
                                onClick={() => {
                                  alternar(s.id);
                                }}
                              >
                                {abierta ? 'Ocultar errores' : 'Ver errores'}
                              </Button>
                            </Group>
                          ) : (
                            <Badge color="teal" variant="light">
                              ✓ Aplicada
                            </Badge>
                          )}
                        </Table.Td>
                        <Table.Td>{resumenDeCarga(s)}</Table.Td>
                        <Table.Td>{`${formatearFechaHora(s.subido_en)} · ${s.subido_por === null ? '—' : nombreDe(s.subido_por)}`}</Table.Td>
                      </Table.Tr>
                      {rechazada && abierta && (
                        <Table.Tr id={`errores-${s.id}`}>
                          <Table.Td colSpan={8}>
                            <ErroresDeLaCarga snapshot={s} />
                          </Table.Td>
                        </Table.Tr>
                      )}
                    </Fragment>
                  );
                })}
              </Table.Tbody>
            </Table>
          </ScrollArea>
          {paginas > 1 && (
            <Pagination
              total={paginas}
              value={pagina + 1}
              onChange={(p) => {
                alCambiarPagina(p - 1);
              }}
              getControlProps={(control) => ({ 'aria-label': { first: 'Primera página', previous: 'Página anterior', next: 'Página siguiente', last: 'Última página' }[control] })}
              getItemProps={(p) => ({ 'aria-label': `Página ${String(p)}` })}
            />
          )}
        </Stack>
      )}
    </Panel>
  );
}

interface PropsCobertura {
  cobertura: CoberturaCargas;
  seleccion: Readonly<Record<string, readonly string[]>>;
  alElegirCelda: (comisionId: string, semana: string, mod: ModificadoresClic) => void;
}

/** Matriz de cobertura comisión × semana: cuántos cortes aplicados hubo en cada semana. */
export function PanelCobertura({ cobertura, seleccion, alElegirCelda }: PropsCobertura) {
  return (
    <Panel
      titulo="Cobertura por comisión y semana"
      descripcion="Cantidad de cortes aplicados en cada semana. Hacé clic en una celda para ver solo esas cargas en el historial (Ctrl o Mayús para sumar)."
    >
      {cobertura.filas.length === 0 ? (
        <EstadoVacio titulo="No hay comisiones para mostrar" descripcion="Ninguna comisión cumple los filtros elegidos." />
      ) : (
        <Stack gap="sm">
          <MapaDeCalor
            escala="neutra"
            titulo="Cortes aplicados por comisión y semana"
            filas={cobertura.filas}
            columnas={cobertura.columnas}
            celdas={cobertura.celdas}
            dominio={[0, Math.max(1, cobertura.maximo)]}
            formato={(n) => String(n)}
            dimensionFila="comision"
            dimensionColumna="semana"
            seleccion={seleccion}
            alClicCelda={alElegirCelda}
            sinDato="fuera del periodo"
          />
          {cobertura.desactualizadas.length > 0 && (
            <Stack gap={4}>
              <Text fw={600} size="sm">{`Comisiones desactualizadas (${String(cobertura.desactualizadas.length)})`}</Text>
              <List size="sm" aria-label="Comisiones desactualizadas">
                {cobertura.desactualizadas.map((d) => (
                  <List.Item key={d.comisionId}>
                    {d.ultimoCorte === null ? `${d.nombre}: sin cortes aplicados` : `${d.nombre}: último corte ${formatearCorte(d.ultimoCorte)}`}
                  </List.Item>
                ))}
              </List>
            </Stack>
          )}
        </Stack>
      )}
    </Panel>
  );
}
