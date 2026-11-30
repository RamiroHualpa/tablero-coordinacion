import { act, fireEvent, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { verificarAccesibilidad } from '../pruebas/axe';
import { renderizar } from '../pruebas/renderizar';
import { aCsv, TablaDatos } from './index';
import type { ColumnaTabla, ControlTabla } from './index';

interface Fila {
  id: string;
  apellido: string;
  entregas: number;
  alta: string | null;
}

const FILAS: Fila[] = [
  { id: 'a', apellido: 'Pérez', entregas: 8, alta: '2026-03-02' },
  { id: 'b', apellido: 'álvarez', entregas: 12, alta: null },
  { id: 'c', apellido: 'Gómez', entregas: 3, alta: '2026-03-01' },
];

const COLUMNAS: ColumnaTabla<Fila>[] = [
  { id: 'apellido', titulo: 'Apellido', valor: (f) => f.apellido },
  { id: 'entregas', titulo: 'Entregas', valor: (f) => f.entregas, tipo: 'numero' },
  { id: 'alta', titulo: 'Alta', valor: (f) => f.alta, tipo: 'fecha' },
];

function apellidosVisibles(): string[] {
  const cuerpo = screen.getAllByRole('row').slice(2); // sin encabezado ni fila de filtros
  return cuerpo.map((fila) => within(fila).getAllByRole('cell')[0]?.textContent ?? '');
}

describe('TablaDatos', () => {
  it('muestra las filas y no tiene violaciones de accesibilidad', async () => {
    const { container } = renderizar(<TablaDatos columnas={COLUMNAS} filas={FILAS} idFila={(f) => f.id} etiqueta="Alumnos" />);
    expect(apellidosVisibles()).toEqual(['Pérez', 'álvarez', 'Gómez']);
    await verificarAccesibilidad(container);
  });

  it('ordena por columna con aria-sort y deja los nulos al final', () => {
    renderizar(<TablaDatos columnas={COLUMNAS} filas={FILAS} idFila={(f) => f.id} etiqueta="Alumnos" />);
    const encabezado = screen.getByRole('columnheader', { name: /Entregas/ });
    expect(encabezado).toHaveAttribute('aria-sort', 'none');
    fireEvent.click(within(encabezado).getByRole('button'));
    expect(encabezado).toHaveAttribute('aria-sort', 'ascending');
    expect(apellidosVisibles()).toEqual(['Gómez', 'Pérez', 'álvarez']);
    fireEvent.click(within(encabezado).getByRole('button'));
    expect(encabezado).toHaveAttribute('aria-sort', 'descending');
    expect(apellidosVisibles()).toEqual(['álvarez', 'Pérez', 'Gómez']);
    const alta = screen.getByRole('columnheader', { name: /Alta/ });
    fireEvent.click(within(alta).getByRole('button'));
    expect(apellidosVisibles()).toEqual(['Gómez', 'Pérez', 'álvarez']);
  });

  it('filtra por columna sin distinguir mayúsculas ni acentos', () => {
    renderizar(<TablaDatos columnas={COLUMNAS} filas={FILAS} idFila={(f) => f.id} etiqueta="Alumnos" />);
    fireEvent.change(screen.getByLabelText('Filtrar Apellido'), { target: { value: 'ALVAREZ' } });
    expect(apellidosVisibles()).toEqual(['álvarez']);
    fireEvent.change(screen.getByLabelText('Filtrar Apellido'), { target: { value: 'zzz' } });
    expect(screen.getByText('No hay filas para mostrar.')).toBeInTheDocument();
  });

  it('expone la vista filtrada y ordenada completa para exportar, con CSV escapado', () => {
    const ref = createRef<ControlTabla<Fila>>();
    renderizar(<TablaDatos columnas={COLUMNAS} filas={FILAS} idFila={(f) => f.id} etiqueta="Alumnos" ref={ref} />);
    fireEvent.change(screen.getByLabelText('Filtrar Apellido'), { target: { value: 'r' } });
    const vista = ref.current?.obtenerVista();
    expect(vista?.columnas.map((c) => c.id)).toEqual(['apellido', 'entregas', 'alta']);
    expect(vista?.filas.map((f) => f.apellido)).toEqual(['Pérez', 'álvarez']);
    expect(vista?.filas[1]?.alta).toBeNull();
  });

  it('aCsv escapa comas, comillas, saltos de línea y fórmulas', () => {
    const csv = aCsv({
      columnas: [
        { id: 'a', titulo: 'Nombre, completo' },
        { id: 'b', titulo: 'Valor' },
      ],
      filas: [
        { a: 'dice "hola"', b: 1 },
        { a: 'línea\nnueva', b: null },
        { a: '=SUMA(A1)', b: -3 },
      ],
    });
    expect(csv).toBe('"Nombre, completo",Valor\r\n"dice ""hola""",1\r\n"línea\nnueva",\r\n\'=SUMA(A1),-3');
  });

  it('las filas son operables con teclado (Enter y Espacio) y están en el orden de tabulación', () => {
    const alClic = vi.fn();
    renderizar(
      <TablaDatos columnas={COLUMNAS} filas={FILAS} idFila={(f) => f.id} etiqueta="Alumnos" alClicFila={alClic} filaSeleccionada={(f) => f.id === 'a'} />,
    );
    const fila = screen.getAllByRole('row')[2];
    expect(fila).toHaveAttribute('tabindex', '0');
    expect(fila).toHaveAttribute('aria-current', 'true');
    act(() => {
      fila?.focus();
    });
    expect(document.activeElement).toBe(fila);
    if (fila === undefined) throw new Error('sin fila');
    fireEvent.keyDown(fila, { key: 'Enter' });
    fireEvent.keyDown(fila, { key: ' ' });
    fireEvent.keyDown(fila, { key: 'a' });
    expect(alClic).toHaveBeenCalledTimes(2);
    expect(alClic).toHaveBeenCalledWith(FILAS[0]);
  });

  it('virtualiza: con miles de filas solo dibuja una ventana', () => {
    const muchas = Array.from({ length: 5000 }, (_, i) => ({ id: String(i), apellido: `Apellido ${String(i)}`, entregas: i, alta: null }));
    renderizar(<TablaDatos columnas={COLUMNAS} filas={muchas} idFila={(f) => f.id} etiqueta="Alumnos" alto={380} />);
    const dibujadas = screen.getAllByRole('row').length;
    expect(dibujadas).toBeGreaterThan(5);
    expect(dibujadas).toBeLessThan(60);
  });

  it('no tiene columnas de posición, ranking ni puntaje y rechaza agregarlas', () => {
    renderizar(<TablaDatos columnas={COLUMNAS} filas={FILAS} idFila={(f) => f.id} etiqueta="Alumnos" />);
    for (const encabezado of screen.getAllByRole('columnheader')) {
      expect(encabezado.textContent).not.toMatch(/posici|ranking|puntaje|puesto|^#$/i);
    }
    const prohibida: ColumnaTabla<Fila>[] = [{ id: 'ranking', titulo: 'Ranking', valor: (f) => f.entregas }];
    const silencio = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderizar(<TablaDatos columnas={prohibida} filas={FILAS} idFila={(f) => f.id} etiqueta="X" />)).toThrow(/no está permitida/);
    silencio.mockRestore();
  });
});
