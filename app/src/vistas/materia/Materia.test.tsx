import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { SeedDemo } from '../../datos/cliente-demo';
import { verificarAccesibilidad } from '../../pruebas/axe';
import { formatearPorcentaje } from '../../ui';
import { comisionesDelSeed, montar, ultimosDelSeed } from '../_lectura/ayudasDePrueba';
import type { OpcionesMontaje } from '../_lectura/ayudasDePrueba';
import definicion from './index';
import Materia from './Materia';

vi.mock('../../ui/echarts', () => ({
  echarts: {
    init: () => ({ setOption: vi.fn(), on: vi.fn(), resize: vi.fn(), dispose: vi.fn() }),
  },
}));

function dictadoDe(seed: SeedDemo, codigo: string) {
  const materia = seed.tablas.materia.find((m) => m.codigo === codigo);
  const dictado = seed.tablas.dictado.find((d) => d.materia_id === materia?.id);
  if (dictado === undefined) throw new Error(`Sin dictado de ${codigo}`);
  return dictado;
}

const porcentaje = (v: number): string => formatearPorcentaje(v, { escala: 'porcentaje' });

function cargar() {
  return montar(<Rutas />, { ruta: '/materia' });
}

function Rutas() {
  return (
    <Routes>
      <Route path="/materia/:dictadoId?" element={<Materia />} />
    </Routes>
  );
}

async function montarDictado(codigo: string, opciones: OpcionesMontaje = {}) {
  // El id del dictado sale del seed que usa la prueba.
  const { leerSeed } = await import('../../pruebas/ayudas');
  const dictado = dictadoDe(leerSeed(), codigo);
  const m = montar(<Rutas />, { ...opciones, ruta: `/materia/${dictado.id}${opciones.ruta ?? ''}` });
  await screen.findByRole('figure', { name: /Deserción por comisión/ });
  return { ...m, dictado };
}

function figura(nombre: RegExp | string): HTMLElement {
  return screen.getByRole('figure', { name: nombre });
}

function verTabla(f: HTMLElement): HTMLElement {
  fireEvent.click(within(f).getByRole('button', { name: 'Ver como tabla' }));
  return within(f).getByRole('table');
}

function filasDe(tabla: HTMLElement): string[][] {
  return within(tabla)
    .getAllByRole('row')
    .slice(1)
    .map((fila) => within(fila).getAllByRole('cell').map((c) => c.textContent));
}

/** Entregas esperadas desde el seed: entregadas / matriculados activos de la comisión en la actividad. */
function entregasDelSeed(seed: SeedDemo, comisionId: string, actividadId: string): number {
  const activas = new Set(seed.tablas.inscripcion.filter((i) => i.comision_id === comisionId && i.estado === 'activa').map((i) => i.id));
  const hechas = seed.tablas.resultado.filter(
    (r) => r.actividad_id === actividadId && r.entrega === 'entregada' && activas.has(r.inscripcion_id),
  ).length;
  return (hechas / activas.size) * 100;
}

describe('Materia: definición y selección de dictado', () => {
  it('se registra en el rango de lectura con parámetro opcional', () => {
    expect(definicion.id).toBe('materia');
    expect(definicion.ruta).toBe('/materia/:dictadoId?');
    expect(definicion.orden).toBeGreaterThanOrEqual(10);
    expect(definicion.orden).toBeLessThanOrEqual(19);
  });

  it('sin parámetro muestra el primer dictado (PROG1) y el selector lo nombra', async () => {
    cargar();
    await screen.findByRole('figure', { name: /Deserción por comisión/ });
    expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'Materia (dictado)' }).value).toContain('PROG1');
  });

  it('un dictado que no existe dice que no lo encuentra, sin pistas', async () => {
    montar(<Rutas />, { ruta: '/materia/00000000-0000-0000-0000-000000000000' });
    expect(await screen.findByText('No encontramos esa materia')).toBeInTheDocument();
  });
});

