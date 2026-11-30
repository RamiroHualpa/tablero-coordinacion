import { Group, NativeSelect, Paper, Switch } from '@mantine/core';

import { claveDeColumnaOrden } from '../pivot/calcular';
import type { ResultadoPivot } from '../pivot/calcular';
import type { ConfigPivot } from '../pivot/config';

export interface PropsOpcionesDeTabla {
  config: ConfigPivot;
  resultado: ResultadoPivot | null;
  alCambiar: (config: ConfigPivot) => void;
}

const SEP = '\u0002';

/** Totales, subtotales, color condicional, decimales, formato de porcentaje y orden. */
export function OpcionesDeTabla({ config, resultado, alCambiar }: PropsOpcionesDeTabla) {
  const { orden, totales, color, opciones } = config;
  const columnas = resultado?.columnas ?? [];
  const valorColumna = `${orden.columna ?? ''}${SEP}${String(orden.medida)}`;
  return (
    <Paper withBorder p="sm" component="section" aria-label="Opciones de la tabla">
      <Group align="flex-end" gap="md" wrap="wrap">
        <Switch
          label="Totales"
          checked={totales.totales}
          onChange={(e) => {
            alCambiar({ ...config, totales: { ...totales, totales: e.currentTarget.checked } });
          }}
        />
        <Switch
          label="Subtotales"
          checked={totales.subtotales}
          disabled={config.filas.length < 2}
          onChange={(e) => {
            alCambiar({ ...config, totales: { ...totales, subtotales: e.currentTarget.checked } });
          }}
        />
        <Switch
          label="Color condicional"
          checked={color.activo}
          onChange={(e) => {
            alCambiar({ ...config, color: { ...color, activo: e.currentTarget.checked } });
          }}
        />
        {color.activo && config.medidas.length > 1 && (
          <NativeSelect
            label="Colorear la medida"
            size="xs"
            data={(resultado?.medidas ?? []).map((m, i) => ({ value: String(i), label: m.etiqueta }))}
            value={String(Math.min(color.medida, config.medidas.length - 1))}
            onChange={(e) => {
              alCambiar({ ...config, color: { ...color, medida: Number(e.currentTarget.value) } });
            }}
          />
        )}
        <NativeSelect
          label="Decimales"
          size="xs"
          data={['0', '1', '2', '3', '4']}
          value={String(opciones.decimales)}
          onChange={(e) => {
            alCambiar({ ...config, opciones: { ...opciones, decimales: Number(e.currentTarget.value) } });
          }}
        />
        <NativeSelect
          label="Porcentajes como"
          size="xs"
          data={[
            { value: '0-100', label: '0 a 100 (45,2 %)' },
            { value: '0-1', label: '0 a 1 (0,45)' },
          ]}
          value={opciones.porcentaje}
          onChange={(e) => {
            alCambiar({ ...config, opciones: { ...opciones, porcentaje: e.currentTarget.value as '0-100' | '0-1' } });
          }}
        />
        <NativeSelect
          label="Ordenar por"
          size="xs"
          data={[
            { value: 'etiqueta', label: 'Etiqueta (alfabético)' },
            { value: 'valor', label: 'Valor de una columna' },
          ]}
          value={orden.por}
          onChange={(e) => {
            alCambiar({ ...config, orden: { ...orden, por: e.currentTarget.value as 'etiqueta' | 'valor' } });
          }}
        />
        {orden.por === 'valor' && (
          <>
            <NativeSelect
              label="Columna del orden"
              size="xs"
              data={columnas.map((c) => ({
                value: `${claveDeColumnaOrden(c) ?? ''}${SEP}${String(c.medida)}`,
                label: `${c.total ? 'Total' : c.ruta.join(' · ') || 'Todas las filas'} — ${resultado?.medidas[c.medida]?.etiqueta ?? ''}`,
              }))}
              value={valorColumna}
              onChange={(e) => {
                const [clave = '', medida = '0'] = e.currentTarget.value.split(SEP);
                alCambiar({ ...config, orden: { ...orden, columna: clave === '' ? null : clave, medida: Number(medida) } });
              }}
            />
            <NativeSelect
              label="Dirección"
              size="xs"
              data={[
                { value: 'asc', label: 'De menor a mayor' },
                { value: 'desc', label: 'De mayor a menor' },
              ]}
              value={orden.direccion}
              onChange={(e) => {
                alCambiar({ ...config, orden: { ...orden, direccion: e.currentTarget.value as 'asc' | 'desc' } });
              }}
            />
          </>
        )}
      </Group>
    </Paper>
  );
}
