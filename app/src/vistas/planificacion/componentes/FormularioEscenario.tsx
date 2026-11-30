import { Alert, Button, ActionIcon, Group, MultiSelect, NumberInput, Paper, Radio, Select, SegmentedControl, Stack, Text, TextInput, Title } from '@mantine/core';
import { useId, useState } from 'react';

import { esFechaValida, MAXIMO_DE_FECHAS } from '../calculo';
import type { Escenario, Ventana } from '../calculo';
import { fechaLarga } from './formato';

export interface OpcionMateria {
  value: string;
  label: string;
}

export interface PropsFormulario {
  escenario: Escenario;
  /** Materia efectiva (el escenario puede traer `null`). */
  materia: string | null;
  materias: readonly OpcionMateria[];
  /** Claves de actividad que se pueden exigir. */
  clavesDisponibles: readonly string[];
  /** N que se muestra cuando el escenario no fija exigencia. */
  nPorOmision: number;
  alCambiar: (cambios: Partial<Escenario>) => void;
  alCopiarEnlace?: () => void;
}

const VENTANAS: { value: Ventana; label: string }[] = [
  { value: '4s', label: 'Últimas 4 semanas' },
  { value: '2s', label: 'Últimas 2 semanas' },
  { value: 'todo', label: 'Todo el periodo' },
  { value: 'manual', label: 'Manual (supuesto)' },
];

