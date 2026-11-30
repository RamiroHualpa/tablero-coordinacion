import { Alert, Button, Group, MultiSelect, NativeSelect, Stack, Text } from '@mantine/core';
import { useMemo, useState } from 'react';

import { escalaNeutra } from '../../../nucleo/tema';
import { EstadoVacio, GraficoBase, MapaDeCalor, claveCelda } from '../../../ui';
import type { ModificadoresClic } from '../../../ui';
import { campoDe } from '../fuentes/campos';
import type { ResultadoPivot } from '../pivot/calcular';
import type { ConfigPivot, GraficoConfig } from '../pivot/config';
import { formatearValor } from '../pivot/formato';
import {
  ETIQUETA_TIPO_GRAFICO,
  LIMITE_SERIES,
  construirDatosGrafico,
  opcionBarrasOLineas,
  opcionMapaDeCalor,
  sugerirGrafico,
} from '../pivot/grafico';
import type { TipoConcreto } from '../pivot/grafico';
import { descargarBlob } from '../exportacion/descargar';

export type OrigenSeleccion = 'tabla' | 'grafico';

export interface PropsGraficoDerivado {
  resultado: ResultadoPivot;
  config: ConfigPivot;
  seleccion: Readonly<Record<string, readonly string[]>>;
  /**
   * De dónde viene la selección: si viene de la tabla, el gráfico se limita a ella; si viene del propio
   * gráfico, solo la resalta (atenúa lo demás) para que se pueda elegir otra barra.
   */
  origen: OrigenSeleccion;
  alSeleccionar: (dimensiones: readonly string[], valores: readonly string[], mod: ModificadoresClic, origen: OrigenSeleccion) => void;
  alCambiar: (grafico: GraficoConfig) => void;
  /** Líneas del pie de la imagen (filtros activos y fecha del corte). */
  pie: readonly string[];
  /** Nombre del archivo de la imagen. */
  nombreArchivo: string;
}

