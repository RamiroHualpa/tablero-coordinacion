import { Alert, Button, Collapse, Group, MultiSelect, SimpleGrid, Stack, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useState } from 'react';

import { ETIQUETA_FILTRO } from './resolver';
import { CLAVES_MULTIPLES } from './tipos';
import type { ClaveMultiple } from './tipos';
import { useFiltros } from './useFiltros';

const MARCADORES: Record<ClaveMultiple, string> = {
  carrera: 'Todas',
  campus: 'Todos',
  periodo: 'Todos',
  materia: 'Todas',
  comision: 'Todas',
  docente: 'Todos',
  tipo: 'Todos',
};

/** Filtros globales del encabezado. En pantallas angostas (< 768 px) se abren en un panel desplegable. */
export function FiltrosGlobales() {
  const { valores, opciones, descartados, set, limpiar, listo } = useFiltros();
  const esEscritorio = useMediaQuery('(min-width: 768px)');
  const [abierto, setAbierto] = useState(false);
  const activos =
    CLAVES_MULTIPLES.filter((c) => valores[c].length > 0).length +
    (valores.desde === null ? 0 : 1) +
    (valores.hasta === null ? 0 : 1);

  const cuerpo = (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="xs">
        {CLAVES_MULTIPLES.map((clave) => (
          <MultiSelect
            key={clave}
            size="xs"
            label={ETIQUETA_FILTRO[clave]}
            placeholder={valores[clave].length === 0 ? MARCADORES[clave] : undefined}
            data={opciones[clave].map((o) => ({ value: o.valor, label: o.etiqueta }))}
            value={valores[clave]}
            onChange={(nuevos) => {
              set({ [clave]: nuevos });
            }}
            searchable
            clearable
            disabled={!listo}
            nothingFoundMessage="Sin opciones"
            comboboxProps={{ withinPortal: true }}
          />
        ))}
        <TextInput
          size="xs"
          type="date"
          label={ETIQUETA_FILTRO.desde}
          value={valores.desde ?? ''}
          onChange={(e) => {
            set({ desde: e.currentTarget.value === '' ? null : e.currentTarget.value });
          }}
        />
        <TextInput
          size="xs"
          type="date"
          label={ETIQUETA_FILTRO.hasta}
          value={valores.hasta ?? ''}
          onChange={(e) => {
            set({ hasta: e.currentTarget.value === '' ? null : e.currentTarget.value });
          }}
        />
      </SimpleGrid>
      {descartados.length > 0 && (
        <Alert color="yellow" variant="light" role="status" title="Se ignoraron algunos filtros">
          {descartados.length === 1 ? 'Un valor del enlace' : `${String(descartados.length)} valores del enlace`} no existe en el
          catálogo o está fuera de tu alcance. Los demás filtros siguen aplicados.
        </Alert>
      )}
    </Stack>
  );

  if (esEscritorio) {
    return (
      <Stack gap="xs" aria-label="Filtros globales" role="group">
        {cuerpo}
        {activos > 0 && (
          <Group>
            <Button size="compact-xs" variant="subtle" onClick={limpiar}>
              Limpiar filtros
            </Button>
          </Group>
        )}
      </Stack>
    );
  }
  return (
    <Stack gap="xs" aria-label="Filtros globales" role="group">
      <Group>
        <Button
          size="xs"
          variant="light"
          aria-expanded={abierto}
          aria-controls="panel-filtros"
          onClick={() => {
            setAbierto((a) => !a);
          }}
        >
          {abierto ? 'Ocultar filtros' : `Filtros${activos > 0 ? ` (${String(activos)})` : ''}`}
        </Button>
        {activos > 0 && (
          <Button size="compact-xs" variant="subtle" onClick={limpiar}>
            Limpiar filtros
          </Button>
        )}
      </Group>
      <Collapse expanded={abierto} id="panel-filtros">
        {cuerpo}
      </Collapse>
    </Stack>
  );
}
