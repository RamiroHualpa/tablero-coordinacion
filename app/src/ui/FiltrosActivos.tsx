import { Badge, Button, CloseButton, Group, Stack, Text } from '@mantine/core';

import { EstadoVacio } from './Estados';

export interface ChipFiltro {
  clave: string;
  /** Nombre del filtro o de la dimensión, por ejemplo «Carrera». */
  etiqueta: string;
  valor: string;
  tipo: 'filtro' | 'seleccion';
}

export interface PropsFiltrosActivos {
  filtros: readonly ChipFiltro[];
  selecciones: readonly ChipFiltro[];
  conteo?: { cantidad: number; etiqueta: string };
  alQuitar: (chip: ChipFiltro) => void;
  alLimpiarSeleccion?: () => void;
  alLimpiarFiltros?: () => void;
}

function Chip({ chip, alQuitar }: { chip: ChipFiltro; alQuitar: (chip: ChipFiltro) => void }) {
  return (
    <Badge
      size="lg"
      variant="light"
      tt="none"
      rightSection={
        <CloseButton
          size="xs"
          aria-label={`Quitar ${chip.etiqueta}: ${chip.valor}`}
          onClick={() => {
            alQuitar(chip);
          }}
        />
      }
    >
      {`${chip.etiqueta}: ${chip.valor}`}
    </Badge>
  );
}

/** Resumen de filtros y selecciones activas, con conteo y estado vacío cuando nada cumple. */
export function FiltrosActivos({ filtros, selecciones, conteo, alQuitar, alLimpiarSeleccion, alLimpiarFiltros }: PropsFiltrosActivos) {
  const sinResultados = conteo?.cantidad === 0;
  return (
    <Stack gap="xs" aria-label="Filtros activos" role="group">
      {(filtros.length > 0 || selecciones.length > 0 || conteo !== undefined) && (
        <Group gap="xs" wrap="wrap">
          {filtros.map((chip) => (
            <Chip key={`f-${chip.clave}-${chip.valor}`} chip={chip} alQuitar={alQuitar} />
          ))}
          {selecciones.map((chip) => (
            <Chip key={`s-${chip.clave}-${chip.valor}`} chip={chip} alQuitar={alQuitar} />
          ))}
          {selecciones.length > 0 && alLimpiarSeleccion !== undefined && (
            <Button size="compact-sm" variant="subtle" onClick={alLimpiarSeleccion}>
              Limpiar selección
            </Button>
          )}
          {conteo !== undefined && (
            <Text size="sm" c="dimmed" role="status">
              {conteo.cantidad} {conteo.etiqueta}
            </Text>
          )}
        </Group>
      )}
      {sinResultados && (
        <EstadoVacio
          titulo="Ningún resultado con estos filtros"
          descripcion="Ninguna fila cumple todas las condiciones a la vez."
          causas={[...filtros, ...selecciones].map((c) => `${c.etiqueta}: ${c.valor}`)}
          {...(alLimpiarFiltros !== undefined ? { accion: { etiqueta: 'Limpiar filtros', alClic: alLimpiarFiltros } } : {})}
        />
      )}
    </Stack>
  );
}
