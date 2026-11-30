import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { verificarAccesibilidad } from '../pruebas/axe';
import { renderizar } from '../pruebas/renderizar';
import { colorDeEscala, colorTextoSobre, coloresSemanticos, escalaCalor, escalaNeutra, razonDeContraste, temaEcharts } from '../nucleo/tema';
import {
  Cargando,
  ChipFrescura,
  desfaseZona,
  EstadoError,
  EstadoVacio,
  FiltrosActivos,
  formatearCorte,
  formatearPorcentaje,
  ModalConfirmar,
  ProveedorAnuncios,
  SaltarAlContenido,
  TarjetaKpi,
  useAnunciar,
} from './index';

describe('formato', () => {
  it('formatea el corte en hora de Mendoza con su desfase', () => {
    expect(formatearCorte('2026-11-28T10:00:00-03:00')).toBe('28/11 10:00');
    expect(formatearCorte('2026-11-28T13:00:00Z')).toBe('28/11 10:00');
    expect(formatearCorte(null)).toBe('—');
    expect(desfaseZona('2026-11-28T13:00:00Z')).toBe('UTC-03:00');
    expect(formatearPorcentaje(0.153)).toBe('15,3 %');
    expect(formatearPorcentaje(null)).toBe('—');
  });
});

describe('tema', () => {
  it('los colores semánticos cumplen AA (4,5:1) contra el fondo del panel', () => {
    for (const esquema of ['light', 'dark'] as const) {
      const c = coloresSemanticos(esquema);
      for (const color of [c.ok, c.aviso, c.critica, c.neutro, c.texto]) {
        expect(razonDeContraste(color, c.fondoPanel)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('la escala de calor tiene 8 pasos, el texto de celda contrasta y el tema de ECharts define la paleta', () => {
    for (const esquema of ['light', 'dark'] as const) {
      const escala = escalaCalor(esquema);
      expect(escala).toHaveLength(8);
      for (const fondo of escala) {
        expect(razonDeContraste(fondo, colorTextoSobre(fondo))).toBeGreaterThanOrEqual(4.5);
      }
      expect(temaEcharts(esquema).color).toHaveLength(8);
      // El extremo alto es cálido (rojo dominante) en los dos esquemas: «más» nunca se ve verde.
      const alto = escala[escala.length - 1] ?? '#000000';
      const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(alto.slice(i, i + 2), 16));
      expect(r).toBeGreaterThan(g ?? 0);
      expect(r).toBeGreaterThan(b ?? 0);
    }
  });

  it('la escala neutra tiene 8 pasos azules (ni rojo ni verde), con texto de celda que contrasta', () => {
    for (const esquema of ['light', 'dark'] as const) {
      const escala = escalaNeutra(esquema);
      expect(escala).toHaveLength(8);
      for (const fondo of escala) {
        expect(razonDeContraste(fondo, colorTextoSobre(fondo))).toBeGreaterThanOrEqual(4.5);
      }
      const alto = escala[escala.length - 1] ?? '#000000';
      const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => Number.parseInt(alto.slice(i, i + 2), 16));
      expect(b).toBeGreaterThan(r);
      expect(b).toBeGreaterThan(g);
      expect(colorDeEscala(esquema, 1, [0, 1], 'neutra')).toBe(alto);
    }
  });
});

describe('TarjetaKpi', () => {
  it('muestra el nivel con símbolo y texto, no solo con color', async () => {
    const { container } = renderizar(
      <TarjetaKpi titulo="Deserción" valor="17 %" detalle="Base: 120" nivel="critica" tendencia={{ texto: '+2 pp', direccion: 'sube' }} />,
    );
    expect(screen.getByText('Crítico')).toBeInTheDocument();
    expect(screen.getByText(/sube: \+2 pp/)).toBeInTheDocument();
    await verificarAccesibilidad(container);
  });

  it('en carga muestra un esqueleto en lugar del valor', () => {
    renderizar(<TarjetaKpi titulo="Activos" valor="10" cargando />);
    expect(screen.queryByText('10')).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Cargando valor' })).toBeInTheDocument();
  });
});

describe('estados', () => {
  it('EstadoVacio nombra causas y ofrece la acción', async () => {
    const alClic = vi.fn();
    const { container } = renderizar(
      <EstadoVacio titulo="Sin datos" descripcion="No hay cortes." causas={['Periodo: 2026-2C']} accion={{ etiqueta: 'Limpiar', alClic }} />,
    );
    expect(screen.getByText('Periodo: 2026-2C')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(alClic).toHaveBeenCalled();
    await verificarAccesibilidad(container);
  });

  it('EstadoError ofrece «Reintentar» y la variante de permiso no da detalle', async () => {
    const alReintentar = vi.fn();
    const { container, rerender } = renderizar(<EstadoError error={new Error('Falló la red')} alReintentar={alReintentar} />);
    expect(screen.getByText('Falló la red')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(alReintentar).toHaveBeenCalled();
    await verificarAccesibilidad(container);
    rerender(<EstadoError error={new Error('permission denied for table alumno')} permiso />);
    expect(screen.getByText('No tenés acceso a estos datos')).toBeInTheDocument();
    expect(screen.queryByText(/alumno/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  });

  it('Cargando es un estado anunciable', async () => {
    const { container } = renderizar(<Cargando etiqueta="Cargando el panorama" />);
    expect(screen.getByRole('status', { name: 'Cargando el panorama' })).toBeInTheDocument();
    await verificarAccesibilidad(container);
  });

  it('ModalConfirmar confirma y cancela', () => {
    const alConfirmar = vi.fn();
    const alCancelar = vi.fn();
    renderizar(<ModalConfirmar abierto titulo="Borrar" mensaje="¿Seguro?" etiquetaConfirmar="Sí, borrar" peligro alConfirmar={alConfirmar} alCancelar={alCancelar} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sí, borrar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alConfirmar).toHaveBeenCalledTimes(1);
    expect(alCancelar).toHaveBeenCalledTimes(1);
  });
});

describe('ChipFrescura', () => {
  it('con datos al día es neutro y muestra la fecha del corte', async () => {
    const { container } = renderizar(<ChipFrescura ultimoCorte="2026-11-28T10:00:00-03:00" desactualizadas={[]} />);
    expect(screen.getByText('Datos al 28/11 10:00')).toBeInTheDocument();
    await verificarAccesibilidad(container);
  });

  it('con comisiones desactualizadas pasa a aviso y el detalle las lista con su último corte', async () => {
    const { container } = renderizar(
      <ChipFrescura
        ultimoCorte="2026-11-28T10:00:00-03:00"
        desactualizadas={[
          { nombre: 'PROG1 C2', ultimoCorte: '2026-11-10T09:00:00-03:00' },
          { nombre: 'PROG3 C1', ultimoCorte: null },
        ]}
      />,
    );
    const boton = screen.getByRole('button', { name: /2 comisiones sin datos recientes/ });
    fireEvent.click(boton);
    await waitFor(() => {
      expect(screen.getByText(/PROG1 C2: último corte 10\/11\/2026 09:00/)).toBeInTheDocument();
    });
    expect(screen.getByText(/PROG3 C1: sin cortes/)).toBeInTheDocument();
    expect(screen.getByText(/UTC-03:00/)).toBeInTheDocument();
    await verificarAccesibilidad(container);
  });

  it('sin ningún corte muestra «Sin datos»', () => {
    renderizar(<ChipFrescura ultimoCorte={null} desactualizadas={[]} />);
    expect(screen.getByText('Sin datos')).toBeInTheDocument();
  });
});

describe('FiltrosActivos', () => {
  const FILTROS = [{ clave: 'carrera', etiqueta: 'Carrera', valor: 'TUP', tipo: 'filtro' as const }];
  const SELECCIONES = [{ clave: 'x.comision', etiqueta: 'Comisión', valor: 'C3', tipo: 'seleccion' as const }];

  it('muestra chips removibles y los botones de limpieza', async () => {
    const alQuitar = vi.fn();
    const alLimpiarSeleccion = vi.fn();
    const { container } = renderizar(
      <FiltrosActivos filtros={FILTROS} selecciones={SELECCIONES} conteo={{ cantidad: 4, etiqueta: 'comisiones' }} alQuitar={alQuitar} alLimpiarSeleccion={alLimpiarSeleccion} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Comisión: C3' }));
    expect(alQuitar).toHaveBeenCalledWith(SELECCIONES[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar selección' }));
    expect(alLimpiarSeleccion).toHaveBeenCalled();
    expect(screen.getByText('4 comisiones')).toBeInTheDocument();
    await verificarAccesibilidad(container);
  });

  it('con cero resultados nombra los filtros responsables y ofrece «Limpiar filtros»', async () => {
    const alLimpiarFiltros = vi.fn();
    const { container } = renderizar(
      <FiltrosActivos
        filtros={FILTROS}
        selecciones={SELECCIONES}
        conteo={{ cantidad: 0, etiqueta: 'comisiones' }}
        alQuitar={vi.fn()}
        alLimpiarFiltros={alLimpiarFiltros}
      />,
    );
    expect(screen.getByText('Ningún resultado con estos filtros')).toBeInTheDocument();
    expect(screen.getAllByText('Carrera: TUP').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(alLimpiarFiltros).toHaveBeenCalled();
    await verificarAccesibilidad(container);
  });
});

describe('Anuncios y salto al contenido', () => {
  function Emisor() {
    const anunciar = useAnunciar();
    return (
      <button
        type="button"
        onClick={() => {
          anunciar('Mostrando 4 comisiones');
        }}
      >
        Anunciar
      </button>
    );
  }

  it('la región aria-live anuncia el mensaje', () => {
    vi.useFakeTimers();
    renderizar(
      <ProveedorAnuncios>
        <Emisor />
      </ProveedorAnuncios>,
    );
    expect(screen.getByTestId('region-anuncios')).toHaveAttribute('aria-live', 'polite');
    fireEvent.click(screen.getByRole('button', { name: 'Anunciar' }));
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(screen.getByTestId('region-anuncios')).toHaveTextContent('Mostrando 4 comisiones');
    vi.useRealTimers();
  });

  it('sin proveedor useAnunciar no hace nada', () => {
    renderizar(<Emisor />);
    expect(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Anunciar' }));
    }).not.toThrow();
  });

  it('«Saltar al contenido» enfoca el contenido sin cambiar el hash de la ruta', () => {
    window.location.hash = '#/panorama';
    renderizar(
      <>
        <SaltarAlContenido />
        <main id="contenido-principal">Contenido</main>
      </>,
    );
    fireEvent.click(screen.getByRole('link', { name: 'Saltar al contenido' }));
    expect(document.activeElement).toBe(document.getElementById('contenido-principal'));
    expect(window.location.hash).toBe('#/panorama');
  });
});
