import { Badge, List, Popover, Stack, Text, UnstyledButton } from '@mantine/core';
import { useState } from 'react';

import { desfaseZona, formatearCorte, formatearFechaHora, ZONA_HORARIA } from './formato';

export interface ComisionDesactualizada {
  nombre: string;
  ultimoCorte: string | null;
}

export interface PropsChipFrescura {
  /** Último corte (ISO) dentro de los filtros activos; `null` si no hay datos. */
  ultimoCorte: string | null;
  desactualizadas: readonly ComisionDesactualizada[];
  /** Umbral en días (7 por defecto), solo informativo. */
  umbralDias?: number;
}

/** Chip de frescura: neutro con la fecha del corte, o en aviso con las comisiones sin datos recientes. */
export function ChipFrescura({ ultimoCorte, desactualizadas, umbralDias = 7 }: PropsChipFrescura) {
  const [abierto, setAbierto] = useState(false);
  const hayAviso = desactualizadas.length > 0;
  const etiqueta = hayAviso
    ? `${String(desactualizadas.length)} ${desactualizadas.length === 1 ? 'comisión sin datos recientes' : 'comisiones sin datos recientes'}`
    : ultimoCorte === null
      ? 'Sin datos'
      : `Datos al ${formatearCorte(ultimoCorte)}`;

  const chip = (
    <Badge
      size="lg"
      variant={hayAviso ? 'filled' : 'light'}
      color={hayAviso ? 'yellow.9' : 'gray'}
      tt="none"
      style={{ cursor: hayAviso ? 'pointer' : 'default' }}
    >
      {hayAviso && <span aria-hidden="true">▲ </span>}
      {etiqueta}
    </Badge>
  );

  if (!hayAviso) {
    return (
      <span role="status" aria-label="Frescura de los datos" title={`Hora de ${ZONA_HORARIA} (${desfaseZona(ultimoCorte ?? undefined)})`}>
        {chip}
      </span>
    );
  }

  return (
    <Popover opened={abierto} onChange={setAbierto} position="bottom-end" withArrow shadow="md" transitionProps={{ duration: 0 }}>
      <Popover.Target>
        <UnstyledButton
          aria-expanded={abierto}
          aria-haspopup="dialog"
          aria-label={`${etiqueta}. Ver detalle`}
          onClick={() => {
            setAbierto((previo) => !previo);
          }}
        >
          {chip}
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs" maw={340}>
          <Text size="sm" fw={600}>
            Sin carga hace más de {umbralDias} días
          </Text>
          <List size="sm" aria-label="Comisiones desactualizadas">
            {desactualizadas.map((c) => (
              <List.Item key={c.nombre}>
                {c.nombre}: {c.ultimoCorte === null ? 'sin cortes' : `último corte ${formatearFechaHora(c.ultimoCorte)}`}
              </List.Item>
            ))}
          </List>
          <Text size="xs" c="dimmed">
            Horas en {ZONA_HORARIA} ({desfaseZona(ultimoCorte ?? undefined)}).
          </Text>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
