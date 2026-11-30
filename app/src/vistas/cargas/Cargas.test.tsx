import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { SeedDemo } from '../../datos/cliente-demo';
import { leerSeed } from '../../pruebas/ayudas';
import { verificarAccesibilidad } from '../../pruebas/axe';
import { formatearFechaHora } from '../../ui';
import { comisionesDelSeed, montar } from '../_lectura/ayudasDePrueba';
import { diaLocal, lunesDe, diaMes } from '../_lectura/fechas';
import Cargas from './Cargas';
import definicion from './index';
import { erroresDeCarga, resumenDeCarga } from './logica';

async function cargar(opciones: Parameters<typeof montar>[1] = {}) {
  const m = montar(<Cargas />, opciones);
  await screen.findByRole('table', { name: 'Historial de cargas' });
  await screen.findByRole('region', { name: /Cortes aplicados por comisión y semana/ });
  return m;
}

function filasDelHistorial(): HTMLElement[] {
  const tabla = screen.getByRole('table', { name: 'Historial de cargas' });
  return within(tabla)
    .getAllByRole('row')
    .slice(1)
    .filter((f) => within(f).queryAllByRole('cell').length > 1);
}

/** Cantidad de cortes aplicados del seed por comisión y semana (lunes). */
function cortesPorSemana(seed: SeedDemo): Map<string, number> {
  const cuenta = new Map<string, number>();
  for (const s of seed.tablas.snapshot) {
    if (s.estado !== 'aplicado') continue;
    const clave = `${s.comision_id}|${lunesDe(diaLocal(s.fecha_corte))}`;
    cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1);
  }
  return cuenta;
}

function celdaDe(nombreComision: string, semana: string): HTMLElement {
  const mapa = screen.getByRole('region', { name: /Cortes aplicados por comisión y semana/ });
  return within(mapa).getByRole('button', { name: new RegExp(`^${nombreComision}.*, Sem\\. ${diaMe(semana)}: `) });
}

const diaMe = (semana: string): string => diaMes(semana).replace('/', '\\/');

describe('Cargas: definición', () => {
  it('se registra en el rango de lectura', () => {
    expect(definicion.id).toBe('cargas');
    expect(definicion.ruta).toBe('/cargas');
    expect(definicion.orden).toBeGreaterThanOrEqual(10);
    expect(definicion.orden).toBeLessThanOrEqual(19);
  });
});

