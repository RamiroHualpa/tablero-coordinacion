import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ClienteDatos, Consulta } from '../../../datos/cliente';
import { montarExplorador } from './montaje';

vi.mock('../../../ui/echarts', () => ({
  echarts: {
    init: () => ({ setOption: vi.fn(), on: vi.fn(), resize: vi.fn(), dispose: vi.fn(), renderToSVGString: () => '<svg width="900" height="460"></svg>' }),
  },
}));

async function plantilla(titulo: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: titulo }));
  return screen.findByRole('table', { name: 'Tabla dinámica' });
}

const ubicacion = (): string => screen.getByTestId('ubicacion').textContent;

function filaDe(tabla: HTMLElement, texto: string): HTMLElement {
  const fila = within(tabla)
    .getAllByRole('row')
    .find((f) => f.querySelector('th[scope=row]')?.textContent.includes(texto) === true);
  if (fila === undefined) throw new Error(`No hay una fila con «${texto}»`);
  return fila;
}

describe('Explorador: selección cruzada entre tabla y gráfico', { timeout: 90_000 }, () => {
  it('un clic en una celda selecciona la combinación, resalta la fila y limita el gráfico', async () => {
    montarExplorador();
    const tabla = await plantilla('Entregas por comisión y actividad');
    const celda = within(tabla).getByRole('button', { name: /^PROG1 · Comisión 1 · tp · % entregadas: / });
    fireEvent.click(celda);
    await waitFor(() => {
      expect(ubicacion()).toContain('x.comision=');
    });
    expect(decodeURIComponent(ubicacion())).toContain('x.comision=PROG1 · Comisión 1');
    expect(decodeURIComponent(ubicacion())).toContain('x.tipo_actividad=tp');
    const elegida = filaDe(tabla, 'PROG1 · Comisión 1');
    expect(elegida).toHaveAttribute('data-seleccionada', 'true');
    // El resto de las comisiones se atenúa, sin desaparecer.
    expect(filaDe(tabla, 'PROG1 · Comisión 2').style.opacity).toBe('0.45');
    // El gráfico se limita a esa combinación: su tabla equivalente tiene una fila y una serie.
    expect(await screen.findByText(/El gráfico está limitado a la selección de la tabla/)).toBeInTheDocument();
    const grafico = screen.getByRole('figure');
    fireEvent.click(within(grafico).getByRole('button', { name: 'Ver como tabla' }));
    const equivalente = within(grafico).getByRole('table');
    expect(within(equivalente).getAllByRole('row')).toHaveLength(2);
    expect(within(equivalente).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Comisión', 'tp']);
    // Otro clic en la misma celda quita la selección.
    fireEvent.click(within(tabla).getByRole('button', { name: /^PROG1 · Comisión 1 · tp · % entregadas: / }));
    await waitFor(() => {
      expect(ubicacion()).not.toContain('x.');
    });
    expect(filaDe(tabla, 'PROG1 · Comisión 2').style.opacity).toBe('1');
  });

  it('Ctrl o Mayús suman encabezados a la selección', async () => {
    montarExplorador();
    const tabla = await plantilla('Entregas por comisión y actividad');
    fireEvent.click(within(tabla).getByRole('button', { name: 'tp' }));
    await waitFor(() => {
      expect(decodeURIComponent(ubicacion())).toContain('x.tipo_actividad=tp');
    });
    fireEvent.click(within(tabla).getByRole('button', { name: 'parcial' }), { shiftKey: true });
    await waitFor(() => {
      expect(decodeURIComponent(ubicacion())).toContain('x.tipo_actividad=tp,parcial');
    });
    fireEvent.click(within(tabla).getByRole('button', { name: 'cuestionario' }));
    await waitFor(() => {
      expect(decodeURIComponent(ubicacion())).toContain('x.tipo_actividad=cuestionario');
    });
    expect(decodeURIComponent(ubicacion())).not.toContain('tp,parcial');
  });

  it('un clic en el gráfico resalta la fila en la tabla sin limitar el propio gráfico', async () => {
    montarExplorador();
    const tabla = await plantilla('Entregas por comisión y actividad');
    const grafico = await screen.findByRole('figure');
    fireEvent.click(within(grafico).getByRole('button', { name: 'Ver como tabla' }));
    const equivalente = within(grafico).getByRole('table');
    const filasAntes = within(equivalente).getAllByRole('row').length;
    fireEvent.click(within(equivalente).getByRole('button', { name: 'PROG1 · Comisión 3' }));
    await waitFor(() => {
      expect(decodeURIComponent(ubicacion())).toContain('x.comision=PROG1 · Comisión 3');
    });
    expect(filaDe(tabla, 'PROG1 · Comisión 3')).toHaveAttribute('data-seleccionada', 'true');
    expect(filaDe(tabla, 'PROG1 · Comisión 1').style.opacity).toBe('0.45');
    // El gráfico conserva todas sus barras y marca la elegida.
    expect(within(within(screen.getByRole('figure')).getByRole('table')).getAllByRole('row')).toHaveLength(filasAntes);
    expect(within(screen.getByRole('figure')).getByRole('button', { name: 'PROG1 · Comisión 3' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/El gráfico está limitado/)).not.toBeInTheDocument();
  });
});

describe('Explorador: niveles de filas', { timeout: 90_000 }, () => {
  it('el doble clic en una fila de datos permite perforar con otra dimensión', async () => {
    montarExplorador();
    const tabla = await plantilla('Aprobados por tipo y materia');
    fireEvent.doubleClick(within(filaDe(tabla, 'PROG1')).getByRole('button', { name: 'PROG1' }));
    expect(await screen.findByText(/Elegí la dimensión que se agrega a las filas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Comisión' }));
    // La tabla ahora tiene dos niveles y queda limitada a PROG1.
    await waitFor(() => {
      expect(within(screen.getByRole('group', { name: 'Filas' })).getByText('Comisión')).toBeInTheDocument();
    });
    const nueva = await screen.findByRole('table', { name: 'Tabla dinámica' });
    const etiquetas = within(nueva)
      .getAllByRole('row')
      .map((f) => f.querySelector('th[scope=row]:last-of-type')?.textContent ?? '');
    expect(etiquetas.filter((e) => /Comisión \d/.test(e))).toHaveLength(4);
    expect(within(nueva).queryByText('PROG2', { exact: false })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Filtros de la tabla' })).toBeInTheDocument();
  });

  it('con tres dimensiones en las filas, perforar explica el límite', async () => {
    montarExplorador();
    for (const campo of ['Materia', 'Comisión', 'Tipo de actividad']) {
      fireEvent.click(await screen.findByRole('button', { name: `Mover ${campo}` }));
      fireEvent.click(await screen.findByRole('menuitem', { name: /^Mover a filas/ }));
      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      });
    }
    const tabla = await screen.findByRole('table', { name: 'Tabla dinámica' });
    const perforar = within(tabla).getAllByRole('button', { name: /^Perforar / })[0];
    if (perforar === undefined) throw new Error('No hay botones para perforar');
    fireEvent.click(perforar);
    expect(await screen.findByText(/Las filas ya tienen 3 dimensiones/)).toBeInTheDocument();
  });

  it('los subtotales aparecen por grupo y cada grupo se contrae y se expande', async () => {
    montarExplorador();
    await plantilla('Aprobados por tipo y materia');
    // Dos dimensiones en filas: materia y comisión.
    fireEvent.click(await screen.findByRole('button', { name: 'Mover Comisión' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /^Mover a filas/ }));
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('switch', { name: 'Subtotales' }));
    const tabla = await screen.findByRole('table', { name: 'Tabla dinámica' });
    await within(tabla).findByText('Subtotal PROG1');
    expect(within(tabla).getAllByText(/^Subtotal /)).toHaveLength(3);
    // Contraer PROG1: quedan solo su fila resumen y los demás grupos.
    fireEvent.click(within(tabla).getByRole('button', { name: 'Contraer PROG1' }));
    await waitFor(() => {
      expect(within(screen.getByRole('table', { name: 'Tabla dinámica' })).getByRole('button', { name: 'Expandir PROG1' })).toHaveAttribute('aria-expanded', 'false');
    });
    const contraida = screen.getByRole('table', { name: 'Tabla dinámica' });
    expect(within(contraida).queryByText('Subtotal PROG1')).not.toBeInTheDocument();
    expect(within(contraida).queryByRole('button', { name: 'PROG1 · Comisión 1' })).not.toBeInTheDocument();
    fireEvent.click(within(contraida).getByRole('button', { name: 'Expandir PROG1' }));
    expect(await within(screen.getByRole('table', { name: 'Tabla dinámica' })).findByText('Subtotal PROG1')).toBeInTheDocument();
  });

  it('el orden por valor se aplica y el control indica la dirección', async () => {
    montarExplorador();
    const tabla = await plantilla('Entregas por comisión y actividad');
    fireEvent.change(screen.getByRole('combobox', { name: 'Ordenar por' }), { target: { value: 'valor' } });
    fireEvent.change(await screen.findByRole('combobox', { name: 'Dirección' }), { target: { value: 'desc' } });
    const total = (t: HTMLElement): number[] =>
      within(t)
        .getAllByRole('row')
        .filter((f) => f.getAttribute('data-tipo') === 'dato')
        .map((f) => Number([...f.querySelectorAll('td')].at(-1)?.textContent.replace(/[^\d,]/g, '').replace(',', '.')));
    await waitFor(() => {
      const valores = total(screen.getByRole('table', { name: 'Tabla dinámica' }));
      expect(valores).toEqual([...valores].sort((a, b) => b - a));
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Dirección' }), { target: { value: 'asc' } });
    await waitFor(() => {
      const valores = total(screen.getByRole('table', { name: 'Tabla dinámica' }));
      expect(valores).toEqual([...valores].sort((a, b) => a - b));
    });
    expect(tabla).toBeDefined();
  });
});

/** Cliente que responde con una cantidad fija de filas al conteo (`head`) de una tabla. */
function conConteo(cliente: ClienteDatos, tabla: string, cantidad: number): ClienteDatos {
  const cabeza = {
    in: () => cabeza,
    eq: () => cabeza,
    then: (alCumplir: (r: unknown) => unknown) => Promise.resolve({ data: null, error: null, count: cantidad }).then(alCumplir),
  } as unknown as Consulta<unknown>;
  return {
    ...cliente,
    from: ((nombre: string) => {
      const base = cliente.from(nombre as 'resultado');
      if (nombre !== tabla) return base;
      return new Proxy(base, {
        get(destino, propiedad, receptor) {
          if (propiedad === 'select') {
            return (columnas?: string, opciones?: { head?: boolean }) => (opciones?.head === true ? cabeza : destino.select(columnas, opciones));
          }
          return Reflect.get(destino, propiedad, receptor) as unknown;
        },
      });
    }) as ClienteDatos['from'],
  };
}

describe('Explorador: carga de datos', { timeout: 90_000 }, () => {
  it('con más de 150 000 filas estimadas pide confirmación antes de cargar y ofrece restringir', async () => {
    const { espiado } = montarExplorador({ envolverCliente: (c) => conConteo(c, 'resultado', 200_000) });
    fireEvent.click(await screen.findByRole('button', { name: 'Entregas por comisión y actividad' }));
    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent(/Son muchos datos/);
    expect(aviso).toHaveTextContent(/unas 200\.000 filas/);
    expect(aviso).toHaveTextContent(/150\.000/);
    expect(screen.getByRole('button', { name: 'Limitar al periodo vigente' })).toBeInTheDocument();
    // Todavía no se pidió ningún resultado.
    await new Promise((r) => setTimeout(r, 300));
    expect(espiado.contar('resultado')).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cargar todo de todos modos' }));
    await within(await screen.findByRole('table', { name: 'Tabla dinámica' })).findByText('PROG1 · Comisión 1', { exact: false });
    expect(espiado.contar('resultado')).toBeGreaterThan(0);
    expect(screen.queryByText(/Son muchos datos/)).not.toBeInTheDocument();
  });

  it('carga progresiva: con una página que falla, la tabla se calcula con lo recibido y deja reintentar', async () => {
    montarExplorador({
      fallar: (info) => (info.tabla === 'resultado' && !info.head && info.numero >= 2 ? { message: 'Se cortó la conexión', code: null, esRed: true } : null),
    });
    const tabla = await plantilla('Entregas por comisión y actividad');
    expect(await screen.findByText('La carga quedó incompleta', undefined, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.getByText(/Se cortó la conexión/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    // La tabla se calculó con lo recibido: una parte de los 2688 resultados del seed.
    const descripcion = await screen.findByText(/ · [\d.]+ filas$/);
    const recibidas = Number(/ · ([\d.]+) filas$/.exec(descripcion.textContent)?.[1]?.replace('.', ''));
    expect(recibidas).toBeGreaterThan(500);
    expect(recibidas).toBeLessThanOrEqual(1000);
    expect(tabla).toBeDefined();
  }, 40_000);

  it('un tutor ve solo su comisión y nada de las demás', async () => {
    montarExplorador({ perfil: 'tutor' });
    const tabla = await plantilla('Entregas por comisión y actividad');
    const filas = within(tabla).getAllByRole('row').filter((f) => f.getAttribute('data-tipo') === 'dato');
    expect(filas).toHaveLength(1);
    expect(filas[0]?.querySelector('th')?.textContent).toContain('PROG1 · Comisión 1');
    expect(document.body.textContent).not.toMatch(/PROG[23] · Comisión/);
    expect(document.body.textContent).not.toMatch(/PROG1 · Comisión [234]/);
  });

  it('la fuente de indicadores se calcula con la serie de las comisiones', async () => {
    montarExplorador();
    const tabla = await plantilla('Deserción por comisión y semana');
    expect(within(tabla).getAllByRole('columnheader').some((h) => /^\d{4}-W\d{2}$/.test(h.textContent))).toBe(true);
    expect(screen.getByRole('combobox', { name: 'Fuente de datos' })).toHaveValue('indicadores');
  });
});
