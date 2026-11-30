import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { verificarAccesibilidad } from '../../../pruebas/axe';
import definicion from '../index';
import { calcularPivot, crearConjuntoDeFuente } from '../pivot/calcular';
import { PLANTILLAS } from '../pivot/plantillas';
import { entornoDeFuente, fuenteDelSeed } from './ayudasExplorador';
import { montarExplorador } from './montaje';

vi.mock('../../../ui/echarts', () => ({
  echarts: {
    init: () => ({ setOption: vi.fn(), on: vi.fn(), resize: vi.fn(), dispose: vi.fn(), renderToSVGString: () => '<svg width="900" height="460"></svg>' }),
  },
}));

const entorno = entornoDeFuente();

async function plantilla(titulo: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: titulo }));
  return screen.findByRole('table', { name: 'Tabla dinámica' });
}

function textos(tabla: HTMLElement): string[][] {
  return within(tabla)
    .getAllByRole('row')
    .map((fila) => [...fila.querySelectorAll('th, td')].map((c) => c.textContent.trim()));
}

async function mover(campo: string, a: string): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: `Mover ${campo}` }));
  fireEvent.click(await screen.findByRole('menuitem', { name: new RegExp(`^Mover a ${a}`) }));
  // El menú se cierra con una transición: hay que esperarla antes de abrir otro.
  await waitFor(() => {
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
}

describe('Explorador: definición', { timeout: 90_000 }, () => {
  it('se registra en el rango de exploración con ruta propia y carga diferida', () => {
    expect(definicion.id).toBe('explorador');
    expect(definicion.ruta).toBe('/explorador');
    expect(definicion.orden).toBe(40);
    expect(definicion.titulo).toBe('Explorador');
  });
});

describe('Explorador: plantillas y tabla', { timeout: 90_000 }, () => {
  it('una plantilla carga fuente, zonas y medidas y muestra la tabla enseguida, con los valores del seed', async () => {
    montarExplorador();
    const tabla = await plantilla('Entregas por comisión y actividad');
    const config = PLANTILLAS[0]?.config();
    if (config === undefined) throw new Error('Sin plantilla');
    const esperado = calcularPivot(crearConjuntoDeFuente(fuenteDelSeed('resultados', entorno).filas), config);
    const filas = textos(tabla);
    // Encabezados: tipos de actividad y total.
    expect(filas[0]).toContain('tp');
    expect(filas[0]).toContain('Total');
    const primera = esperado.filas[0];
    expect(primera).toBeDefined();
    const fila = within(tabla).getByRole('row', { name: new RegExp(`^${primera?.etiqueta ?? ''}`) });
    const valorTotal = primera?.celdas[primera.celdas.length - 1];
    expect(within(fila).getAllByRole('cell').at(-1)?.textContent).toBe(`${(valorTotal ?? 0).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`);
    // Las zonas muestran lo cargado.
    const filasZona = screen.getByRole('group', { name: 'Filas' });
    expect(within(filasZona).getByText('Comisión')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Columnas' })).getByText('Tipo de actividad')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Medidas' })).getByRole('combobox', { name: 'Tipo de la medida 1' })).toHaveValue('promedio');
    // El gráfico asociado también está.
    expect(await screen.findByRole('figure', { name: /% entregadas por comisión/i })).toBeInTheDocument();
  });

  it('se arma una tabla solo con los menús «Mover a…» (sin arrastrar)', async () => {
    montarExplorador();
    await mover('Materia', 'filas');
    await mover('Tipo de actividad', 'columnas');
    const tabla = await screen.findByRole('table', { name: 'Tabla dinámica' });
    const filas = textos(tabla);
    expect(filas[0]).toContain('tp');
    expect(filas.some((f) => f[0]?.startsWith('PROG1') === true)).toBe(true);
    // Medida: promedio de la nota con el selector.
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de la medida 1' }), { target: { value: 'promedio' } });
    expect(screen.getByRole('combobox', { name: 'Campo de la medida 1' })).toBeInTheDocument();
    // Quitar un campo desde su zona.
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Materia de filas' }));
    await waitFor(() => {
      expect(within(screen.getByRole('group', { name: 'Filas' })).queryByText('Materia')).not.toBeInTheDocument();
    });
  });

  it('el menú de un campo ya colocado ofrece quitarlo de su zona', async () => {
    montarExplorador();
    await plantilla('Entregas por comisión y actividad');
    fireEvent.click(await screen.findByRole('button', { name: 'Mover Tipo de actividad' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Quitar de columnas' }));
    await waitFor(() => {
      expect(within(screen.getByRole('group', { name: 'Columnas' })).queryByText('Tipo de actividad')).not.toBeInTheDocument();
    });
    expect(within(screen.getByRole('group', { name: 'Filas' })).getByText('Comisión')).toBeInTheDocument();
  });

  it('no deja agregar una cuarta dimensión a las filas y explica el límite', async () => {
    montarExplorador();
    for (const campo of ['Materia', 'Comisión', 'Tipo de actividad']) await mover(campo, 'filas');
    await mover('Entrega', 'filas');
    expect(await screen.findByText(/Las filas admiten hasta 3 dimensiones/)).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Filas' })).queryByText('Entrega')).not.toBeInTheDocument();
  });

  it('una medida numérica no se puede llevar a las filas y una dimensión no se puede medir', async () => {
    montarExplorador();
    fireEvent.click(await screen.findByRole('button', { name: 'Mover Nota' }));
    expect(await screen.findByRole('menuitem', { name: /Mover a filas/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('Es una medida numérica').length).toBeGreaterThan(0);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Mover Comisión' }));
    const medir = await screen.findByRole('menuitem', { name: /Mover a medidas/ });
    expect(medir).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Las dimensiones se cuentan, no se miden')).toBeInTheDocument();
  });

  it('al cambiar de fuente conserva los campos comunes y avisa de lo que se pierde', async () => {
    montarExplorador();
    await plantilla('Entregas por comisión y actividad');
    fireEvent.change(screen.getByRole('combobox', { name: 'Fuente de datos' }), { target: { value: 'indicadores' } });
    const aviso = await screen.findByText(/Al cambiar de fuente se quitaron los campos que no existen en ella/);
    expect(aviso.textContent).toMatch(/tipo_actividad/);
    expect(aviso.textContent).toMatch(/es_entregada/);
    const filasZona = screen.getByRole('group', { name: 'Filas' });
    expect(within(filasZona).getByText('Comisión')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Columnas' })).queryByText('Tipo de actividad')).not.toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Tabla dinámica' })).toBeInTheDocument();
  });

  it('el porcentaje del total de fila suma 100 % en cada fila', async () => {
    montarExplorador();
    await mover('Comisión', 'filas');
    await mover('Entrega', 'columnas');
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de la medida 1' }), { target: { value: 'porcentaje' } });
    fireEvent.change(await screen.findByRole('combobox', { name: 'Base del porcentaje 1' }), { target: { value: 'fila' } });
    const tabla = await screen.findByRole('table', { name: 'Tabla dinámica' });
    const encabezados = textos(tabla)[0] ?? [];
    expect(encabezados).toEqual(expect.arrayContaining(['Entregada', 'Sin entrega', 'Total']));
    const fila = within(tabla).getAllByRole('row').find((f) => within(f).queryAllByRole('rowheader').length > 0 && f.textContent.includes('Comisión 1'));
    if (fila === undefined) throw new Error('No se encontró la fila');
    const numeros = within(fila).getAllByRole('cell').map((c) => Number(c.textContent.replace(/[^\d,]/g, '').replace(',', '.')));
    const total = numeros.at(-1);
    expect(total).toBe(100);
    expect(numeros.slice(0, -1).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 0);
  });

  it('el color condicional mantiene el valor visible y muestra la leyenda con los extremos', async () => {
    montarExplorador();
    await plantilla('Entregas por comisión y actividad');
    expect(await screen.findByRole('group', { name: /Leyenda de color/ })).toBeInTheDocument();
    const celdas = within(screen.getByRole('table', { name: 'Tabla dinámica' })).getAllByRole('cell');
    const coloreadas = celdas.filter((c) => c.getAttribute('style')?.includes('background'));
    expect(coloreadas.length).toBeGreaterThan(5);
    expect(coloreadas.every((c) => /\d/.test(c.textContent))).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Color condicional' }));
    await waitFor(() => {
      expect(screen.queryByRole('group', { name: /Leyenda de color/ })).not.toBeInTheDocument();
    });
  });

  it('no tiene violaciones de accesibilidad con la tabla y el gráfico armados', async () => {
    const { container } = montarExplorador();
    await plantilla('Aprobados por tipo y materia');
    await screen.findByRole('figure');
    await verificarAccesibilidad(container);
  });
});
