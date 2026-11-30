import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderizar } from '../../../pruebas/renderizar';
import { DialogoExportar } from '../componentes/DialogoExportar';
import type { DatosDocumentacion } from '../exportacion/documentacion';
import type { ResultadoPivot } from '../pivot/calcular';
import { configVacia } from '../pivot/config';
import { entornoDeFuente } from './ayudasExplorador';

// La escritura del libro tarda: el indicador de progreso aparece si pasa el retardo y desaparece al terminar.
vi.mock('../exportacion/xlsx', async (importarOriginal) => {
  const original = await importarOriginal<typeof import('../exportacion/xlsx')>();
  return {
    ...original,
    escribirXlsx: async () => {
      await new Promise((r) => setTimeout(r, 400));
      return new Blob(['x']);
    },
  };
});

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:prueba');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const resultado: ResultadoPivot = {
  filasDim: ['comision'],
  columnasDim: [],
  medidas: [{ indice: 0, etiqueta: 'Conteo', formato: 'entero', excluidos: 0, campo: null }],
  columnas: [{ id: 'c', ruta: [], medida: 0, total: false }],
  filas: [{ id: 'dato:A', tipo: 'dato', ruta: ['A'], etiqueta: 'A', celdas: [1] }],
  rangos: [null],
  filasEntrada: 1,
  totalCeldas: 1,
};

function documentacion(): DatosDocumentacion {
  const entorno = entornoDeFuente();
  return {
    config: configVacia('resultados'),
    nombreVista: 'Lenta',
    catalogo: entorno.catalogo,
    globales: { carrera: [], campus: [], periodo: [], materia: [], tipo: [], desde: null, hasta: null },
    seleccion: {},
    comisionIds: entorno.contexto.comisionIds,
    comisionesConDatos: new Set<string>(),
    cortes: [],
    desactualizadas: [],
    cargaIncompleta: false,
    excluidos: [],
    rol: 'admin',
    ahora: new Date('2026-11-21T13:00:00Z'),
    vigente: '2026-2C',
  };
}

describe('exportación lenta', { timeout: 90_000 }, () => {
  it('muestra un indicador de progreso si tarda más del retardo y lo quita al terminar', async () => {
    renderizar(<DialogoExportar abierto alCerrar={() => undefined} resultado={resultado} config={configVacia('resultados')} documentacion={documentacion()} retardoProgresoMs={50} />);
    const dialogo = await screen.findByRole('dialog', { name: 'Exportar la tabla' });
    fireEvent.click(within(dialogo).getByRole('radio', { name: /\.xlsx/ }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Descargar' }));
    // findByRole ya falla si el indicador nunca aparece; puede desaparecer antes de un expect posterior.
    await within(dialogo).findByRole('status', { name: 'Generando el archivo' });
    await waitFor(() => {
      expect(within(dialogo).queryByRole('status', { name: 'Generando el archivo' })).not.toBeInTheDocument();
    });
    expect(await within(dialogo).findByText(/Se descargó explorador_Lenta_2026-11-21\.xlsx/)).toBeInTheDocument();
  });

  it('si termina antes del retardo no muestra el indicador', async () => {
    renderizar(<DialogoExportar abierto alCerrar={() => undefined} resultado={resultado} config={configVacia('resultados')} documentacion={documentacion()} retardoProgresoMs={5000} />);
    const dialogo = await screen.findByRole('dialog', { name: 'Exportar la tabla' });
    fireEvent.click(within(dialogo).getByRole('radio', { name: /\.xlsx/ }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Descargar' }));
    await within(dialogo).findByText(/Se descargó/);
    expect(within(dialogo).queryByRole('status', { name: 'Generando el archivo' })).not.toBeInTheDocument();
  });
});
