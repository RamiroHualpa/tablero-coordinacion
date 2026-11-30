import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderizar } from '../../../pruebas/renderizar';
import { DialogoExportar } from '../componentes/DialogoExportar';
import type { DatosDocumentacion } from '../exportacion/documentacion';
import type { ResultadoPivot } from '../pivot/calcular';
import { configVacia } from '../pivot/config';
import { entornoDeFuente } from './ayudasExplorador';
import { montarExplorador } from './montaje';

vi.mock('../../../ui/echarts', () => ({
  echarts: {
    init: () => ({ setOption: vi.fn(), on: vi.fn(), resize: vi.fn(), dispose: vi.fn(), renderToSVGString: () => '<svg width="900" height="460"></svg>' }),
  },
}));

interface Descarga {
  nombre: string;
  blob: Blob;
}

let descargas: Descarga[] = [];
const bloques = new Map<string, Blob>();

beforeEach(() => {
  descargas = [];
  bloques.clear();
  let n = 0;
  URL.createObjectURL = vi.fn((blob: Blob) => {
    const url = `blob:prueba/${String(++n)}`;
    bloques.set(url, blob);
    return url;
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    const blob = bloques.get(this.href);
    if (blob !== undefined) descargas.push({ nombre: this.download, blob });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

function leer(blob: Blob): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => {
      resolver(typeof lector.result === 'string' ? lector.result : '');
    };
    lector.onerror = () => {
      rechazar(new Error('No se pudo leer'));
    };
    lector.readAsText(blob);
  });
}

function leerBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => {
      resolver(new Uint8Array(lector.result as ArrayBuffer));
    };
    lector.onerror = () => {
      rechazar(new Error('No se pudo leer'));
    };
    lector.readAsArrayBuffer(blob);
  });
}

async function plantilla(titulo: string): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: titulo }));
  await screen.findByRole('table', { name: 'Tabla dinámica' });
}

async function abrirExportar(): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
  return screen.findByRole('dialog', { name: 'Exportar la tabla' });
}

