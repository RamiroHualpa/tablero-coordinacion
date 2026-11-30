import { Select } from '@mantine/core';
import { useMemo } from 'react';

import type { Catalogo } from '../../../datos/consultas';
import { opcionesDeDictado } from '../datos/etiquetas';

export interface PropsSelectorDeDictado {
  catalogo: Catalogo;
  valor: string | null;
  alCambiar: (dictadoId: string | null) => void;
  etiqueta?: string;
}

export function SelectorDeDictado({ catalogo, valor, alCambiar, etiqueta = 'Dictado' }: PropsSelectorDeDictado) {
  const opciones = useMemo(() => opcionesDeDictado(catalogo), [catalogo]);
  return (
    <Select
      label={etiqueta}
      placeholder="Elegí un dictado"
      data={opciones}
      value={valor}
      onChange={alCambiar}
      searchable
      allowDeselect={false}
      nothingFoundMessage="Ningún dictado coincide"
      maw={420}
    />
  );
}
