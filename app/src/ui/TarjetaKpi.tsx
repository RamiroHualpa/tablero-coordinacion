import { Paper, Skeleton, Stack, Text, useComputedColorScheme } from '@mantine/core';
import type { ReactNode } from 'react';

import { coloresSemanticos, marcaDeNivel } from '../nucleo/tema';
import type { NivelValor } from '../nucleo/tema';

export interface TendenciaKpi {
  /** Texto, por ejemplo «+2,1 pp vs. semana anterior». */
  texto: string;
  direccion: 'sube' | 'baja' | 'igual';
}

export interface PropsTarjetaKpi {
  titulo: string;
  valor: ReactNode;
  detalle?: string;
  nivel?: NivelValor;
  tendencia?: TendenciaKpi;
  /** Texto accesible más largo que el título. */
  descripcion?: string;
  cargando?: boolean;
}

const FLECHAS = { sube: '▲', baja: '▼', igual: '=' } as const;
const TEXTO_DIRECCION = { sube: 'sube', baja: 'baja', igual: 'sin cambios' } as const;

/** KPI: el nivel se muestra con símbolo y texto, además del color. */
export function TarjetaKpi({ titulo, valor, detalle, nivel = 'neutro', tendencia, descripcion, cargando = false }: PropsTarjetaKpi) {
  const esquema = useComputedColorScheme('light');
  const colores = coloresSemanticos(esquema);
  const marca = marcaDeNivel(nivel);
  return (
    <Paper withBorder p="md" component="section" aria-label={titulo} title={descripcion}>
      <Stack gap={4}>
        <Text size="sm" c="dimmed">
          {titulo}
        </Text>
        {cargando ? (
          <Skeleton height={32} width="50%" role="status" aria-label="Cargando valor" />
        ) : (
          <Text fz={28} fw={700} lh={1.1}>
            {valor}
          </Text>
        )}
        {detalle !== undefined && <Text size="sm">{detalle}</Text>}
        {!cargando && nivel !== 'neutro' && (
          <Text size="sm" fw={600} style={{ color: colores[nivel] }}>
            <span aria-hidden="true">{marca.simbolo} </span>
            {marca.texto}
          </Text>
        )}
        {tendencia !== undefined && !cargando && (
          <Text size="xs" c="dimmed">
            <span aria-hidden="true">{FLECHAS[tendencia.direccion]} </span>
            {`${TEXTO_DIRECCION[tendencia.direccion]}: ${tendencia.texto}`}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}
