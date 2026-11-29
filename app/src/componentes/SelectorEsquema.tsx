import { SegmentedControl, useMantineColorScheme } from '@mantine/core';

type Esquema = 'light' | 'dark' | 'auto';

function esEsquema(valor: string): valor is Esquema {
  return valor === 'light' || valor === 'dark' || valor === 'auto';
}

/** Permite fijar a mano el esquema claro u oscuro, o volver a seguir al sistema. */
export function SelectorEsquema() {
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  return (
    <SegmentedControl
      size="xs"
      aria-label="Esquema de color"
      value={colorScheme}
      onChange={(valor) => {
        if (esEsquema(valor)) setColorScheme(valor);
      }}
      data={[
        { value: 'light', label: 'Claro' },
        { value: 'dark', label: 'Oscuro' },
        { value: 'auto', label: 'Sistema' },
      ]}
    />
  );
}
