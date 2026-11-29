import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VERSION_APP } from '../version';
import { Aplicacion } from './Aplicacion';
import { rutas } from './rutas';

describe('prueba de humo del tablero', () => {
  it('muestra la página en construcción en la raíz', () => {
    window.location.hash = '#/';
    render(<Aplicacion />);
    expect(screen.getByRole('heading', { name: 'Tablero de coordinación' })).toBeInTheDocument();
    expect(screen.getByText('Página en construcción.')).toBeInTheDocument();
    expect(screen.getByText(`Versión de la aplicación: ${VERSION_APP}`)).toBeInTheDocument();
  });

  it('muestra «no encontrada» en una ruta desconocida', () => {
    window.location.hash = '#/no-existe';
    render(<Aplicacion />);
    expect(screen.getByRole('heading', { name: 'No encontrada' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '#/');
  });

  it('no tiene rutas duplicadas en el registro', () => {
    const caminos = rutas.map((entrada) => entrada.ruta);
    expect(new Set(caminos).size).toBe(caminos.length);
  });
});
