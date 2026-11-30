import { Group, MultiSelect, NumberInput, Paper, Stack, Text, TextInput } from '@mantine/core';

import { FiltrosActivos } from '../../../ui';
import type { ChipFiltro } from '../../../ui';
import { campoDe } from '../fuentes/campos';
import type { FuentePlana } from '../fuentes/tipos';
import { PERIODO_ACTUAL } from '../pivot/config';
import type { ConfigPivot, FiltroConfig } from '../pivot/config';
import { filtroActivo, quitarCampo } from '../pivot/operaciones';

export interface PropsPanelFiltros {
  config: ConfigPivot;
  fuente: FuentePlana | null;
  /** Código del periodo vigente, para rotular la opción relativa. */
  vigente: string | null;
  alCambiar: (config: ConfigPivot) => void;
}

function textoDeFiltro(f: FiltroConfig): string {
  if (f.tipo === 'valores') return f.valores.map((v) => (v === PERIODO_ACTUAL ? 'periodo vigente' : v)).join(', ');
  const desde = f.desde === null ? '' : `desde ${String(f.desde)}`;
  const hasta = f.hasta === null ? '' : `hasta ${String(f.hasta)}`;
  return [desde, hasta].filter((t) => t !== '').join(' ');
}

/** Editor de los filtros de la tabla y chips que los resumen (cada uno se puede quitar). */
export function PanelFiltros({ config, fuente, vigente, alCambiar }: PropsPanelFiltros) {
  const cambiar = (campo: string, nuevo: FiltroConfig): void => {
    alCambiar({ ...config, filtros: config.filtros.map((f) => (f.campo === campo ? nuevo : f)) });
  };
  const chips: ChipFiltro[] = config.filtros
    .filter(filtroActivo)
    .map((f) => ({ clave: f.campo, etiqueta: campoDe(config.fuente, f.campo)?.etiqueta ?? f.campo, valor: textoDeFiltro(f), tipo: 'filtro' as const }));

  if (config.filtros.length === 0) return null;
  return (
    <Paper withBorder p="sm" component="section" aria-label="Filtros de la tabla">
      <Stack gap="xs">
        <Text fw={600} size="sm">
          Filtros de la tabla
        </Text>
        <Group align="flex-start" gap="md">
          {config.filtros.map((f) => {
            const campo = campoDe(config.fuente, f.campo);
            const etiqueta = campo?.etiqueta ?? f.campo;
            if (f.tipo === 'valores') {
              const categorias = fuente?.categorias[f.campo] ?? [];
              const opciones = [
                ...(f.campo === 'periodo' ? [{ value: PERIODO_ACTUAL, label: `Periodo vigente (relativo${vigente === null ? '' : `: ${vigente}`})` }] : []),
                ...categorias.map((c) => ({ value: c, label: c })),
                ...f.valores.filter((v) => v !== PERIODO_ACTUAL && !categorias.includes(v)).map((v) => ({ value: v, label: v })),
              ];
              return (
                <MultiSelect
                  key={f.campo}
                  label={etiqueta}
                  data={opciones}
                  value={f.valores}
                  searchable
                  clearable
                  placeholder="Todos"
                  nothingFoundMessage="Sin coincidencias"
                  style={{ minWidth: 220 }}
                 
                  onChange={(valores) => {
                    cambiar(f.campo, { campo: f.campo, tipo: 'valores', valores });
                  }}
                />
              );
            }
            const esFecha = campo?.tipo === 'fecha';
            return (
              <Group key={f.campo} align="flex-end" gap="xs" role="group" aria-label={etiqueta}>
                {esFecha ? (
                  <>
                    <TextInput
                      type="date"
                      label={`${etiqueta}: desde`}
                      value={typeof f.desde === 'string' ? f.desde : ''}
                      onChange={(e) => {
                        cambiar(f.campo, { ...f, desde: e.currentTarget.value === '' ? null : e.currentTarget.value });
                      }}
                    />
                    <TextInput
                      type="date"
                      label={`${etiqueta}: hasta`}
                      value={typeof f.hasta === 'string' ? f.hasta : ''}
                      onChange={(e) => {
                        cambiar(f.campo, { ...f, hasta: e.currentTarget.value === '' ? null : e.currentTarget.value });
                      }}
                    />
                  </>
                ) : (
                  <>
                    <NumberInput
                      label={`${etiqueta}: desde`}
                      value={typeof f.desde === 'number' ? f.desde : ''}
                      onChange={(v) => {
                        cambiar(f.campo, { ...f, desde: typeof v === 'number' ? v : null });
                      }}
                    />
                    <NumberInput
                      label={`${etiqueta}: hasta`}
                      value={typeof f.hasta === 'number' ? f.hasta : ''}
                      onChange={(v) => {
                        cambiar(f.campo, { ...f, hasta: typeof v === 'number' ? v : null });
                      }}
                    />
                  </>
                )}
              </Group>
            );
          })}
        </Group>
        {chips.length > 0 && (
          <FiltrosActivos
            filtros={chips}
            selecciones={[]}
            alQuitar={(chip) => {
              alCambiar(quitarCampo(config, chip.clave, 'filtros'));
            }}
          />
        )}
      </Stack>
    </Paper>
  );
}