describe('Cargas: historial', () => {
  it('pagina de a 50 por fecha de carga descendente con el total exacto', async () => {
    const seed = leerSeed();
    const total = seed.tablas.snapshot.length;
    await cargar();
    expect(total).toBe(107);
    expect(screen.getByText(`${String(total)} cargas · página 1 de 3`)).toBeInTheDocument();
    expect(filasDelHistorial()).toHaveLength(50);
    // La primera fila es la de mayor `subido_en`.
    const masNueva = [...seed.tablas.snapshot].sort((a, b) => (a.subido_en < b.subido_en ? 1 : a.subido_en > b.subido_en ? -1 : b.id.localeCompare(a.id)))[0];
    expect(filasDelHistorial()[0]).toHaveTextContent(formatearFechaHora(masNueva?.subido_en));

    fireEvent.click(screen.getByRole('button', { name: 'Página 3' }));
    await screen.findByText(`${String(total)} cargas · página 3 de 3`);
    await waitFor(() => {
      expect(filasDelHistorial()).toHaveLength(total - 100);
    });
  });

  it('cada fila muestra el estado, el resumen de lo que cambió y quién subió la carga', async () => {
    const seed = leerSeed();
    await cargar();
    const ordenados = [...seed.tablas.snapshot].sort((a, b) => (a.subido_en < b.subido_en ? 1 : a.subido_en > b.subido_en ? -1 : b.id.localeCompare(a.id)));
    const aplicada = ordenados.find((s) => s.estado === 'aplicado');
    const indice = aplicada === undefined ? -1 : ordenados.indexOf(aplicada);
    expect(indice).toBeGreaterThanOrEqual(0);
    expect(indice).toBeLessThan(50);
    const texto = resumenDeCarga({ resumen: aplicada?.resumen ?? {}, estado: 'aplicado' });
    expect(texto).toMatch(/alumnos \(/);
    expect(texto).toMatch(/resultados? cambiados?/);
    const fila = filasDelHistorial()[indice];
    expect(fila).toHaveTextContent(texto);
    expect(fila).toHaveTextContent('✓ Aplicada');
    expect(fila).toHaveTextContent('Admin Ficticio');
    expect(filasDelHistorial()[0]).toHaveTextContent('■ Rechazada');
  });

  it('una carga rechazada se expande y muestra los errores de validación guardados, sin datos de alumnos', async () => {
    const seed = leerSeed();
    const rechazada = seed.tablas.snapshot.find((s) => s.estado === 'rechazado');
    expect(rechazada).toBeDefined();
    await cargar();
    fireEvent.click(screen.getByRole('combobox', { name: 'Estado de la carga' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Rechazadas', hidden: true }));
    await waitFor(() => {
      expect(filasDelHistorial()).toHaveLength(1);
    });
    const fila = filasDelHistorial()[0];
    expect(fila).toHaveTextContent('■ Rechazada');
    expect(fila).toHaveTextContent('No se aplicó nada');
    fireEvent.click(within(fila ?? document.body).getByRole('button', { name: 'Ver errores' }));
    const lista = screen.getByRole('list', { name: 'Errores de validación' });
    expect(within(lista).getByText('SNAPSHOT_OBSOLETO')).toBeInTheDocument();
    expect(lista).toHaveTextContent('anterior o igual al último aplicado');
    expect(lista).toHaveTextContent('/comisiones/0');
    expect(lista).toHaveTextContent('ultima fecha corte: 20/11 10:00');
    // Ni nombres ni identificadores de alumnos: nada del padrón aparece en el panel.
    for (const alumno of seed.tablas.alumno.slice(0, 20)) expect(lista).not.toHaveTextContent(alumno.apellido);
    fireEvent.click(within(fila ?? document.body).getByRole('button', { name: 'Ocultar errores' }));
    expect(screen.queryByRole('list', { name: 'Errores de validación' })).not.toBeInTheDocument();
  });

  it('erroresDeCarga solo devuelve valores escalares y rutas', () => {
    const errores = erroresDeCarga([
      { codigo: 'FORMA_INVALIDA', ruta: '/comisiones/0', detalles: [{ ruta: '/comisiones/0/alumnos/1', problema: 'FALTANTE' }, { ruta: 3, problema: 'X' }, 'suelto'] },
      { codigo: 'PADRON_REDUCIDO', detalles: { activos_antes: 20, activos_ahora: 5, anidado: { a: 1 } } },
      'basura',
    ]);
    expect(errores).toHaveLength(2);
    expect(errores[0]?.detalles).toEqual(['/comisiones/0/alumnos/1: FALTANTE', 'documento: X']);
    expect(errores[1]?.detalles).toEqual(['activos antes: 20', 'activos ahora: 5']);
    expect(erroresDeCarga(null)).toEqual([]);
  });
});

describe('Cargas: cobertura', () => {
  it('cuenta los cortes aplicados de cada comisión en cada semana, igual que el seed', async () => {
    const seed = leerSeed();
    await cargar();
    const mapa = screen.getByRole('region', { name: /Cortes aplicados por comisión y semana/ });
    const esperado = cortesPorSemana(seed);
    const comisiones = comisionesDelSeed(seed);
    const semanas = new Set([...esperado.keys()].map((k) => k.split('|')[1] ?? ''));
    expect(semanas.size).toBe(10);
    const botones = within(mapa).getAllByRole('button');
    // 12 comisiones × 10 semanas desde el primer corte hasta la semana de la fecha de referencia.
    expect(botones).toHaveLength(120);
    for (const c of comisiones) {
      for (const semana of [...semanas].sort()) {
        const cantidad = esperado.get(`${c.comision.id}|${semana}`) ?? 0;
        expect(celdaDe(c.nombre, semana)).toHaveTextContent(new RegExp(`^${String(cantidad)}[✓▲]`));
        expect(celdaDe(c.nombre, semana)).toHaveAccessibleName(cantidad > 0 ? /nivel Sin problemas$/ : /nivel Atención$/);
      }
    }
  });

  it('marca como desactualizadas las comisiones sin corte en los últimos 7 días, con la fecha de su último corte', async () => {
    await cargar();
    const lista = screen.getByRole('list', { name: 'Comisiones desactualizadas' });
    const items = within(lista).getAllByRole('listitem').map((i) => i.textContent);
    expect(items).toHaveLength(3);
    expect(items.join('|')).toMatch(/PROG1 · Comisión 3: último corte 30\/10/);
    expect(items.join('|')).toMatch(/PROG2 · Comisión 2: último corte 13\/11/);
    expect(items.join('|')).toMatch(/PROG3 · Comisión 4: sin cortes aplicados/);
    const mapa = screen.getByRole('region', { name: /Cortes aplicados por comisión y semana/ });
    expect(within(mapa).getByRole('rowheader', { name: /PROG1 · Comisión 3 — desactualizada \(último corte 30\/10 10:00\)/ })).toBeInTheDocument();
    expect(within(mapa).queryByRole('rowheader', { name: /PROG1 · Comisión 1 — desactualizada/ })).not.toBeInTheDocument();
  });

  it('un clic en una celda filtra el historial a esa comisión y esa semana; otro clic lo libera', async () => {
    const seed = leerSeed();
    await cargar();
    const c = comisionesDelSeed(seed).find((x) => x.nombre === 'PROG2 · Comisión 1');
    const semana = '2026-11-09';
    const propios = seed.tablas.snapshot.filter((s) => s.comision_id === c?.comision.id && lunesDe(diaLocal(s.fecha_corte)) === semana);
    expect(propios.length).toBe(2); // el corte aplicado y el rechazado de esa semana
    fireEvent.click(celdaDe('PROG2 · Comisión 1', semana));
    await waitFor(() => {
      expect(filasDelHistorial()).toHaveLength(propios.length);
    });
    for (const fila of filasDelHistorial()) expect(fila).toHaveTextContent('PROG2 · Comisión 1');
    expect(screen.getByText(/Acotado a PROG2 · Comisión 1 · semana del 09\/11/)).toBeInTheDocument();
    expect(celdaDe('PROG2 · Comisión 1', semana)).toHaveAttribute('aria-pressed', 'true');
    // El mapa no se filtra a sí mismo.
    expect(within(screen.getByRole('region', { name: /Cortes aplicados/ })).getAllByRole('button')).toHaveLength(120);

    fireEvent.click(celdaDe('PROG2 · Comisión 1', semana));
    await screen.findByText('107 cargas · página 1 de 3');
  });

  it('una semana sin cortes de esa comisión deja el historial vacío con su causa', async () => {
    await cargar();
    fireEvent.click(celdaDe('PROG1 · Comisión 3', '2026-11-09'));
    expect(await screen.findByText('No hay cargas para mostrar')).toBeInTheDocument();
  });
});

describe('Cargas: alcance, errores y accesibilidad', () => {
  it('un tutor ve solo su comisión en la cobertura y en el historial', async () => {
    const seed = leerSeed();
    const propia = comisionesDelSeed(seed).find((x) => x.nombre === 'PROG1 · Comisión 1');
    await cargar({ perfil: 'tutor' });
    const mapa = screen.getByRole('region', { name: /Cortes aplicados por comisión y semana/ });
    expect(within(mapa).getAllByRole('rowheader')).toHaveLength(1);
    const propios = seed.tablas.snapshot.filter((s) => s.comision_id === propia?.comision.id);
    expect(screen.getByText(`${String(propios.length)} cargas · página 1 de 1`)).toBeInTheDocument();
  });

  it('si fallan los snapshots cada panel muestra su error con «Reintentar»', async () => {
    montar(<Cargas />, {
      fallar: (info) => (info.tabla === 'snapshot' ? { message: 'No se pudieron leer las cargas', code: 'X', esRed: false } : null),
    });
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Reintentar' }).length).toBeGreaterThanOrEqual(2);
    });
  });

  it('no tiene violaciones de accesibilidad ni columnas de posición o puntaje', async () => {
    const { container } = await cargar();
    await verificarAccesibilidad(container);
    for (const h of screen.getAllByRole('columnheader')) expect(h.textContent).not.toMatch(/posici|ranking|puntaje|puesto/i);
  });
});
