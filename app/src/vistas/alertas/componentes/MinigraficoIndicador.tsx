import { Text } from '@mantine/core';
import { useMemo } from 'react';

import type { Catalogo } from '../../../datos/consultas/catalogo';
import { useIndicadores } from '../../../datos/consultas';
import { GraficoBase } from '../../../ui';
import type { ColumnaEquivalente, FilaEquivalente } from '../../../ui';
import { ConConsulta } from '../../_lectura/ConConsulta';
import { diaMes } from '../../_lectura/fechas';
import { comisionesDelAmbito } from '../contexto/ambitos';
import { definicionDeTipo } from '../contexto/tipos';
import { construirSerie } from '../datos/serie';
import type { DatosMinigrafico } from '../datos/serie';
import type { AlertaGestion } from '../datos/tipos';

function opcionDe(datos: Extract<DatosMinigrafico, { tipo: 'serie' }>, titulo: string) {
  const escala = datos.unidad === 'fraccion' ? 100 : 1;
  const sufijo = datos.unidad === 'fraccion' ? ' %' : ' d';
  const redondear = (v: number | null): number | null => (v === null ? null : Math.round(v * escala * 10) / 10);
  const etiquetas = datos.fechas.map(diaMes);
  const lineas: Record<string, unknown>[] = datos.series.map((serie, indice) => {
    const porFecha = new Map(serie.puntos.map((p) => [p.fecha, p.valor]));
    const marcas: Record<string, unknown>[] = [];
    if (indice === 0) {
      if (datos.umbral !== null) marcas.push({ yAxis: redondear(datos.umbral), name: 'Umbral', label: { formatter: 'Umbral' } });
      if (datos.apertura !== null) marcas.push({ xAxis: diaMes(datos.apertura), name: 'Apertura', label: { formatter: 'Apertura' } });
    }
    return {
      type: 'line',
      name: serie.nombre,
      data: datos.fechas.map((f) => redondear(porFecha.get(f) ?? null)),
      connectNulls: false,
      showSymbol: true,
      ...(marcas.length > 0 ? { markLine: { symbol: 'none', silent: true, data: marcas } } : {}),
    };
  });
  return {
    title: { text: titulo, show: false },
    tooltip: { trigger: 'axis' },
    ...(datos.series.length > 1 ? { legend: { type: 'scroll', bottom: 0 } } : {}),
    grid: { left: 44, right: 16, top: 16, bottom: datos.series.length > 1 ? 40 : 24 },
    xAxis: { type: 'category', data: etiquetas },
    yAxis: { type: 'value', axisLabel: { formatter: `{value}${sufijo}` } },
    series: lineas,
  };
}

function tablaDe(datos: Extract<DatosMinigrafico, { tipo: 'serie' }>) {
  const escala = datos.unidad === 'fraccion' ? 100 : 1;
  const sufijo = datos.unidad === 'fraccion' ? ' %' : ' d';
  const columnas: ColumnaEquivalente[] = [
    { id: 'fecha', titulo: 'Fecha' },
    ...datos.series.map((s, i) => ({
      id: `s${String(i)}`,
      titulo: s.nombre,
      formato: (v: string | number | null) => (v === null ? '—' : `${String(v)}${sufijo}`),
    })),
  ];
  const filas: FilaEquivalente[] = datos.fechas.map((fecha) => {
    const fila: FilaEquivalente = { fecha: diaMes(fecha) };
    datos.series.forEach((s, i) => {
      const valor = s.puntos.find((p) => p.fecha === fecha)?.valor ?? null;
      fila[`s${String(i)}`] = valor === null ? null : Math.round(valor * escala * 10) / 10;
    });
    return fila;
  });
  return { columnas, filas };
}

/** Evolución del indicador que originó la alerta, con la línea de umbral y la marca de apertura. */
export function MinigraficoIndicador({ alerta, catalogo }: { alerta: AlertaGestion; catalogo: Catalogo }) {
  const comisionIds = useMemo(
    () => new Set(alerta.ambito === 'carrera' ? [] : comisionesDelAmbito(alerta.ambito, alerta.ambito_id, catalogo)),
    [alerta.ambito, alerta.ambito_id, catalogo],
  );
  const indicadores = useIndicadores({ comisionIds, desde: null, hasta: null });
  return (
    <ConConsulta consulta={indicadores} etiqueta="Cargando la evolución">
      {({ serie }) => {
        const datos = construirSerie(alerta, catalogo, serie);
        if (datos.tipo === 'sin_serie') {
          return (
            <Text size="sm" c="dimmed">
              {datos.motivo}
            </Text>
          );
        }
        if (datos.tipo === 'corta') {
          return (
            <Text size="sm" c="dimmed">
              Todavía no hay suficiente historia
            </Text>
          );
        }
        const titulo = `Evolución: ${definicionDeTipo(alerta.tipo)?.indicador ?? alerta.tipo}`;
        return <GraficoBase titulo={titulo} descripcion="Últimas 10 semanas, con el umbral y el punto de apertura." opcion={opcionDe(datos, titulo)} tabla={tablaDe(datos)} alto={200} />;
      }}
    </ConConsulta>
  );
}
