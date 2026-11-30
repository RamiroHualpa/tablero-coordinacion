import { useCallback, useMemo } from 'react';

import { useCatalogo } from '../datos/consultas/catalogo';
import type { ChipFiltro } from '../ui/FiltrosActivos';
import { ETIQUETA_FILTRO } from './resolver';
import { useFiltros } from './useFiltros';
import { useSeleccionCruzada } from './useSeleccionCruzada';
import { CLAVES_MULTIPLES } from './tipos';
import type { ClaveMultiple } from './tipos';

const TEXTO_ESTADO: Record<string, string> = {
  activo: 'Activo',
  en_riesgo: 'En riesgo',
  inactivo: 'Inactivo',
  baja: 'Baja',
  sin_clasificar: 'Sin clasificar',
};

/** Nombre legible de las dimensiones de selección cruzada que usan las vistas. */
const ETIQUETA_DIMENSION: Record<string, string> = {
  comision: 'Comisión',
  materia: 'Materia',
  dictado: 'Dictado',
  semana: 'Semana',
  estado: 'Estado',
  actividad: 'Actividad',
};

/**
 * Chips de los filtros globales y de las selecciones cruzadas de la vista actual, con su etiqueta legible,
 * y las acciones para quitarlos. Es lo que alimenta a `FiltrosActivos` en el layout.
 */
export function useChips(vistaId: string) {
  const filtros = useFiltros();
  const seleccion = useSeleccionCruzada(vistaId);
  const catalogo = useCatalogo().data;
  const { valores, opciones, set, limpiar } = filtros;

  const chipsFiltros = useMemo<ChipFiltro[]>(() => {
    const chips: ChipFiltro[] = [];
    for (const clave of CLAVES_MULTIPLES) {
      for (const valor of valores[clave]) {
        const etiqueta = opciones[clave].find((o) => o.valor === valor)?.etiqueta ?? valor;
        chips.push({ clave, etiqueta: ETIQUETA_FILTRO[clave], valor: etiqueta, tipo: 'filtro' });
      }
    }
    if (valores.desde !== null) chips.push({ clave: 'desde', etiqueta: ETIQUETA_FILTRO.desde, valor: valores.desde, tipo: 'filtro' });
    if (valores.hasta !== null) chips.push({ clave: 'hasta', etiqueta: ETIQUETA_FILTRO.hasta, valor: valores.hasta, tipo: 'filtro' });
    return chips;
  }, [valores, opciones]);

  const etiquetarSeleccion = useCallback(
    (dimension: string, valor: string): string => {
      if (catalogo !== undefined) {
        if (dimension === 'comision') {
          const c = catalogo.completaPorComisionId.get(valor);
          if (c !== undefined) return `${c.materia.codigo} · ${c.comision.nombre}`;
        }
        if (dimension === 'materia') {
          const m = catalogo.materiaPorId.get(valor) ?? catalogo.materias.find((x) => x.codigo === valor);
          if (m !== undefined) return m.codigo;
        }
        if (dimension === 'dictado') {
          const d = catalogo.dictadoPorId.get(valor);
          if (d !== undefined) return d.nombre_curso;
        }
      }
      if (dimension === 'semana' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
        return `Semana del ${valor.slice(8, 10)}/${valor.slice(5, 7)}`;
      }
      return TEXTO_ESTADO[valor] ?? valor.replace(/_/g, ' ');
    },
    [catalogo],
  );

  const chipsSeleccion = useMemo<ChipFiltro[]>(
    () =>
      Object.entries(seleccion.seleccion).flatMap(([dimension, valoresDim]) =>
        valoresDim.map((valor) => ({
          clave: dimension,
          etiqueta: ETIQUETA_DIMENSION[dimension] ?? dimension.replace(/_/g, ' '),
          valor: etiquetarSeleccion(dimension, valor),
          tipo: 'seleccion' as const,
        })),
      ),
    [seleccion.seleccion, etiquetarSeleccion],
  );

  const quitar = useCallback(
    (chip: ChipFiltro) => {
      if (chip.tipo === 'seleccion') {
        const crudo = (seleccion.seleccion[chip.clave] ?? []).find((v) => etiquetarSeleccion(chip.clave, v) === chip.valor);
        seleccion.quitar(chip.clave, crudo ?? chip.valor);
        return;
      }
      const clave: string = chip.clave;
      if (clave === 'desde' || clave === 'hasta') {
        set({ [clave]: null });
        return;
      }
      const multiple = clave as ClaveMultiple;
      const opcion = opciones[multiple].find((o) => o.valor === chip.valor || o.etiqueta === chip.valor);
      const valor = opcion?.valor ?? chip.valor;
      set({ [multiple]: valores[multiple].filter((v) => v !== valor) });
    },
    [seleccion, set, opciones, valores, etiquetarSeleccion],
  );

  return {
    filtros,
    seleccion,
    chipsFiltros,
    chipsSeleccion,
    quitar,
    limpiarFiltros: limpiar,
    limpiarSeleccion: seleccion.limpiar,
  };
}