/** Formulario del escenario: materia, fechas candidatas, exigencia de TP, criterio, base y ritmo. */
export function FormularioEscenario({ escenario, materia, materias, clavesDisponibles, nPorOmision, alCambiar, alCopiarEnlace }: PropsFormulario) {
  const id = useId();
  const [nueva, setNueva] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const lleno = escenario.fechas.length >= MAXIMO_DE_FECHAS;
  const modo = escenario.exigencia?.tipo === 'claves' ? 'claves' : 'cantidad';
  const n = escenario.exigencia?.tipo === 'cantidad' ? escenario.exigencia.n : nPorOmision;

  function agregarFecha() {
    if (!esFechaValida(nueva)) {
      setAviso('Escribí una fecha válida.');
      return;
    }
    if (escenario.fechas.includes(nueva)) {
      setAviso('Esa fecha ya está en la comparación: se ignoró.');
      return;
    }
    setAviso(null);
    setNueva('');
    alCambiar({ fechas: [...escenario.fechas, nueva] });
  }

  function cambiarFecha(indice: number, valor: string) {
    if (!esFechaValida(valor)) return;
    if (escenario.fechas.some((f, i) => f === valor && i !== indice)) {
      setAviso('Esa fecha ya está en la comparación: se ignoró.');
      return;
    }
    setAviso(null);
    alCambiar({ fechas: escenario.fechas.map((f, i) => (i === indice ? valor : f)) });
  }

  return (
    <Paper withBorder p="md" component="section" aria-labelledby={`${id}-titulo`}>
      <Stack gap="md">
        <Group justify="space-between" align="flex-start">
          <Stack gap={2}>
            <Title order={2} size="h4" id={`${id}-titulo`}>
              Escenario
            </Title>
            <Text size="sm" c="dimmed">
              Elegí la materia, la fecha del parcial y cuántos TP exigir. El escenario queda en la dirección de la página: copiá el enlace para compartirlo.
            </Text>
          </Stack>
          {alCopiarEnlace !== undefined && (
            <Button variant="default" size="xs" onClick={alCopiarEnlace}>
              Copiar enlace del escenario
            </Button>
          )}
        </Group>

        <Select
          label="Materia"
          data={materias.map((m) => ({ value: m.value, label: m.label }))}
          value={materia}
          allowDeselect={false}
          onChange={(valor) => {
            if (valor !== null) alCambiar({ materia: valor, exigencia: null });
          }}
          style={{ maxWidth: 360 }}
        />

        <Stack gap="xs" role="group" aria-label="Fechas candidatas">
          <Text size="sm" fw={500}>
            Fechas candidatas (hasta {MAXIMO_DE_FECHAS})
          </Text>
          {escenario.fechas.map((fecha, i) => (
            <Group key={fecha} gap="xs" align="flex-end">
              <TextInput
                type="date"
                label={i === 0 ? 'Fecha del parcial' : `Fecha ${String(i + 1)} a comparar`}
                value={fecha}
                onChange={(e) => {
                  cambiarFecha(i, e.currentTarget.value);
                }}
              />
              {escenario.fechas.length > 1 && (
                <ActionIcon
                  variant="default"
                  size="lg"
                  aria-label={`Quitar la fecha ${fechaLarga(fecha)}`}
                  onClick={() => {
                    alCambiar({ fechas: escenario.fechas.filter((f) => f !== fecha) });
                  }}
                >
                  ×
                </ActionIcon>
              )}
            </Group>
          ))}
          <Group gap="xs" align="flex-end">
            <TextInput
              type="date"
              label="Agregar una fecha para comparar"
              value={nueva}
              disabled={lleno}
              onChange={(e) => {
                setNueva(e.currentTarget.value);
              }}
            />
            <Button variant="default" onClick={agregarFecha} disabled={lleno} aria-describedby={lleno ? `${id}-tope` : undefined}>
              Agregar fecha
            </Button>
          </Group>
          {lleno && (
            <Text size="sm" c="dimmed" id={`${id}-tope`}>
              Se pueden comparar hasta {MAXIMO_DE_FECHAS} fechas
            </Text>
          )}
          {aviso !== null && (
            <Alert color="yellow" role="status" py={6}>
              {aviso}
            </Alert>
          )}
        </Stack>

        <Stack gap="xs" role="group" aria-label="Exigencia de TP">
          <SegmentedControl
            aria-label="Forma de la exigencia"
            data={[
              { value: 'cantidad', label: 'Por cantidad' },
              { value: 'claves', label: 'Por lista de TP' },
            ]}
            value={modo}
            onChange={(valor) => {
              alCambiar({ exigencia: valor === 'claves' ? { tipo: 'claves', claves: [] } : { tipo: 'cantidad', n } });
            }}
            style={{ maxWidth: 360 }}
          />
          {modo === 'cantidad' ? (
            <NumberInput
              label="Al menos cuántos TP de los que vencen hasta la fecha"
              min={0}
              max={30}
              allowDecimal={false}
              value={n}
              onChange={(valor) => {
                if (typeof valor === 'number') alCambiar({ exigencia: { tipo: 'cantidad', n: valor } });
              }}
              style={{ maxWidth: 360 }}
            />
          ) : (
            <MultiSelect
              label="TP que se exigen (por clave)"
              placeholder="Elegí las actividades"
              data={[...clavesDisponibles]}
              value={escenario.exigencia?.tipo === 'claves' ? escenario.exigencia.claves : []}
              searchable
              onChange={(claves) => {
                alCambiar({ exigencia: { tipo: 'claves', claves } });
              }}
              style={{ maxWidth: 480 }}
            />
          )}
        </Stack>

        <Group gap="xl" align="flex-start">
          <Radio.Group
            label="Cuándo cuenta un TP"
            value={escenario.criterio}
            onChange={(valor) => {
              alCambiar({ criterio: valor });
            }}
          >
            <Stack gap={4} mt={6}>
              <Radio value="aprobado" label="Aprobado (corregido con la nota mínima)" />
              <Radio value="aprobado_o_entregado" label="Aprobado o entregado pendiente de corrección" />
            </Stack>
          </Radio.Group>
          <Radio.Group
            label="Base del porcentaje"
            value={escenario.base}
            onChange={(valor) => {
              alCambiar({ base: valor });
            }}
          >
            <Stack gap={4} mt={6}>
              <Radio value="matriculados" label="Matriculados (inscripciones activas)" />
              <Radio value="activos" label="Activos (activos y en riesgo)" />
            </Stack>
          </Radio.Group>
          <Select
            label="Ritmo de entregas para proyectar"
            data={VENTANAS}
            value={escenario.ventana}
            allowDeselect={false}
            onChange={(valor) => {
              if (valor !== null) alCambiar({ ventana: valor });
            }}
          />
        </Group>

        {escenario.ventana === 'manual' && (
          <Group gap="md" role="group" aria-label="Ritmo manual">
            {(
              [
                ['aTiempo', 'Entrega a tiempo (%)'],
                ['tardia', 'Entrega tardía de quien no llegó (%)'],
                ['aprobacion', 'Aprobación de lo corregido (%)'],
              ] as const
            ).map(([campo, etiqueta]) => (
              <NumberInput
                key={campo}
                label={etiqueta}
                min={0}
                max={100}
                allowDecimal={false}
                value={Math.round(escenario.manual[campo] * 100)}
                onChange={(valor) => {
                  if (typeof valor === 'number') alCambiar({ manual: { ...escenario.manual, [campo]: valor / 100 } });
                }}
                style={{ width: 200 }}
              />
            ))}
          </Group>
        )}
      </Stack>
    </Paper>
  );
}
