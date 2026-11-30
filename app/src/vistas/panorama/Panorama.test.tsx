import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { verificarAccesibilidad } from '../../pruebas/axe';
import { leerSeed } from '../../pruebas/ayudas';
import { formatearEntero, formatearPorcentaje } from '../../ui';
import { lunesDe } from '../_lectura/fechas';
import { comisionDe, comisionesDelSeed, montar, ultimosDelSeed } from '../_lectura/ayudasDePrueba';
import type { Montaje } from '../_lectura/ayudasDePrueba';
import definicion from './index';
import Panorama from './Panorama';
import { resumirIndicadores } from './logica';

vi.mock('../../ui/echarts', () => ({
  echarts: {
    init: () => ({ setOption: vi.fn(), on: vi.fn(), resize: vi.fn(), dispose: vi.fn() }),
  },
}));

const CRITICA = 0.15 - 1e-9;

async function cargar(opciones: Parameters<typeof montar>[1] = {}): Promise<Montaje> {
  const m = montar(<Panorama />, opciones);
  await screen.findByRole('group', { name: 'Indicadores principales' });
  return m;
}

function kpi(titulo: string): HTMLElement {
  return screen.getByRole('region', { name: titulo });
}

function celdasDelMapa(): HTMLElement[] {
  const mapa = screen.getByRole('region', { name: /por materia y comisión \(desplazable\)/ });
  return within(mapa).getAllByRole('button');
}

