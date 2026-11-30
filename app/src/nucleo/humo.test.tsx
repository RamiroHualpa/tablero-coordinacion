import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Aplicacion } from './Aplicacion';

describe('prueba de humo del tablero', () => {
  it('sin variables de Supabase en un build real muestra «Configuración incompleta» y no cae en demo', async () => {
    window.location.hash = '#/?demo=1';
    render(<Aplicacion />);
    expect(await screen.findByRole('heading', { name: 'Configuración incompleta' })).toBeInTheDocument();
    expect(screen.getByText('VITE_SUPABASE_URL')).toBeInTheDocument();
    expect(screen.getByText('VITE_SUPABASE_ANON_KEY')).toBeInTheDocument();
    expect(screen.queryByText(/Modo demostración/)).not.toBeInTheDocument();
  });
});
