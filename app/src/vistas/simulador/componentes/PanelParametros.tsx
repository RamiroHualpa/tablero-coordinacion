import { Accordion, ActionIcon, Badge, Button, Group, MultiSelect, NumberInput, Stack, Switch, Text } from '@mantine/core';

import type { Cambios } from '../parametros/aplicar';
import { cambio } from '../parametros/aplicar';
import type { NoEditable, Parametro, ValorParametro } from '../parametros/extraer';

export interface PropsPanelParametros {
  parametros: readonly Parametro[];
  noEditables: readonly NoEditable[];
  cambios: Cambios;
  /** Claves de actividad que se pueden agregar a una lista. */
  claves: readonly string[];
  alCambiar: (id: string, valor: ValorParametro) => void;
  alRevertir: (id: string) => void;
  alRevertirTodo: () => void;
}

const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const mostrar = (v: ValorParametro): string => (Array.isArray(v) ? (v.length === 0 ? '(ninguna)' : v.join(', ')) : typeof v === 'boolean' ? (v ? 'sí' : 'no') : nf.format(v));

function Fila({ p, cambios, claves, alCambiar, alRevertir }: { p: Parametro; cambios: Cambios; claves: readonly string[] } & Pick<PropsPanelParametros, 'alCambiar' | 'alRevertir'>) {
  const modificado = cambio(p, cambios);
  const actual = cambios[p.id] ?? p.valor;
  const descripcion = `Vigente: ${mostrar(p.valor)}`;
  const revertir = modificado ? (
    <ActionIcon
      variant="default"
      size="lg"
      aria-label={`Revertir: ${p.etiqueta}`}
      title="Revertir al valor vigente"
      onClick={() => {
        alRevertir(p.id);
      }}
    >
      ↺
    </ActionIcon>
  ) : null;
  return (
    <Group align="flex-end" gap="xs" wrap="nowrap">
      {p.tipo === 'claves' ? (
        <MultiSelect
          style={{ flex: 1 }}
          label={p.etiqueta}
          description={descripcion}
          data={[...new Set([...claves, ...p.valor])]}
          value={Array.isArray(actual) ? actual : p.valor}
          searchable
          onChange={(v) => {
            alCambiar(p.id, v);
          }}
        />
      ) : p.tipo === 'incluida' ? (
        <Switch
          style={{ flex: 1 }}
          label={p.etiqueta}
          description={descripcion}
          checked={typeof actual === 'boolean' ? actual : p.valor}
          onChange={(e) => {
            alCambiar(p.id, e.currentTarget.checked);
          }}
        />
      ) : (
        <NumberInput
          style={{ flex: 1, maxWidth: 360 }}
          label={p.etiqueta}
          description={descripcion}
          min={p.min}
          max={p.max}
          step={p.paso}
          allowDecimal={p.paso < 1}
          decimalScale={2}
          value={typeof actual === 'number' ? actual : p.valor}
          onChange={(v) => {
            if (typeof v === 'number') alCambiar(p.id, v);
          }}
        />
      )}
      {modificado && (
        <Badge color="violet" variant="light" mb={6}>
          simulado
        </Badge>
      )}
      {revertir}
    </Group>
  );
}

/** Panel de parámetros: valor vigente y simulado de cada uno, con «Revertir» individual y «Revertir todo». */
export function PanelParametros({ parametros, noEditables, cambios, claves, alCambiar, alRevertir, alRevertirTodo }: PropsPanelParametros) {
  const grupos = new Map<string, Parametro[]>();
  for (const p of parametros) grupos.set(p.grupo, [...(grupos.get(p.grupo) ?? []), p]);
  const cantidadCambios = parametros.filter((p) => cambio(p, cambios)).length;
  const grupoActividades = [...grupos.keys()].find((g) => g.startsWith('Actividades'));

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {cantidadCambios === 0 ? 'Todavía no cambiaste nada: se muestran las reglas vigentes.' : `${String(cantidadCambios)} parámetro${cantidadCambios === 1 ? '' : 's'} simulado${cantidadCambios === 1 ? '' : 's'}.`}
        </Text>
        <Button variant="default" size="xs" disabled={cantidadCambios === 0} onClick={alRevertirTodo}>
          Revertir todo
        </Button>
      </Group>
      <Accordion multiple variant="separated" defaultValue={[...grupos.keys()].flatMap((g, i) => (g === grupoActividades ? [] : [`grupo-${String(i)}`]))}>
        {[...grupos].map(([grupo, lista], i) => (
          <Accordion.Item key={grupo} value={`grupo-${String(i)}`}>
            <Accordion.Control>
              {grupo}{' '}
              {lista.some((p) => cambio(p, cambios)) && (
                <Badge color="violet" variant="light" ml="xs">
                  simulada
                </Badge>
              )}
            </Accordion.Control>
            <Accordion.Panel>
              <Stack gap="sm">
                {lista.map((p) => (
                  <Fila key={p.id} p={p} cambios={cambios} claves={claves} alCambiar={alCambiar} alRevertir={alRevertir} />
                ))}
              </Stack>
            </Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
      {noEditables.length > 0 && (
        <Text size="sm" c="dimmed">
          No editable: {noEditables.map((n) => `«${n.operador}» en ${n.grupo}`).join('; ')}. Esas reglas se usan tal cual.
        </Text>
      )}
    </Stack>
  );
}
