import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { verificarAccesibilidad } from '../pruebas/axe';
import { renderizar } from '../pruebas/renderizar';
import { aplicarSeleccion, GraficoBase } from './index';
import type { OpcionGrafico, PropsGraficoBase } from './index';

const simulado = vi.hoisted(() => {
  const estado: {
    manejadores: Record<string, (params: unknown) => void>;
    opciones: unknown[];
    temas: string[];
    liberadas: number;
  } = { manejadores: {}, opciones: [], temas: [], liberadas: 0 };
  return { estado };
});

vi.mock('./echarts', () => ({
  echarts: {
    init: (_el: unknown, tema: string) => {
      simulado.estado.temas.push(tema);
      return {
        setOption: (o: unknown) => simulado.estado.opciones.push(o),
        on: (evento: string, cb: (params: unknown) => void) => {
          simulado.estado.manejadores[evento] = cb;
        },
        resize: vi.fn(),
        dispose: () => {
          simulado.estado.liberadas += 1;
        },
      };
    },
  },
}));

const OPCION: OpcionGrafico = {
  xAxis: { type: 'category', data: ['C1', 'C2', 'C3'] },
  yAxis: { type: 'value' },
  series: [{ type: 'bar', data: [10, 20, 30] }],
};

const PROPS: PropsGraficoBase = {
  titulo: 'Matriculados por comisión',
  descripcion: 'Cantidad de matriculados.',
  opcion: OPCION,
  tabla: {
    columnas: [
      { id: 'comision', titulo: 'Comisión', esDimension: true },
      { id: 'matriculados', titulo: 'Matriculados' },
    ],
    filas: [
      { comision: 'C1', matriculados: 10 },
      { comision: 'C2', matriculados: 20 },
      { comision: 'C3', matriculados: 30 },
    ],
  },
  dimension: 'comision',
};

beforeEach(() => {
  simulado.estado.manejadores = {};
  simulado.estado.opciones = [];
  simulado.estado.temas = [];
  simulado.estado.liberadas = 0;
});

describe('aplicarSeleccion', () => {
  it('con selección vacía devuelve la misma opción', () => {
    expect(aplicarSeleccion(OPCION, [])).toBe(OPCION);
  });

  it('atenúa los no seleccionados sin quitarlos y resalta el seleccionado', () => {
    const resultado = aplicarSeleccion(OPCION, ['C2']);
    const serie = (resultado.series as { data: { name: string; value: number; itemStyle: { opacity: number; borderWidth?: number } }[] }[])[0];
    expect(serie?.data).toHaveLength(3);
    expect(serie?.data.map((d) => d.itemStyle.opacity)).toEqual([0.3, 1, 0.3]);
    expect(serie?.data[1]?.itemStyle.borderWidth).toBe(2);
    expect(serie?.data.map((d) => d.value)).toEqual([10, 20, 30]);
    expect((OPCION.series as { data: unknown[] }[])[0]?.data).toEqual([10, 20, 30]);
  });

  it('usa el name de cada elemento (tortas)', () => {
    const torta: OpcionGrafico = { series: [{ type: 'pie', data: [{ name: 'activo', value: 5 }, { name: 'baja', value: 1 }] }] };
    const serie = (aplicarSeleccion(torta, ['baja']).series as { data: { itemStyle: { opacity: number } }[] }[])[0];
    expect(serie?.data.map((d) => d.itemStyle.opacity)).toEqual([0.3, 1]);
  });
});

describe('GraficoBase', () => {
  it('inicializa ECharts con el tema claro, envía la opción y libera al desmontar', async () => {
    const { unmount } = renderizar(<GraficoBase {...PROPS} />);
    await waitFor(() => {
      expect(simulado.estado.opciones.length).toBeGreaterThan(0);
    });
    expect(simulado.estado.temas).toEqual(['tablero-claro']);
    unmount();
    expect(simulado.estado.liberadas).toBe(1);
  });

  it('el clic en un elemento llama a alAlternar con la dimensión y los modificadores', async () => {
    const alAlternar = vi.fn();
    renderizar(<GraficoBase {...PROPS} alAlternar={alAlternar} />);
    await waitFor(() => {
      expect(simulado.estado.manejadores.click).toBeDefined();
    });
    act(() => {
      simulado.estado.manejadores.click?.({ name: 'C2', event: { event: { ctrlKey: false, shiftKey: false, metaKey: false } } });
    });
    expect(alAlternar).toHaveBeenLastCalledWith('comision', 'C2', { sumar: false });
    act(() => {
      simulado.estado.manejadores.click?.({ name: 'C3', event: { event: { ctrlKey: true, shiftKey: false, metaKey: false } } });
    });
    expect(alAlternar).toHaveBeenLastCalledWith('comision', 'C3', { sumar: true });
  });

  it('valorDeClic permite elegir otro valor e ignorar el clic', async () => {
    const alAlternar = vi.fn();
    renderizar(<GraficoBase {...PROPS} alAlternar={alAlternar} valorDeClic={(p) => (p.name === 'C1' ? undefined : 'otro')} />);
    await waitFor(() => {
      expect(simulado.estado.manejadores.click).toBeDefined();
    });
    act(() => {
      simulado.estado.manejadores.click?.({ name: 'C1' });
      simulado.estado.manejadores.click?.({ name: 'C2' });
    });
    expect(alAlternar).toHaveBeenCalledTimes(1);
    expect(alAlternar).toHaveBeenCalledWith('comision', 'otro', { sumar: false });
  });

  it('«Ver como tabla» muestra los mismos datos y la selección funciona con teclado', async () => {
    const alAlternar = vi.fn();
    const { container } = renderizar(<GraficoBase {...PROPS} seleccion={['C1']} alAlternar={alAlternar} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver como tabla' }));
    const tabla = screen.getByRole('table', { name: /tabla equivalente/ });
    expect(within(tabla).getAllByRole('row')).toHaveLength(4);
    expect(within(tabla).getByText('30')).toBeInTheDocument();
    const boton = within(tabla).getByRole('button', { name: 'C2' });
    boton.focus();
    expect(document.activeElement).toBe(boton);
    fireEvent.click(boton, { shiftKey: true });
    expect(alAlternar).toHaveBeenCalledWith('comision', 'C2', { sumar: true });
    expect(within(tabla).getByRole('button', { name: 'C1' })).toHaveAttribute('aria-pressed', 'true');
    await verificarAccesibilidad(container);
    fireEvent.click(screen.getByRole('button', { name: 'Ver como gráfico' }));
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it('la vista de gráfico no tiene violaciones de accesibilidad', async () => {
    const { container } = renderizar(<GraficoBase {...PROPS} />);
    await verificarAccesibilidad(container);
  });
});