describe('exportación desde la pantalla', { timeout: 90_000 }, () => {
  it('CSV regional: se descarga con BOM, separador «;», coma decimal, nombre con la fecha y sin red', async () => {
    const red = vi.fn(() => Promise.reject(new Error('sin red')));
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = red;
    montarExplorador();
    await plantilla('Entregas por comisión y actividad');
    const dialogo = await abrirExportar();
    expect(within(dialogo).getByRole('radio', { name: /CSV regional/ })).toBeChecked();
    expect(within(dialogo).getByText(/Comisiones de PROG1 2026-2C: 4 de 4/)).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Descargar' }));
    await waitFor(() => {
      expect(descargas).toHaveLength(1);
    });
    const descarga = descargas[0];
    expect(descarga?.nombre).toBe('explorador_sin-guardar_2026-11-21.csv');
    const texto = await leer(descarga?.blob ?? new Blob());
    // Al leer, el navegador quita la marca de orden de bytes: se comprueba en los bytes del archivo.
    expect([...(await leerBytes(descarga?.blob ?? new Blob())).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lineas = texto.split('\r\n').filter((l) => l !== '');
    expect(lineas[0]).toMatch(/^Comisión;tp;/);
    expect(lineas[0]?.split(';').at(-1)).toBe('Total');
    expect(lineas[1]).toMatch(/^PROG1 · Comisión 1;\d+,\d;/);
    expect(lineas.at(-1)).toMatch(/^Total;/);
    expect(new Set(lineas.map((l) => l.split(';').length)).size).toBe(1);
    expect(await screen.findByText('Se descargó explorador_sin-guardar_2026-11-21.csv.')).toBeInTheDocument();
    expect(red).not.toHaveBeenCalled();
    globalThis.fetch = fetchOriginal;
  });

  it('CSV estándar y XLSX salen de la misma tabla', async () => {
    montarExplorador();
    await plantilla('Aprobados por tipo y materia');
    let dialogo = await abrirExportar();
    fireEvent.click(within(dialogo).getByRole('radio', { name: /CSV estándar/ }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Descargar' }));
    await waitFor(() => {
      expect(descargas).toHaveLength(1);
    });
    const estandar = (await leer(descargas[0]?.blob ?? new Blob())).split('\r\n');
    expect(estandar[0]).toMatch(/^Materia,tp,/);
    expect(estandar[1]).toMatch(/^PROG1,\d+\.\d,/);

    dialogo = screen.getByRole('dialog', { name: 'Exportar la tabla' });
    fireEvent.click(within(dialogo).getByRole('radio', { name: /.xlsx/ }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Descargar' }));
    await waitFor(() => {
      expect(descargas).toHaveLength(2);
    });
    expect(descargas[1]?.nombre).toBe('explorador_sin-guardar_2026-11-21.xlsx');
    const archivos = unzipSync(await leerBytes(descargas[1]?.blob ?? new Blob()));
    const libro = strFromU8(archivos['xl/workbook.xml'] ?? new Uint8Array());
    expect([...libro.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1])).toEqual(['Tabla', 'Filtros', 'Notas']);
  });

  it('avisa que los números pueden estar incompletos cuando la carga quedó a medias, y deja continuar', async () => {
    montarExplorador({
      fallar: (info) => (info.tabla === 'resultado' && !info.head && info.numero >= 2 ? { message: 'Se cortó', code: null, esRed: true } : null),
    });
    await plantilla('Entregas por comisión y actividad');
    await screen.findByText('La carga quedó incompleta', undefined, { timeout: 15_000 });
    const dialogo = await abrirExportar();
    expect(within(dialogo).getByText('Datos incompletos')).toBeInTheDocument();
    expect(within(dialogo).getByText(/pueden estar incompletos/)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Descargar' })).toBeEnabled();
  }, 40_000);

  it('el PNG del gráfico lleva el título, los filtros activos y la fecha del corte', async () => {
    const imagenes: string[] = [];
    class ImagenFalsa {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(valor: string) {
        imagenes.push(decodeURIComponent(valor.replace('data:image/svg+xml;charset=utf-8,', '')));
        queueMicrotask(() => {
          this.onload?.();
        });
      }
    }
    const imagenOriginal = globalThis.Image;
    globalThis.Image = ImagenFalsa as unknown as typeof Image;
    const contexto = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(contexto as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((alTerminar, tipo) => {
      alTerminar(new Blob(['png'], { type: tipo ?? 'image/png' }));
    });
    montarExplorador({ ruta: '/explorador?carrera=TUP' });
    await plantilla('Entregas por comisión y actividad');
    fireEvent.click(await screen.findByRole('button', { name: 'Descargar imagen' }));
    await waitFor(() => {
      expect(descargas).toHaveLength(1);
    });
    expect(descargas[0]?.nombre).toBe('explorador_sin-guardar_2026-11-21.png');
    expect(descargas[0]?.blob.type).toBe('image/png');
    expect(contexto.drawImage).toHaveBeenCalledTimes(1);
    const svg = imagenes[0] ?? '';
    expect(svg).toContain('% entregadas por comisión');
    expect(svg).toContain('Filtros: Carrera: TUP');
    expect(svg).toMatch(/Datos al \d{2}\/\d{2}\/2026 \d{2}:\d{2}/);
    globalThis.Image = imagenOriginal;
  });
});

function resultadoGrande(filas: number, columnas: number): ResultadoPivot {
  return {
    filasDim: ['comision'],
    columnasDim: ['actividad'],
    medidas: [{ indice: 0, etiqueta: 'Conteo', formato: 'entero', excluidos: 0, campo: null }],
    columnas: Array.from({ length: columnas }, (_v, i) => ({ id: `c${String(i)}`, ruta: [`A${String(i)}`], medida: 0, total: false })),
    filas: Array.from({ length: filas }, (_v, i) => ({
      id: `dato:${String(i)}`,
      tipo: 'dato' as const,
      ruta: [`C${String(i)}`],
      etiqueta: `C${String(i)}`,
      celdas: Array.from({ length: columnas }, () => 1),
    })),
    rangos: [null],
    filasEntrada: filas,
    totalCeldas: filas * columnas,
  };
}

function documentacionMinima(): DatosDocumentacion {
  const entorno = entornoDeFuente();
  return {
    config: configVacia('resultados'),
    nombreVista: 'Grande',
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

describe('diálogo de exportación', { timeout: 90_000 }, () => {
  it('rechaza una tabla de más de 100 000 celdas y sugiere agregar filtros', async () => {
    renderizar(
      <DialogoExportar abierto alCerrar={() => undefined} resultado={resultadoGrande(1001, 100)} config={configVacia('resultados')} documentacion={documentacionMinima()} />,
    );
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('La tabla es demasiado grande para exportar');
    expect(alerta).toHaveTextContent(/Agregá filtros/);
    expect(screen.getByRole('button', { name: 'Descargar' })).toBeDisabled();
  });

  it('una tabla que entra en el límite se puede descargar', async () => {
    renderizar(
      <DialogoExportar abierto alCerrar={() => undefined} resultado={resultadoGrande(10, 10)} config={configVacia('resultados')} documentacion={documentacionMinima()} />,
    );
    expect(await screen.findByRole('button', { name: 'Descargar' })).toBeEnabled();
    expect(screen.queryByText('La tabla es demasiado grande para exportar')).not.toBeInTheDocument();
  });
});