describe('Materia: comparativa y demora', () => {
  it('compara las comisiones por nombre, con la deserción del último indicador y sin posiciones', async () => {
    const { seed } = await montarDictado('PROG1');
    const tabla = verTabla(figura(/^Deserción por comisión/));
    const ultimos = ultimosDelSeed(seed);
    const esperadas = comisionesDelSeed(seed)
      .filter((c) => c.codigoMateria === 'PROG1')
      .map((c) => [c.comision.nombre, porcentaje((ultimos.get(c.comision.id)?.tasa_desercion ?? 0) * 100)]);
    const filas = filasDe(tabla).map((f) => [f[0], f[1]]);
    expect(filas).toEqual(esperadas);
    expect(filas.map((f) => f[0])).toEqual(['Comisión 1', 'Comisión 2', 'Comisión 3', 'Comisión 4']);
  });

  it('el orden por valor se aplica solo si se pide, de mayor a menor', async () => {
    const { seed } = await montarDictado('PROG1');
    fireEvent.click(screen.getByRole('radio', { name: 'Por valor' }));
    const tabla = verTabla(figura(/^Deserción por comisión/));
    const ultimos = ultimosDelSeed(seed);
    const esperado = comisionesDelSeed(seed)
      .filter((c) => c.codigoMateria === 'PROG1')
      .map((c) => ({ nombre: c.comision.nombre, tasa: ultimos.get(c.comision.id)?.tasa_desercion ?? 0 }))
      .sort((a, b) => b.tasa - a.tasa || a.nombre.localeCompare(b.nombre))
      .map((c) => c.nombre);
    expect(filasDe(tabla).map((f) => f[0])).toEqual(esperado);
  });

  it('cambia de medida a entregas al día', async () => {
    const { seed } = await montarDictado('PROG1');
    fireEvent.click(screen.getByRole('radio', { name: 'Entregas al día' }));
    const tabla = verTabla(await screen.findByRole('figure', { name: /^Entregas al día por comisión/ }));
    const ultimos = ultimosDelSeed(seed);
    const primera = comisionesDelSeed(seed).find((c) => c.nombre === 'PROG1 · Comisión 1');
    expect(filasDe(tabla)[0]?.[1]).toBe(porcentaje((ultimos.get(primera?.comision.id ?? '')?.entregas_al_dia ?? 0) * 100));
  });

  it('la demora de corrección muestra la espera máxima y las entregas por corregir de cada comisión', async () => {
    const { seed } = await montarDictado('PROG1');
    const tabla = verTabla(figura(/^Espera máxima de corrección por comisión/));
    const ultimos = ultimosDelSeed(seed);
    const esperado = comisionesDelSeed(seed)
      .filter((c) => c.codigoMateria === 'PROG1')
      .map((c) => {
        const i = ultimos.get(c.comision.id);
        return [c.comision.nombre, i?.espera_max_dias == null ? '—' : new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(i.espera_max_dias), String(i?.correccion_pendiente ?? '—')];
      });
    expect(filasDe(tabla)).toEqual(esperado);
  });
});

