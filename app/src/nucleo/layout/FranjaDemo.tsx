import { Group, Select, Text } from '@mantine/core';
import { useEffect, useState } from 'react';

import { useCliente } from '../../datos/cliente';
import type { ClienteDemo } from '../../datos/cliente-demo';

function esClienteDemo(cliente: ReturnType<typeof useCliente>): cliente is ClienteDemo {
  return cliente.modo === 'demo';
}

export const ALTO_FRANJA_DEMO = 36;

/**
 * Franja permanente del modo demostración, con el selector «Ver como» (admin, coordinación de carrera,
 * tutor). Recuerda que las escrituras viven solo en memoria y se pierden al recargar.
 */
export function FranjaDemo() {
  const cliente = useCliente();
  const demo = esClienteDemo(cliente) ? cliente : null;
  const [escribio, setEscribio] = useState(() => demo?.hayEscrituras() ?? false);
  const [actual, setActual] = useState(() => demo?.perfilActual().clave ?? null);

  useEffect(() => {
    if (demo === null) return undefined;
    return demo.alEscribir(() => {
      setEscribio(true);
    });
  }, [demo]);
  useEffect(() => {
    if (demo === null) return undefined;
    return demo.auth.alCambiar(() => {
      setActual(demo.perfilActual().clave);
    });
  }, [demo]);

  if (demo === null) return null;
  return (
    <Group
      justify="space-between"
      wrap="wrap"
      px="md"
      gap="xs"
      h={ALTO_FRANJA_DEMO}
      bg="yellow.1"
      c="dark.9"
      role="region"
      aria-label="Modo demostración"
    >
      <Text size="sm" fw={600}>
        Modo demostración · datos sintéticos
        {escribio && ' · los cambios viven en memoria y se pierden al recargar'}
      </Text>
      <Select
        size="xs"
        aria-label="Ver como"
        data={demo.perfilesDemo.map((p) => ({ value: p.clave, label: p.etiqueta }))}
        value={actual}
        allowDeselect={false}
        onChange={(clave) => {
          if (clave !== null) demo.verComo(clave);
        }}
        w={220}
        comboboxProps={{ withinPortal: true }}
      />
    </Group>
  );
}
