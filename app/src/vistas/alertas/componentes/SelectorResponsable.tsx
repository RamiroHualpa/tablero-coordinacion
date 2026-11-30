import { Select } from '@mantine/core';
import { useMemo } from 'react';

import { NOMBRE_DESCONOCIDO, usePerfilesDelAlcance } from '../../../datos/consultas';
import type { Rol } from '../../../datos/tipos';

const ETIQUETA_ROL: Readonly<Record<Rol, string>> = {
  admin: 'Administración',
  coordinacion_carrera: 'Coordinación de carrera',
  coordinacion_materia: 'Coordinación de materia',
  tutor: 'Tutoría',
  lectura: 'Lectura',
};

/**
 * Selector de responsable con búsqueda. Las opciones salen de `perfiles_del_alcance()`; quien no figura
 * ahí se muestra como «otra persona» y la asignación se conserva. La base valida que el elegido sea un
 * perfil activo dentro del alcance (`RESPONSABLE_INVALIDO`).
 */
export function SelectorResponsable({
  valor,
  alCambiar,
  etiqueta = 'Responsable',
  deshabilitado = false,
}: {
  valor: string | null;
  alCambiar: (userId: string | null) => void;
  etiqueta?: string;
  deshabilitado?: boolean;
}) {
  const { perfiles } = usePerfilesDelAlcance();
  const datos = useMemo(() => {
    const opciones = perfiles.map((p) => ({ value: p.user_id, label: `${p.nombre} (${ETIQUETA_ROL[p.rol]})` }));
    if (valor !== null && !opciones.some((o) => o.value === valor)) opciones.push({ value: valor, label: NOMBRE_DESCONOCIDO });
    return opciones.sort((a, b) => a.label.localeCompare(b.label, 'es'));
  }, [perfiles, valor]);
  return (
    <Select
      label={etiqueta}
      placeholder="Sin responsable"
      data={datos}
      value={valor}
      onChange={alCambiar}
      searchable
      clearable
      nothingFoundMessage="No hay nadie con ese nombre en tu alcance"
      disabled={deshabilitado}
      comboboxProps={{ withinPortal: false, transitionProps: { duration: 0 } }}
    />
  );
}