function celda(codigo: string, numero: number): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${codigo} · .*, Comisión ${String(numero)}: `) });
}

describe('Panorama: definición', () => {
  it('se registra como vista de inicio en el rango de lectura', () => {
    expect(definicion.id).toBe('panorama');
    expect(definicion.ruta).toBe('/');
    expect(definicion.orden).toBeGreaterThanOrEqual(10);
    expect(definicion.orden).toBeLessThanOrEqual(19);
  });
});

describe('Panorama: KPI', () => {
  it('suma los últimos indicadores de las 12 comisiones y no cuenta como 0 % a la que no tiene datos', async () => {
    const { seed } = await cargar();
    const ultimos = [...ultimosDelSeed(seed).values()];
    const esperado = resumirIndicadores(ultimos);
    expect(ultimos).toHaveLength(11); // PROG3 comisión 4 no tiene ningún indicador
    expect(seed.tablas.comision).toHaveLength(12);

    const suma = (campo: 'matriculados' | 'activos' | 'en_riesgo' | 'inactivos'): number =>
      ultimos.reduce((total, f) => total + f[campo], 0);
    expect(kpi('Matriculados')).toHaveTextContent(formatearEntero(suma('matriculados')));
    expect(kpi('Matriculados')).toHaveTextContent('11 de 12 comisiones con datos');
    expect(kpi('Activos')).toHaveTextContent(formatearEntero(suma('activos')));
    expect(kpi('En riesgo')).toHaveTextContent(formatearEntero(suma('en_riesgo')));
    expect(kpi('Inactivos')).toHaveTextContent(formatearEntero(suma('inactivos')));

    // Las tasas salen de las sumas de recuentos, no de promediar tasas.
    const base = ultimos.reduce((t, f) => t + (f.base_inicial ?? 0), 0);
    const desertores = ultimos.reduce((t, f) => t + (f.desertores ?? 0), 0);
    expect(kpi('Tasa de deserción')).toHaveTextContent(formatearPorcentaje(desertores / base));
    expect(kpi('Tasa de deserción')).toHaveTextContent(`${String(desertores)} de ${String(base)} de la base inicial`);
    expect(esperado.tasaDesercion).toBeCloseTo(desertores / base, 12);
    const esperadas = ultimos.reduce((t, f) => t + (f.entregas_esperadas ?? 0), 0);
    const hechas = ultimos.reduce((t, f) => t + (f.entregas_hechas ?? 0), 0);
    expect(kpi('Entregas al día')).toHaveTextContent(formatearPorcentaje(hechas / esperadas));
    const pendientes = ultimos.reduce((t, f) => t + (f.correccion_pendiente ?? 0), 0);
    expect(kpi('Corrección pendiente')).toHaveTextContent(formatearEntero(pendientes));
  });

  it('el KPI de deserción lleva nivel con texto además del color', async () => {
    const { seed } = await cargar();
    const ultimos = [...ultimosDelSeed(seed).values()];
    const tasa =
      ultimos.reduce((t, f) => t + (f.desertores ?? 0), 0) / ultimos.reduce((t, f) => t + (f.base_inicial ?? 0), 0);
    const texto = tasa >= CRITICA ? 'Crítico' : tasa >= 0.1 - 1e-9 ? 'Atención' : 'Sin problemas';
    expect(kpi('Tasa de deserción')).toHaveTextContent(texto);
  });

  it('con filtros suma solo las comisiones del dictado (materia PROG1)', async () => {
    const { seed } = await cargar({ ruta: '/?materia=PROG1' });
    const ids = new Set(comisionesDelSeed(seed).filter((c) => c.codigoMateria === 'PROG1').map((c) => c.comision.id));
    const ultimos = [...ultimosDelSeed(seed).values()].filter((f) => ids.has(f.comision_id));
    expect(ids.size).toBe(4);
    expect(kpi('Matriculados')).toHaveTextContent(formatearEntero(ultimos.reduce((t, f) => t + f.matriculados, 0)));
    expect(kpi('Matriculados')).toHaveTextContent('4 de 4 comisiones con datos');
    expect(celdasDelMapa()).toHaveLength(4);
  });
});

describe('Panorama: mapa de calor', () => {
  it('marca como críticas las comisiones con deserción desde el 15 % y como aviso las de 10 % a 15 %', async () => {
    const { seed } = await cargar();
    const ultimos = ultimosDelSeed(seed);
    let criticas = 0;
    let avisos = 0;
    for (const c of comisionesDelSeed(seed)) {
      const tasa = ultimos.get(c.comision.id)?.tasa_desercion ?? null;
      const boton = screen.getByRole('button', {
        name: new RegExp(`^${c.codigoMateria} · .*, ${c.comision.nombre}: `),
      });
      if (tasa === null) {
        expect(boton).toHaveTextContent('—');
        expect(boton).toHaveAccessibleName(/sin datos$/);
      } else if (tasa >= CRITICA) {
        criticas += 1;
        expect(boton).toHaveAccessibleName(/nivel Crítico$/);
        expect(boton).toHaveTextContent(formatearPorcentaje(tasa));
        expect(boton).toHaveTextContent('■');
      } else if (tasa >= 0.1 - 1e-9) {
        avisos += 1;
        expect(boton).toHaveAccessibleName(/nivel Atención$/);
        expect(boton).toHaveTextContent('▲');
      } else {
        expect(boton).toHaveAccessibleName(/nivel Sin problemas$/);
      }
    }
    expect(criticas).toBe(5);
    expect(avisos).toBeGreaterThanOrEqual(1);
    // Críticas conocidas del seed: 18,2 % (PROG1 C1 y PROG3 C2), 15,8 % (PROG2 C4) y dos justo en 15 %.
    for (const [codigo, numero] of [['PROG1', 1], ['PROG3', 2], ['PROG2', 4], ['PROG2', 2], ['PROG1', 4]] as const) {
      expect(celda(codigo, numero)).toHaveAccessibleName(/nivel Crítico$/);
    }
  });

  it('una comisión sin datos queda «sin datos» y no cuenta como 0 %', async () => {
    await cargar();
    const vacia = celda('PROG3', 4);
    expect(vacia).toHaveAccessibleName(/PROG3.*Comisión 4: sin datos$/);
    expect(vacia).toHaveTextContent('—');
    expect(vacia).not.toHaveTextContent('0');
  });

  it('el selector de medida cambia el mapa a entregas al día', async () => {
    const { seed } = await cargar();
    fireEvent.click(screen.getByRole('radio', { name: 'Entregas al día' }));
    await screen.findByRole('region', { name: 'Entregas al día por materia y comisión (desplazable)' });
    const comision = comisionDe(seed, 'PROG1', 1);
    const fraccion = ultimosDelSeed(seed).get(comision.comision.id)?.entregas_al_dia ?? null;
    expect(fraccion).not.toBeNull();
    expect(celda('PROG1', 1)).toHaveTextContent(formatearPorcentaje(fraccion));
    expect(screen.getByRole('heading', { name: 'Tendencia semanal: entregas al día' })).toBeInTheDocument();
  });
});

describe('Panorama: selección cruzada', () => {
  it('un clic en una celda limita KPI, tendencia y alertas a esa comisión, sin filtrar al mapa; otro clic la quita', async () => {
    const { seed } = await cargar();
    const c = comisionDe(seed, 'PROG1', 1);
    const indicador = ultimosDelSeed(seed).get(c.comision.id);
    const alertasDeLaComision = seed.tablas.alerta.filter(
      (a) => ['abierta', 'en_revision'].includes(a.estado) && a.ambito === 'comision' && a.ambito_id === c.comision.id,
    );
    expect(alertasDeLaComision.length).toBeGreaterThan(0);
    const filasAlertas = (): HTMLElement[] =>
      within(screen.getByRole('table', { name: 'Alertas abiertas' })).getAllByRole('row').slice(1);
    const totalAlertas = filasAlertas().length;
    const abiertas = seed.tablas.alerta.filter((a) => ['abierta', 'en_revision'].includes(a.estado));
    expect(totalAlertas).toBe(abiertas.length);

    fireEvent.click(celda('PROG1', 1));
    await waitFor(() => {
      expect(kpi('Matriculados')).toHaveTextContent('1 de 1 comisiones con datos');
    });
    expect(kpi('Matriculados')).toHaveTextContent(formatearEntero(indicador?.matriculados ?? 0));
    expect(filasAlertas()).toHaveLength(alertasDeLaComision.length);
    // El mapa no se filtra a sí mismo: siguen las 12 comisiones, con la elegida resaltada.
    expect(celdasDelMapa()).toHaveLength(12);
    expect(celda('PROG1', 1)).toHaveAttribute('aria-pressed', 'true');
    expect(celda('PROG1', 2)).toHaveAttribute('aria-pressed', 'false');
    // Segundo control: abrir la comisión.
    const abrir = screen.getByRole('link', { name: 'Abrir comisión PROG1 · Comisión 1' });
    expect(abrir.getAttribute('href')).toContain(`/comision/${c.comision.id}`);
    expect(abrir.getAttribute('href')).not.toContain('x.');

    fireEvent.click(celda('PROG1', 1));
    await waitFor(() => {
      expect(kpi('Matriculados')).toHaveTextContent('11 de 12 comisiones con datos');
    });
    expect(filasAlertas()).toHaveLength(totalAlertas);
    expect(screen.queryByRole('link', { name: /Abrir comisión/ })).not.toBeInTheDocument();
  });

  it('la tendencia se limita a la comisión elegida y Ctrl + clic suma otra', async () => {
    const { seed } = await cargar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver como tabla' }));
    const tabla = (): HTMLElement => screen.getByRole('table', { name: /Tendencia semanal: deserción: tabla equivalente/ });
    const ultimaFila = (): string => {
      const filas = within(tabla()).getAllByRole('row');
      return filas[filas.length - 1]?.textContent ?? '';
    };
    const semanas = new Set(seed.tablas.indicador_comision.map((i) => lunesDe(i.fecha)));
    expect(within(tabla()).getAllByRole('row')).toHaveLength(semanas.size + 1);
    const todas = ultimaFila();

    const c1 = comisionDe(seed, 'PROG1', 1);
    const tasa1 = ultimosDelSeed(seed).get(c1.comision.id)?.tasa_desercion ?? 0;
    fireEvent.click(celda('PROG1', 1));
    await waitFor(() => {
      expect(ultimaFila()).not.toBe(todas);
    });
    expect(ultimaFila()).toContain(formatearPorcentaje(Math.round(tasa1 * 1000) / 1000));
    expect(ultimaFila()).toContain('1'); // una comisión aporta

    const c2 = comisionDe(seed, 'PROG3', 2);
    fireEvent.click(celda('PROG3', 2), { ctrlKey: true });
    await waitFor(() => {
      expect(kpi('Matriculados')).toHaveTextContent('2 de 2 comisiones con datos');
    });
    const ultimos = ultimosDelSeed(seed);
    const dos = resumirIndicadores([c1, c2].flatMap((c) => ultimos.get(c.comision.id) ?? []));
    expect(kpi('Matriculados')).toHaveTextContent(formatearEntero(dos.matriculados));
  });
});

describe('Panorama: tendencia y alertas', () => {
  it('la tendencia tiene su tabla equivalente con una fila por semana', async () => {
    const { seed } = await cargar();
    fireEvent.click(screen.getByRole('button', { name: 'Ver como tabla' }));
    const tabla = screen.getByRole('table', { name: /Tendencia semanal: deserción: tabla equivalente/ });
    const semanas = new Set(seed.tablas.indicador_comision.map((i) => lunesDe(i.fecha)));
    expect(within(tabla).getAllByRole('row')).toHaveLength(semanas.size + 1);
    // La última semana coincide con la tasa del KPI (mismos recuentos).
    const ultimos = [...ultimosDelSeed(seed).values()];
    const fraccion = ultimos.reduce((t, f) => t + (f.desertores ?? 0), 0) / ultimos.reduce((t, f) => t + (f.base_inicial ?? 0), 0);
    const filas = within(tabla).getAllByRole('row');
    expect(filas[filas.length - 1]).toHaveTextContent(formatearPorcentaje(Math.round(fraccion * 1000) / 1000));
  });

  it('lista las alertas abiertas o en revisión, las críticas primero, sin controles de gestión', async () => {
    const { seed } = await cargar();
    const tabla = screen.getByRole('table', { name: 'Alertas abiertas' });
    const filas = within(tabla).getAllByRole('row').slice(1);
    const abiertas = seed.tablas.alerta.filter((a) => ['abierta', 'en_revision'].includes(a.estado));
    expect(filas).toHaveLength(abiertas.length);
    const niveles = filas.map((f) => (within(f).queryByText(/Crítico/) === null ? 'aviso' : 'critica'));
    const primeraAviso = niveles.indexOf('aviso');
    expect(primeraAviso).toBeGreaterThan(0);
    expect(niveles.slice(primeraAviso)).not.toContain('critica');
    expect(within(tabla).queryAllByRole('combobox')).toHaveLength(0);
    expect(within(tabla).queryAllByRole('button')).toHaveLength(0);
    const encabezados = within(tabla).getAllByRole('columnheader').map((h) => h.textContent);
    expect(encabezados).toEqual(['Nivel', 'Tipo', 'Ámbito', 'Valor', 'Umbral', 'Estado', 'Abierta']);
    // La alerta de una comisión enlaza a su vista.
    expect(within(tabla).getAllByRole('link', { name: /^PROG\d · Comisión \d$/ }).length).toBeGreaterThan(0);
  });

  it('muestra la frescura: las tres comisiones sin datos recientes del seed', async () => {
    await cargar();
    const lista = await screen.findByRole('list', { name: 'Comisiones sin datos recientes' });
    const items = within(lista).getAllByRole('listitem').map((i) => i.textContent);
    expect(items).toHaveLength(3);
    expect(items.join('|')).toMatch(/PROG1 · Comisión 3: último corte 30\/10/);
    expect(items.join('|')).toMatch(/PROG2 · Comisión 2: último corte 13\/11/);
    expect(items.join('|')).toMatch(/PROG3 · Comisión 4: sin cortes cargados/);
  });
});

describe('Panorama: alcance, estados y accesibilidad', () => {
  it('un tutor ve solo su comisión', async () => {
    const { seed } = await cargar({ perfil: 'tutor' });
    expect(celdasDelMapa()).toHaveLength(1);
    const propia = comisionDe(seed, 'PROG1', 1);
    expect(kpi('Matriculados')).toHaveTextContent(formatearEntero(ultimosDelSeed(seed).get(propia.comision.id)?.matriculados ?? 0));
    expect(kpi('Matriculados')).toHaveTextContent('1 de 1 comisiones con datos');
  });

  it('con filtros que no dejan comisiones muestra el estado vacío y permite limpiarlos', async () => {
    const otra = comisionDe(leerSeed(), 'PROG2', 1);
    montar(<Panorama />, { ruta: `/?materia=PROG1&comision=${otra.comision.id}` });
    expect(await screen.findByText('No hay comisiones para estos filtros')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(await screen.findByRole('group', { name: 'Indicadores principales' })).toBeInTheDocument();
    expect(celdasDelMapa()).toHaveLength(12);
  });

  it('muestra el estado de carga antes de tener datos', () => {
    montar(<Panorama />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('si fallan los indicadores solo cae ese bloque: las alertas y la frescura siguen, y se puede reintentar', async () => {
    montar(<Panorama />, {
      fallar: (info) => (info.tabla === 'indicador_comision' ? { message: 'No se pudieron leer los indicadores', code: 'X', esRed: false } : null),
    });
    expect(await screen.findByText('No se pudieron leer los indicadores')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Reintentar' }).length).toBeGreaterThan(0);
    expect(await screen.findByRole('table', { name: 'Alertas abiertas' })).toBeInTheDocument();
  });

  it('no tiene violaciones de accesibilidad ni columnas de posición o puntaje', async () => {
    const { container } = await cargar();
    await screen.findByRole('table', { name: 'Alertas abiertas' });
    await verificarAccesibilidad(container);
    fireEvent.click(screen.getByRole('button', { name: 'Ver como tabla' }));
    await verificarAccesibilidad(container);
    const encabezados = screen.getAllByRole('columnheader').map((h) => h.textContent);
    for (const texto of encabezados) expect(texto).not.toMatch(/posici|ranking|puntaje|puesto/i);
  });
});
