import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLocation } from 'react-router-dom';

import { useAlertasAbiertas } from '../../../datos/consultas';
import { useFiltros } from '../../../filtros';
import { InsigniaAlertas, INTERVALO_DE_ACTUALIZACION_MS } from '../componentes/InsigniaAlertas';
import { claveDeVisita } from '../datos/visita';
import { montar, vivasDelSeed } from './ayudas';
import type { Montaje } from './ayudas';

function Ubicacion() {
  const { pathname, search } = useLocation();
  return <p data-testid="ubicacion">{`${pathname}${search}`}</p>;
}

function Sonda() {
  const alertas = useAlertasAbiertas(useFiltros());
  return <p data-testid="sonda">{alertas.data === undefined ? '…' : String(alertas.data.length)}</p>;
}

type Opciones = Parameters<typeof montar>[1];

const REFERENCIA = '2026-11-21T13:00:00.000Z';

function claveDe(m: Montaje): string {
  return claveDeVisita('demo-', m.usuarioId);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

function insignia(opciones: Opciones = { perfil: 'coordinacion' }) {
  return montar(
    <>
      <InsigniaAlertas />
      <Ubicacion />
    </>,
    opciones,
  );
}

describe('Insignia: conteo y énfasis', () => {
  it('cuenta las alertas abiertas y en revisión del alcance y resalta las críticas con texto accesible', async () => {
    const m = insignia();
    const vivas = vivasDelSeed(m.seed);
    const criticas = vivas.filter((a) => a.nivel === 'critica').length;
    const marca = await screen.findByRole('img', { name: `${String(vivas.length)} alertas abiertas, ${String(criticas)} críticas` });
    expect(marca).toHaveTextContent(String(vivas.length));
    expect(marca).toHaveTextContent('■');
  });

  it('pulsarla con críticas abre la bandeja filtrada por críticas', async () => {
    insignia();
    fireEvent.click(await screen.findByRole('img', { name: /críticas$/ }));
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/alertas?a_nivel=critica');
  });

  it('sin alertas abiertas no se dibuja', async () => {
    insignia({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        for (const a of s.tablas.alerta) if (a.estado === 'abierta' || a.estado === 'en_revision') a.estado = 'resuelta';
      },
    });
    await waitFor(() => {
      expect(screen.getByTestId('ubicacion')).toBeInTheDocument();
    });
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('con solo avisos no se enfatiza y la etiqueta no habla de críticas', async () => {
    insignia({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        for (const a of s.tablas.alerta) a.nivel = 'aviso';
      },
    });
    const marca = await screen.findByRole('img', { name: /alertas abiertas$/ });
    expect(marca).not.toHaveTextContent('■');
    fireEvent.click(marca);
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/');
  });

  it('con la barra colapsada se dibuja también en el encabezado, con el mismo conteo y un solo aviso', async () => {
    const semilla = montar(<div />, { perfil: 'coordinacion' });
    localStorage.setItem(claveDeVisita('demo-', semilla.usuarioId), '2026-11-05T00:00:00.000Z');
    semilla.unmount();
    montar(
      <>
        <InsigniaAlertas />
        <InsigniaAlertas />
      </>,
      { perfil: 'coordinacion' },
    );
    const marcas = await screen.findAllByRole('img', { name: /alertas? abiertas?/ });
    expect(marcas).toHaveLength(2);
    expect(marcas[0]?.textContent).toBe(marcas[1]?.textContent);
    expect(await screen.findAllByRole('status')).toHaveLength(1);
  });

  it('comparte la consulta con otras vistas: un solo pedido de alertas', async () => {
    const m = montar(
      <>
        <InsigniaAlertas />
        <Sonda />
      </>,
      { perfil: 'admin' },
    );
    await screen.findByRole('img');
    await waitFor(() => {
      expect(screen.getByTestId('sonda')).toHaveTextContent(String(vivasDelSeed(m.seed).length));
    });
    expect(m.espiado.contar('alerta')).toBe(1);
  });
});

describe('Insignia: actualización sin recargar', () => {
  it('vuelve a leer las alertas al volver el foco a la pestaña', async () => {
    const m = insignia();
    await screen.findByRole('img');
    expect(m.espiado.contar('alerta')).toBe(1);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => {
      expect(m.espiado.contar('alerta')).toBe(2);
    });
  });

  it('vuelve a leer las alertas cada 5 minutos', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const m = insignia();
    await screen.findByRole('img');
    expect(INTERVALO_DE_ACTUALIZACION_MS).toBe(300_000);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    expect(m.espiado.contar('alerta')).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(INTERVALO_DE_ACTUALIZACION_MS);
      // Con el reloj simulado `waitFor` no avanza: se dejan correr las promesas de la nueva lectura.
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
    });
    expect(m.espiado.contar('alerta')).toBe(2);
  });
});

describe('Aviso de alertas nuevas desde la última visita', () => {
  it('la primera vez en un navegador no avisa y registra la visita actual', async () => {
    const m = insignia();
    await screen.findByRole('img');
    await waitFor(() => {
      expect(localStorage.getItem(claveDe(m))).toBe(REFERENCIA);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('avisa cuántas alertas nuevas hay, nombra primero la crítica con su comisión y enlaza a la bandeja', async () => {
    const semilla = montar(<div />, { perfil: 'coordinacion' });
    const ultima = '2026-11-05T00:00:00.000Z';
    localStorage.setItem(claveDeVisita('demo-', semilla.usuarioId), ultima);
    semilla.unmount();
    const m = insignia();
    const nuevas = vivasDelSeed(m.seed).filter((a) => a.abierta_en > ultima);
    expect(nuevas.length).toBeGreaterThan(0);
    const aviso = await screen.findByRole('status');
    expect(aviso).toHaveTextContent(`${String(nuevas.length)} ${nuevas.length === 1 ? 'alerta nueva' : 'alertas nuevas'} desde tu última visita`);
    if (nuevas.some((a) => a.nivel === 'critica')) expect(aviso).toHaveTextContent(/La crítica más reciente es de .+ en PROG\d · Comisión \d/);
    expect(screen.getByRole('link', { name: 'Ver en la bandeja' })).toHaveAttribute('href', `/alertas?a_desde=${encodeURIComponent(ultima)}`);
    expect(localStorage.getItem(claveDe(m))).toBe(REFERENCIA);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar el aviso' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('sin alertas posteriores a la última visita no avisa', async () => {
    const semilla = montar(<div />, { perfil: 'coordinacion' });
    localStorage.setItem(claveDeVisita('demo-', semilla.usuarioId), '2026-11-21T12:00:00.000Z');
    semilla.unmount();
    insignia();
    await screen.findByRole('img');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('con el almacenamiento bloqueado no muestra el aviso y el resto sigue funcionando', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    insignia();
    expect(await screen.findByRole('img', { name: /alertas abiertas/ })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('si el navegador ni siquiera entrega el almacenamiento, tampoco rompe', async () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('sin almacenamiento');
    });
    insignia();
    expect(await screen.findByRole('img', { name: /alertas abiertas/ })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