describe('Materia: curva de entregas, avance y actividades', () => {
  it('la curva da el porcentaje de entregas sobre matriculados activos por actividad y comisión; las que no vencieron no tienen valor', async () => {
    const { seed, dictado } = await montarDictado('PROG1');
    const tabla = verTabla(await screen.findByRole('figure', { name: 'Entregas por actividad y comisión' }));
    const actividades = seed.tablas.actividad.filter((a) => a.dictado_id === dictado.id);
    const comisiones = comisionesDelSeed(seed).filter((c) => c.dictadoId === dictado.id);
    const ahora = new Date(seed.meta.referencia).getTime();
    const filas = filasDe(tabla);
    expect(filas).toHaveLength(actividades.length * comisiones.length);
    let conValor = 0;
    let sinValor = 0;
    for (const [actividad, comision, valor] of filas) {
      const a = actividades.find((x) => x.titulo === actividad);
      const c = comisiones.find((x) => x.comision.nombre === comision);
      expect(a).toBeDefined();
      expect(c).toBeDefined();
      if (a?.vence != null && new Date(a.vence).getTime() > ahora) {
        expect(valor).toBe('sin valor');
        sinValor += 1;
      } else {
        expect(valor).toBe(porcentaje(entregasDelSeed(seed, c?.comision.id ?? '', a?.id ?? '')));
        conValor += 1;
      }
    }
    expect(conValor).toBeGreaterThan(0);
    expect(sinValor).toBeGreaterThan(0);
    // El eje es por vencimiento: la primera actividad de la tabla es la que vence antes.
    const primera = [...actividades].sort((a, b) => (a.vence ?? '9') < (b.vence ?? '9') ? -1 : 1)[0];
    expect(filas[0]?.[0]).toBe(primera?.titulo);
  });

  it('el avance cuenta las actividades vencidas sobre las incluidas', async () => {
    const { seed, dictado } = await montarDictado('PROG1');
    const actividades = seed.tablas.actividad.filter((a) => a.dictado_id === dictado.id && a.incluida && a.visible);
    const ahora = new Date(seed.meta.referencia).getTime();
    const vencidas = actividades.filter((a) => a.vence !== null && new Date(a.vence).getTime() <= ahora).length;
    expect(await screen.findByText(`${String(vencidas)} de ${String(actividades.length)} actividades vencidas (${formatearPorcentaje(vencidas / actividades.length, { decimales: 0 })})`)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Avance del curso' })).toBeInTheDocument();
  });

  it('la tabla de actividades muestra clave y tipo, por vencimiento', async () => {
    const { seed, dictado } = await montarDictado('PROG1');
    const tabla = await screen.findByRole('table', { name: 'Actividades incluidas' });
    const encabezados = within(tabla).getAllByRole('columnheader').map((h) => h.textContent);
    expect(encabezados.slice(0, 3)).toEqual(['Actividad', 'Clave', 'Tipo']);
    const actividades = seed.tablas.actividad.filter((a) => a.dictado_id === dictado.id);
    const filas = filasDe(tabla);
    expect(filas).toHaveLength(actividades.length);
    const conClave = actividades.find((a) => a.clave !== null);
    const fila = filas.find((f) => f[0] === conClave?.titulo);
    expect(fila?.[1]).toBe(conClave?.clave);
    expect(screen.queryByRole('table', { name: 'Actividades fuera de los gráficos' })).not.toBeInTheDocument();
  });

  it('una actividad excluida o sin clasificar no entra en la curva ni en la tabla principal y se lista aparte', async () => {
    const { seed, dictado } = await montarDictado('PROG1', {
      alterarSeed: (s) => {
        const propias = s.tablas.actividad.filter((a) => a.dictado_id === dictadoDe(s, 'PROG1').id);
        const [primera, segunda] = propias;
        if (primera !== undefined) primera.incluida = false;
        if (segunda !== undefined) {
          segunda.incluida = false;
          segunda.clasificada = false;
        }
      },
    });
    const total = seed.tablas.actividad.filter((a) => a.dictado_id === dictado.id).length;
    const principal = await screen.findByRole('table', { name: 'Actividades incluidas' });
    expect(filasDe(principal)).toHaveLength(total - 2);
    const aparte = screen.getByRole('table', { name: 'Actividades fuera de los gráficos' });
    const estados = filasDe(aparte).map((f) => f[3]).sort();
    expect(estados).toEqual(['Excluida', 'Sin clasificar']);
    const curva = verTabla(await screen.findByRole('figure', { name: 'Entregas por actividad y comisión' }));
    expect(filasDe(curva)).toHaveLength((total - 2) * 4);
  });
});

describe('Materia: selección cruzada', () => {
  it('elegir una comisión en la comparativa la resalta en los demás gráficos y recalcula la tabla de actividades', async () => {
    const { seed, dictado } = await montarDictado('PROG1');
    const tablaActividades = await screen.findByRole('table', { name: 'Actividades incluidas' });
    expect(within(tablaActividades).getByRole('columnheader', { name: 'Entregas (todas las comisiones)' })).toBeInTheDocument();

    const tabla = verTabla(figura(/^Deserción por comisión/));
    fireEvent.click(within(tabla).getByRole('button', { name: 'Comisión 2' }));
    await waitFor(() => {
      expect(within(tablaActividades).getByRole('columnheader', { name: 'Entregas (comisiones elegidas)' })).toBeInTheDocument();
    });
    // Los otros gráficos marcan la misma comisión como elegida.
    const demora = verTabla(figura(/^Espera máxima de corrección por comisión/));
    expect(within(demora).getByRole('button', { name: 'Comisión 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(demora).getByRole('button', { name: 'Comisión 1' })).toHaveAttribute('aria-pressed', 'false');
    // El gráfico elegido no se filtra a sí mismo: siguen las cuatro comisiones.
    expect(within(tabla).getAllByRole('row')).toHaveLength(5);

    // La tabla de actividades se recalcula solo con esa comisión.
    const c2 = comisionesDelSeed(seed).find((c) => c.nombre === 'PROG1 · Comisión 2');
    const ahora = new Date(seed.meta.referencia).getTime();
    const vencida = seed.tablas.actividad.find((a) => a.dictado_id === dictado.id && a.vence !== null && new Date(a.vence).getTime() <= ahora);
    const fila = filasDe(tablaActividades).find((f) => f[0] === vencida?.titulo);
    expect(fila?.[6]).toBe(porcentaje(entregasDelSeed(seed, c2?.comision.id ?? '', vencida?.id ?? '')));

    // Segundo clic en la misma comisión: se quita.
    fireEvent.click(within(tabla).getByRole('button', { name: 'Comisión 2' }));
    await waitFor(() => {
      expect(within(tablaActividades).getByRole('columnheader', { name: 'Entregas (todas las comisiones)' })).toBeInTheDocument();
    });
  });
});

describe('Materia: errores, vacíos y accesibilidad', () => {
  it('si fallan los resultados la curva avisa que está incompleta y deja reintentar; el resto de la vista sigue', async () => {
    const dictado = dictadoDe((await import('../../pruebas/ayudas')).leerSeed(), 'PROG1');
    montar(<Rutas />, {
      ruta: `/materia/${dictado.id}`,
      fallar: (info) => (info.tabla === 'resultado' ? { message: 'Falló la lectura de resultados', code: 'X', esRed: false } : null),
    });
    expect(await screen.findByRole('figure', { name: /^Deserción por comisión/ })).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Actividades incluidas' })).toBeInTheDocument();
    expect(await screen.findByText('Resultados incompletos')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('un tutor ve solo su comisión en la comparativa', async () => {
    const dictado = dictadoDe((await import('../../pruebas/ayudas')).leerSeed(), 'PROG1');
    montar(<Rutas />, { perfil: 'tutor', ruta: `/materia/${dictado.id}` });
    const f = await screen.findByRole('figure', { name: /^Deserción por comisión/ });
    expect(filasDe(verTabla(f))).toHaveLength(1);
  });

  it('no tiene violaciones de accesibilidad ni columnas de posición o puntaje', async () => {
    const { container } = await montarDictado('PROG1');
    await screen.findByRole('figure', { name: 'Entregas por actividad y comisión' });
    await screen.findByRole('table', { name: 'Actividades incluidas' });
    await verificarAccesibilidad(container);
    for (const nombre of [/^Deserción por comisión/, /^Espera máxima/, 'Entregas por actividad y comisión']) verTabla(figura(nombre));
    await verificarAccesibilidad(container);
    for (const h of screen.getAllByRole('columnheader')) expect(h.textContent).not.toMatch(/posici|ranking|puntaje|puesto/i);
  });
});
