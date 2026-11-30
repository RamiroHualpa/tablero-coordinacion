import { Button, Group, Paper, Text, useComputedColorScheme } from '@mantine/core';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { NOMBRE_TEMA_ECHARTS } from '../nucleo/tema';
import { aplicarSeleccion } from './graficoLogica';
import type { OpcionGrafico, TablaEquivalente } from './graficoLogica';
import { modificadoresDe } from './mapaLogica';
import type { ModificadoresClic } from './mapaLogica';

/** Parámetros del evento de clic de ECharts que usa el tablero. */
export interface ParamsClicGrafico {
  name?: unknown;
  seriesName?: string;
  data?: unknown;
  event?: { event?: { ctrlKey: boolean; shiftKey: boolean; metaKey: boolean } };
}

interface InstanciaGrafico {
  setOption: (opcion: OpcionGrafico, reemplazar?: boolean) => void;
  on: (evento: string, manejador: (params: ParamsClicGrafico) => void) => void;
  resize: () => void;
  dispose: () => void;
}

export interface PropsGraficoBase {
  titulo: string;
  descripcion?: string;
  opcion: OpcionGrafico;
  /** Tabla equivalente: se genera siempre; el padre la arma con los mismos datos. */
  tabla: TablaEquivalente;
  /** Nombre de la dimensión de selección cruzada de este gráfico (por ejemplo `comision`). */
  dimension?: string;
  seleccion?: readonly string[];
  alAlternar?: (dimension: string, valor: string, mod: ModificadoresClic) => void;
  /** Valor de selección de un clic; por omisión `String(params.name)`. Devolver `undefined` ignora el clic. */
  valorDeClic?: (params: ParamsClicGrafico) => string | undefined;
  alto?: number;
}

function formatoCelda(valor: string | number | null): string {
  return valor === null ? '—' : String(valor);
}

function TablaDelGrafico({
  titulo,
  tabla,
  dimension,
  seleccion,
  alAlternar,
}: {
  titulo: string;
  tabla: TablaEquivalente;
  dimension: string | undefined;
  alAlternar: PropsGraficoBase['alAlternar'] | undefined;
  seleccion: readonly string[];
}) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table aria-label={`${titulo}: tabla equivalente`} style={{ borderCollapse: 'collapse', width: '100%' }}>
        <caption style={{ textAlign: 'left', paddingBottom: 4 }}>Los mismos datos del gráfico</caption>
        <thead>
          <tr>
            {tabla.columnas.map((c) => (
              <th key={c.id} scope="col" style={{ textAlign: 'left', padding: '4px 8px' }}>
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tabla.filas.map((fila, indice) => (
            <tr key={indice}>
              {tabla.columnas.map((c) => {
                const valor = fila[c.id] ?? null;
                const texto = c.formato === undefined ? formatoCelda(valor) : c.formato(valor);
                const clave = valor === null ? '' : String(valor);
                const interactiva = c.esDimension === true && dimension !== undefined && alAlternar !== undefined;
                return (
                  <td key={c.id} style={{ padding: '4px 8px' }}>
                    {interactiva ? (
                      <button
                        type="button"
                        aria-pressed={seleccion.includes(clave)}
                        onClick={(evento) => {
                          alAlternar(dimension, clave, modificadoresDe(evento));
                        }}
                        style={{ cursor: 'pointer', font: 'inherit' }}
                      >
                        {texto}
                      </button>
                    ) : (
                      texto
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Envoltorio de ECharts: tema claro/oscuro, clic que alimenta la selección cruzada, atenuado de los
 * no seleccionados y «Ver como tabla» con la tabla equivalente operable con teclado.
 */
export function GraficoBase({
  titulo,
  descripcion,
  opcion,
  tabla,
  dimension,
  seleccion = [],
  alAlternar,
  valorDeClic,
  alto = 300,
}: PropsGraficoBase) {
  const esquema = useComputedColorScheme('light');
  const [modoTabla, setModoTabla] = useState(false);
  const contenedor = useRef<HTMLDivElement | null>(null);
  const instancia = useRef<InstanciaGrafico | null>(null);
  const idDescripcion = useId();

  const opcionFinal = useMemo(() => aplicarSeleccion(opcion, seleccion), [opcion, seleccion]);
  const ultima = useRef({ opcionFinal, dimension, alAlternar, valorDeClic });
  useEffect(() => {
    ultima.current = { opcionFinal, dimension, alAlternar, valorDeClic };
  });

  useEffect(() => {
    if (modoTabla) return;
    let cancelado = false;
    let observador: ResizeObserver | null = null;
    void import('./echarts').then(({ echarts }) => {
      const elemento = contenedor.current;
      if (cancelado || elemento === null) return;
      const grafico = echarts.init(elemento, NOMBRE_TEMA_ECHARTS[esquema], { renderer: 'svg' }) as unknown as InstanciaGrafico;
      instancia.current = grafico;
      grafico.setOption(ultima.current.opcionFinal, true);
      grafico.on('click', (params) => {
        const { dimension: dim, alAlternar: alternar, valorDeClic: valorDe } = ultima.current;
        if (dim === undefined || alternar === undefined) return;
        const valor = valorDe === undefined ? String(params.name) : valorDe(params);
        if (valor === undefined) return;
        const nativo = params.event?.event;
        alternar(dim, valor, nativo === undefined ? { sumar: false } : modificadoresDe(nativo));
      });
      observador = new ResizeObserver(() => {
        grafico.resize();
      });
      observador.observe(elemento);
    });
    return () => {
      cancelado = true;
      observador?.disconnect();
      instancia.current?.dispose();
      instancia.current = null;
    };
  }, [modoTabla, esquema]);

  useEffect(() => {
    instancia.current?.setOption(opcionFinal, true);
  }, [opcionFinal]);

  return (
    <Paper withBorder p="sm" component="figure" m={0} aria-label={titulo}>
      <Group justify="space-between" mb="xs">
        <Text fw={600} component="figcaption">
          {titulo}
        </Text>
        <Button
          size="compact-sm"
          variant="subtle"
          aria-pressed={modoTabla}
          onClick={() => {
            setModoTabla((previo) => !previo);
          }}
        >
          {modoTabla ? 'Ver como gráfico' : 'Ver como tabla'}
        </Button>
      </Group>
      {descripcion !== undefined && (
        <Text size="sm" c="dimmed" id={idDescripcion} mb="xs">
          {descripcion}
        </Text>
      )}
      {modoTabla ? (
        <TablaDelGrafico titulo={titulo} tabla={tabla} dimension={dimension} seleccion={seleccion} alAlternar={alAlternar} />
      ) : (
        <div
          ref={contenedor}
          role="img"
          aria-label={`${titulo}. Activá «Ver como tabla» para leer los datos.`}
          {...(descripcion === undefined ? {} : { 'aria-describedby': idDescripcion })}
          style={{ height: alto, width: '100%' }}
        />
      )}
    </Paper>
  );
}