export function GraficoDerivado({ resultado, config, seleccion, origen, alSeleccionar, alCambiar, pie, nombreArchivo }: PropsGraficoDerivado) {
  const [descargando, setDescargando] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const filtro = origen === 'tabla' ? seleccion : null;
  const datos = useMemo(() => construirDatosGrafico(resultado, config, { filtro }), [resultado, config, filtro]);
  const formato = (v: number): string => formatearValor(v, datos.medida.formato, config.opciones);

  const hayEleccion = [...resultado.filasDim, ...resultado.columnasDim].some((d) => (seleccion[d]?.length ?? 0) > 0);
  const resaltar = origen === 'grafico' && hayEleccion;
  const elegido = (dims: readonly string[], ruta: readonly string[]): boolean =>
    dims.every((d, i) => (seleccion[d]?.length ?? 0) === 0 || (seleccion[d] ?? []).includes(ruta[i] ?? '')) && dims.some((d) => (seleccion[d]?.length ?? 0) > 0);
  const categoriasElegidas = resaltar ? datos.categorias.filter((c) => elegido(c.dims, c.ruta)).map((c) => c.etiqueta) : [];
  const seriesElegidas = resaltar ? datos.series.filter((s) => elegido(s.dims, s.ruta)).map((s) => s.etiqueta) : [];

  const titulo = `${datos.medida.etiqueta}${resultado.filasDim.length > 0 ? ` por ${resultado.filasDim.map((d) => campoDe(config.fuente, d)?.etiqueta ?? d).join(' y ').toLowerCase()}` : ''}`;
  const sugerido = sugerirGrafico(config);

  const alClic = (etiqueta: string, mod: ModificadoresClic): void => {
    const el = datos.categorias.find((c) => c.etiqueta === etiqueta);
    if (el !== undefined) alSeleccionar(el.dims, el.ruta, mod, 'grafico');
  };

  async function descargar(): Promise<void> {
    setDescargando(true);
    setFalla(null);
    try {
      const { crearPng } = await import('../exportacion/png');
      const opcion = datos.tipo === 'calor' ? opcionMapaDeCalor(datos, escalaNeutra('light')) : opcionBarrasOLineas(datos, formato);
      const blob = await crearPng(opcion, { titulo, pie });
      descargarBlob(blob, nombreArchivo);
    } catch (e) {
      setFalla(e instanceof Error ? e.message : 'No se pudo generar la imagen.');
    } finally {
      setDescargando(false);
    }
  }

  const controles = (
    <Group align="flex-end" gap="sm" wrap="wrap">
      <NativeSelect
        label="Tipo de gráfico"
        size="xs"
        data={[
          { value: 'auto', label: `Automático (${ETIQUETA_TIPO_GRAFICO[sugerido]})` },
          ...(Object.keys(ETIQUETA_TIPO_GRAFICO) as TipoConcreto[]).map((t) => ({ value: t, label: ETIQUETA_TIPO_GRAFICO[t] })),
        ]}
        value={config.grafico.tipo}
        onChange={(e) => {
          alCambiar({ ...config.grafico, tipo: e.currentTarget.value as GraficoConfig['tipo'] });
        }}
      />
      {resultado.medidas.length > 1 && (
        <NativeSelect
          label="Medida graficada"
          size="xs"
          data={resultado.medidas.map((m, i) => ({ value: String(i), label: m.etiqueta }))}
          value={String(Math.min(config.grafico.medida, resultado.medidas.length - 1))}
          onChange={(e) => {
            alCambiar({ ...config.grafico, medida: Number(e.currentTarget.value) });
          }}
        />
      )}
      {datos.todasLasSeries.length > LIMITE_SERIES && (
        <MultiSelect
          label="Series visibles"
          size="xs"
          data={datos.todasLasSeries.map((s) => s.etiqueta)}
          value={datos.series.map((s) => s.etiqueta)}
          maxValues={LIMITE_SERIES}
          searchable
         
          style={{ minWidth: 260 }}
          onChange={(valores) => {
            alCambiar({ ...config.grafico, series: valores });
          }}
        />
      )}
      <Button size="xs" variant="light" loading={descargando} disabled={datos.vacio} onClick={() => void descargar()}>
        Descargar imagen
      </Button>
    </Group>
  );

  return (
    <Stack gap="xs" component="section" aria-label="Gráfico asociado">
      {controles}
      {datos.ocultas > 0 && (
        <Alert color="yellow" role="status" py={6}>
          {`Se muestran ${String(datos.series.length)} de ${String(datos.todasLasSeries.length)} series (por orden de etiqueta): hay ${String(datos.ocultas)} series ocultas. Elegí cuáles ver en «Series visibles».`}
        </Alert>
      )}
      {falla !== null && (
        <Alert color="red" role="alert" py={6}>
          {falla}
        </Alert>
      )}
      {origen === 'tabla' && hayEleccion && (
        <Text size="xs" c="dimmed" role="status">
          El gráfico está limitado a la selección de la tabla. Quitá la selección para verlo completo.
        </Text>
      )}
      {datos.vacio ? (
        <EstadoVacio titulo="No hay datos para graficar" descripcion="La tabla no tiene valores con esta configuración o la selección dejó el gráfico vacío." />
      ) : datos.tipo === 'calor' ? (
        <MapaDeCalor
          escala="neutra"
          titulo={titulo}
          filas={datos.categorias.map((c) => ({ id: c.etiqueta, etiqueta: c.etiqueta }))}
          columnas={datos.series.map((s) => ({ id: s.etiqueta, etiqueta: s.etiqueta }))}
          celdas={Object.fromEntries(
            datos.categorias.flatMap((c, ci) =>
              datos.series.map((s) => {
                const valor = s.valores[ci] ?? null;
                return [claveCelda(c.etiqueta, s.etiqueta), { valor, ...(valor === null ? {} : { texto: formato(valor) }) }] as const;
              }),
            ),
          )}
          formato={formato}
          dimensionFila="categoria"
          dimensionColumna="serie"
          seleccion={{ categoria: categoriasElegidas, serie: seriesElegidas }}
          alClicCelda={(filaId, colId, mod) => {
            const cat = datos.categorias.find((c) => c.etiqueta === filaId);
            const serie = datos.series.find((s) => s.etiqueta === colId);
            if (cat !== undefined && serie !== undefined) {
              alSeleccionar([...cat.dims, ...serie.dims], [...cat.ruta, ...serie.ruta], mod, 'grafico');
            }
          }}
        />
      ) : (
        <GraficoBase
          titulo={titulo}
          descripcion={`${ETIQUETA_TIPO_GRAFICO[datos.tipo]}. «Ver como tabla» muestra los mismos datos.`}
          opcion={opcionBarrasOLineas(datos, formato)}
          tabla={{
            columnas: [
              { id: 'categoria', titulo: datos.transpuesto ? resultado.columnasDim.map((d) => campoDe(config.fuente, d)?.etiqueta ?? d).join(' · ') : resultado.filasDim.map((d) => campoDe(config.fuente, d)?.etiqueta ?? d).join(' · '), esDimension: true },
              ...datos.series.map((s, i) => ({ id: `s${String(i)}`, titulo: s.etiqueta, formato: (v: string | number | null) => (typeof v === 'number' ? formato(v) : '—') })),
            ],
            filas: datos.categorias.map((c, ci) => ({
              categoria: c.etiqueta,
              ...Object.fromEntries(datos.series.map((s, i) => [`s${String(i)}`, s.valores[ci] ?? null])),
            })),
          }}
          dimension="categoria"
          seleccion={categoriasElegidas}
          alAlternar={(_dimension, valor, mod) => {
            alClic(valor, mod);
          }}
          alto={340}
        />
      )}
    </Stack>
  );
}
