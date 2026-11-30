import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { verificarAccesibilidad } from '../pruebas/axe';
import { renderizar } from '../pruebas/renderizar';
import { claveCelda, MapaDeCalor } from './index';
import type { PropsMapaDeCalor } from './index';

const BASE: PropsMapaDeCalor = {
  titulo: 'Deserción por comisión',
  filas: [
    { id: 'p1', etiqueta: 'Programación I' },
    { id: 'p2', etiqueta: 'Programación II' },
  ],
  columnas: [
    { id: 'c1', etiqueta: 'C1' },
    { id: 'c2', etiqueta: 'C2' },
  ],
  celdas: {
    [claveCelda('p1', 'c1')]: { valor: 8, texto: '8 %', nivel: 'ok' },
    [claveCelda('p1', 'c2')]: { valor: 17, texto: '17 %', nivel: 'critica' },
    [claveCelda('p2', 'c1')]: { valor: null },
  },
  dimensionFila: 'materia',
  dimensionColumna: 'comision',
};

describe('MapaDeCalor', () => {
  it('muestra el valor y la marca de nivel en la celda y no tiene violaciones de accesibilidad', async () => {
    const { container } = renderizar(<MapaDeCalor {...BASE} />);
    const critica = screen.getByRole('button', { name: /Programación I, C2: 17 %, nivel Crítico/ });
    expect(critica).toHaveTextContent('17 %');
    expect(critica).toHaveTextContent('■');
    await verificarAccesibilidad(container);
  });

  it('las celdas sin dato muestran un guion y «sin datos»', () => {
    renderizar(<MapaDeCalor {...BASE} />);
    const vacia = screen.getByRole('button', { name: 'Programación II, C1: sin datos' });
    expect(vacia).toHaveTextContent('—');
    expect(screen.getByRole('button', { name: 'Programación II, C2: sin datos' })).toBeInTheDocument();
  });

  it('un clic alterna la fila y la columna, con suma si se mantiene Ctrl o Mayús', () => {
    const alAlternar = vi.fn();
    renderizar(<MapaDeCalor {...BASE} alAlternar={alAlternar} />);
    const celda = screen.getByRole('button', { name: /Programación I, C2/ });
    fireEvent.click(celda);
    expect(alAlternar).toHaveBeenNthCalledWith(1, 'materia', 'p1', { sumar: false });
    expect(alAlternar).toHaveBeenNthCalledWith(2, 'comision', 'c2', { sumar: true });
    alAlternar.mockClear();
    fireEvent.click(celda, { ctrlKey: true });
    expect(alAlternar).toHaveBeenNthCalledWith(1, 'materia', 'p1', { sumar: true });
  });

  it('alClicCelda reemplaza a alAlternar', () => {
    const alAlternar = vi.fn();
    const alClicCelda = vi.fn();
    renderizar(<MapaDeCalor {...BASE} alAlternar={alAlternar} alClicCelda={alClicCelda} />);
    fireEvent.click(screen.getByRole('button', { name: /Programación I, C1/ }));
    expect(alClicCelda).toHaveBeenCalledWith('p1', 'c1', { sumar: false });
    expect(alAlternar).not.toHaveBeenCalled();
  });

  it('es operable con teclado: cada celda es un botón enfocable y marca las seleccionadas', () => {
    renderizar(<MapaDeCalor {...BASE} seleccion={{ materia: ['p1'], comision: ['c2'] }} />);
    const botones = screen.getAllByRole('button');
    expect(botones).toHaveLength(4);
    botones[0]?.focus();
    expect(document.activeElement).toBe(botones[0]);
    expect(screen.getByRole('button', { name: /Programación I, C2/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Programación I, C1/ })).toHaveAttribute('aria-pressed', 'false');
  });
});
