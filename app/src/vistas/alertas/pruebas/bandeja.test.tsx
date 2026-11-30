import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SeedDemo } from '../../../datos/cliente-demo';
import type { Alerta } from '../../../datos/tipos';
import { verificarAccesibilidad } from '../../../pruebas/axe';
import Bandeja from '../paginas/Bandeja';
import { montar, vivasDelSeed } from './ayudas';
import type { Montaje } from './ayudas';

vi.mock('../../../ui/echarts', () => ({
  echarts: {
    init: () => ({ setOption: vi.fn(), on: vi.fn(), resize: vi.fn(), dispose: vi.fn() }),
  },
}));

type Opciones = Parameters<typeof montar>[1];

async function cargar(opciones: Opciones = { perfil: 'coordinacion' }): Promise<Montaje> {
  const m = montar(<Bandeja />, opciones);
  await screen.findByRole('table', { name: 'Alertas' });
  return m;
}

function filasDeDatos(): HTMLElement[] {
  return within(screen.getByRole('table', { name: 'Alertas' }))
    .getAllByRole('row')
    .slice(2);
}

async function leerAlerta(m: Montaje, id: string): Promise<Alerta> {
  const r = await m.cliente.from('alerta').select('*').eq('id', id);
  const fila = r.data?.[0];
  if (fila === undefined) throw new Error(`No hay alerta ${id}`);
  return fila;
}

function buscar(seed: SeedDemo, f: (a: Alerta) => boolean): Alerta {
  const a = seed.tablas.alerta.find(f);
  if (a === undefined) throw new Error('El seed no trae la alerta buscada');
  return a;
}

const sinResponsable = (a: Alerta): boolean => a.estado === 'abierta' && a.responsable_id === null && a.ambito === 'comision';

describe('Bandeja: listado y filtros', () => {
  it('muestra las alertas abiertas y en revisión, las críticas primero y los totales por estado', async () => {
    const m = await cargar();
    const vivas = vivasDelSeed(m.seed);
    expect(filasDeDatos()).toHaveLength(vivas.length);
    const criticas = vivas.filter((a) => a.nivel === 'critica').length;
    const filas = filasDeDatos();
    filas.slice(0, criticas).forEach((fila) => {
      expect(fila).toHaveTextContent('Crítico');
    });
    filas.slice(criticas).forEach((fila) => {
      expect(fila).toHaveTextContent('Atención');
    });
    const enRevision = m.seed.tablas.alerta.filter((a) => a.estado === 'en_revision').length;
    expect(screen.getByRole('radio', { name: `Abiertas y en revisión (${String(vivas.length)})` })).toBeChecked();
    expect(screen.getByRole('radio', { name: `En revisión (${String(enRevision)})` })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Resueltas (1)' })).toBeInTheDocument();
  });

  it('«Sin responsable» deja solo las alertas sin responsable y actualiza el conteo', async () => {
    const m = await cargar();
    fireEvent.change(screen.getByLabelText('Responsable'), { target: { value: 'ninguno' } });
    const esperadas = vivasDelSeed(m.seed).filter((a) => a.responsable_id === null).length;
    await waitFor(() => {
      expect(filasDeDatos()).toHaveLength(esperadas);
    });
    expect(screen.getByRole('radio', { name: `Abiertas y en revisión (${String(esperadas)})` })).toBeChecked();
  });

  it('los filtros de la URL (la insignia lleva a las críticas) se aplican al abrir', async () => {
    const m = await cargar({ perfil: 'coordinacion', ruta: '/alertas?a_nivel=critica' });
    const criticas = vivasDelSeed(m.seed).filter((a) => a.nivel === 'critica').length;
    expect(filasDeDatos()).toHaveLength(criticas);
    expect(screen.getByLabelText('Nivel')).toHaveValue('critica');
  });

  it('en la pestaña de resueltas muestra la fecha de cierre y cómo se cerró', async () => {
    await cargar();
    fireEvent.click(screen.getByRole('radio', { name: /^Resueltas/ }));
    await waitFor(() => {
      expect(filasDeDatos()).toHaveLength(1);
    });
    expect(filasDeDatos()[0]).toHaveTextContent('automático');
    expect(screen.getByRole('columnheader', { name: /Cierre/ })).toBeInTheDocument();
  });

  it('sin resultados dice «No hay alertas con estos filtros»; sin ninguna abierta suma «Todo en orden en tu alcance»', async () => {
    await cargar();
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'saturacion' } });
    expect(await screen.findByText('No hay alertas con estos filtros')).toBeInTheDocument();
    expect(screen.queryByText('Todo en orden en tu alcance')).not.toBeInTheDocument();
  });

  it('con todas las alertas cerradas, la bandeja vacía dice que todo está en orden', async () => {
    await cargar({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        for (const a of s.tablas.alerta) if (a.estado === 'abierta' || a.estado === 'en_revision') a.estado = 'resuelta';
      },
    });
    expect(await screen.findByText('No hay alertas con estos filtros')).toBeInTheDocument();
    expect(screen.getByText('Todo en orden en tu alcance')).toBeInTheDocument();
  });

  it('un tipo que el diccionario no conoce no rompe la bandeja ni el detalle', async () => {
    let id = '';
    const m = await cargar({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        const base = buscar(s, sinResponsable);
        id = 'tipo-nuevo-1';
        s.tablas.alerta.push({ ...base, id, tipo: 'tipo_nuevo', clave: `tipo_nuevo:comision:${base.ambito_id}`, valor: 3.5, umbral: 2 });
      },
    });
    expect(filasDeDatos().some((f) => f.textContent.includes('tipo nuevo'))).toBe(true);
    m.unmount();
    montar(<Bandeja />, {
      perfil: 'coordinacion',
      ruta: `/alertas/${id}`,
      alterarSeed: (s) => {
        const base = buscar(s, sinResponsable);
        s.tablas.alerta.push({ ...base, id, tipo: 'tipo_nuevo', clave: `tipo_nuevo:comision:${base.ambito_id}`, valor: 3.5, umbral: 2 });
      },
    });
    expect(await screen.findByText(/Alerta de tipo «tipo_nuevo»/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver en contexto' })).toHaveAttribute('href', expect.stringMatching(/^\/comision\//));
  });

  it('es accesible', async () => {
    const m = await cargar();
    await verificarAccesibilidad(m.container);
  });
});

describe('Detalle: contexto, enlace y solo lectura', () => {
  it('abre el detalle por su URL con la explicación, el valor frente al umbral y «Ver en contexto»', async () => {
    const seed = montar(<div />, { perfil: 'admin' }).seed;
    const alerta = buscar(seed, (a) => a.tipo === 'desercion' && a.ambito === 'comision' && a.estado === 'abierta');
    montar(<Bandeja />, { perfil: 'coordinacion', ruta: `/alertas/${alerta.id}` });
    const detalle = await screen.findByRole('region', { name: 'Detalle de la alerta' });
    expect(within(detalle).getByText(/La tasa de deserción de la comisión/)).toBeInTheDocument();
    expect(within(detalle).getByText(/Valor: .* · Umbral: /)).toBeInTheDocument();
    expect(within(detalle).getByText(/Último corte de datos: /)).toBeInTheDocument();
    expect(within(detalle).getByRole('link', { name: 'Ver en contexto' })).toHaveAttribute(
      'href',
      `/comision/${alerta.ambito_id}?x.estado=inactivo,en_riesgo`,
    );
    expect(within(detalle).getByRole('link', { name: 'Enlace a esta alerta' })).toHaveAttribute('href', `/alertas/${alerta.id}`);
    expect(within(detalle).getByRole('heading', { name: 'Evolución del indicador' })).toBeInTheDocument();
  });

  it('una URL de una alerta que no existe o está fuera del alcance no revela nada', async () => {
    montar(<Bandeja />, { perfil: 'tutor', ruta: '/alertas/no-existe' });
    expect(await screen.findByText('No encontramos esa alerta')).toBeInTheDocument();
  });

  it('un tutor ve el detalle y el historial sin controles de gestión', async () => {
    const m = montar(<Bandeja />, { perfil: 'tutor' });
    const tabla = await screen.findByRole('table', { name: 'Alertas' });
    const propia = m.seed.tablas.alerta.filter((a) => a.ambito === 'comision' && a.ambito_id === m.seed.tablas.alcance.find((x) => x.user_id === m.usuarioId)?.ref_id);
    expect(propia.length).toBeGreaterThan(0);
    expect(within(tabla).queryAllByRole('checkbox')).toHaveLength(0);
    m.unmount();
    const id = propia[0]?.id ?? '';
    montar(<Bandeja />, { perfil: 'tutor', ruta: `/alertas/${id}` });
    const detalle = await screen.findByRole('region', { name: 'Detalle de la alerta' });
    expect(within(detalle).getByText('Tu rol puede ver esta alerta pero no gestionarla.')).toBeInTheDocument();
    for (const nombre of [/Tomar/, /Marcar como resuelta/, /Descartar/, /Asignármela/, /Agregar nota/, /Registrar decisión/]) {
      expect(within(detalle).queryByRole('button', { name: nombre })).not.toBeInTheDocument();
    }
    expect(within(detalle).queryByLabelText('Responsable')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Acciones en lote' })).not.toBeInTheDocument();
  });

  it('una alerta que reaparece es una alerta nueva y la anterior queda enlazada como «veces anteriores»', async () => {
    let nuevaId = '';
    montar(<Bandeja />, {
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        const cerrada = buscar(s, (a) => a.estado === 'resuelta');
        nuevaId = 'reaparece-1';
        s.tablas.alerta.push({ ...cerrada, id: nuevaId, estado: 'abierta', cerrada_en: null, abierta_en: '2026-11-20T10:00:00.000Z' });
      },
      ruta: '/alertas/reaparece-1',
    });
    expect(nuevaId).not.toBe('');
    const anteriores = await screen.findByRole('region', { name: 'Veces anteriores' });
    expect(within(anteriores).getByRole('link', { name: /Resuelta automáticamente · abierta el/ })).toBeInTheDocument();
  });
});

describe('Gestión de una alerta', () => {
  async function abrir(m: Montaje | null, id: string, opciones: Opciones = {}): Promise<Montaje> {
    m?.unmount();
    const nuevo = montar(<Bandeja />, { perfil: 'coordinacion', ...opciones, ruta: `/alertas/${id}` });
    await screen.findByRole('region', { name: 'Detalle de la alerta' });
    return nuevo;
  }

  it('tomar una alerta la pasa a en revisión, la asigna a quien la toma y deja la entrada en el historial', async () => {
    const semilla = montar(<div />, {}).seed;
    const alerta = buscar(semilla, sinResponsable);
    const m = await abrir(null, alerta.id);
    fireEvent.click(screen.getByRole('button', { name: 'Tomar (en revisión)' }));
    await waitFor(async () => {
      expect((await leerAlerta(m, alerta.id)).estado).toBe('en_revision');
    });
    const despues = await leerAlerta(m, alerta.id);
    expect(despues.responsable_id).toBe(m.usuarioId);
    const historial = await screen.findByRole('list', { name: 'Historial de la alerta' });
    expect(await within(historial).findByText('Estado: Abierta → En revisión; Responsable asignado')).toBeInTheDocument();
    expect(within(historial).getByText('Automática')).toBeInTheDocument();
  });

  it('descartar exige motivo: sin motivo el botón queda deshabilitado con la aclaración', async () => {
    const semilla = montar(<div />, {}).seed;
    const alerta = buscar(semilla, sinResponsable);
    const m = await abrir(null, alerta.id);
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    const modal = await screen.findByRole('dialog');
    const boton = within(modal).getByRole('button', { name: 'Descartar alerta' });
    expect(boton).toBeDisabled();
    expect(within(modal).getByText('El motivo es obligatorio')).toBeInTheDocument();
    fireEvent.change(within(modal).getByLabelText('Motivo del descarte'), { target: { value: 'Es una actividad sin fecha' } });
    expect(boton).toBeEnabled();
    fireEvent.click(boton);
    await waitFor(async () => {
      expect((await leerAlerta(m, alerta.id)).estado).toBe('descartada');
    });
    const notas = (await m.cliente.from('bitacora').select('*').eq('alerta_id', alerta.id)).data ?? [];
    expect(notas.filter((n) => !n.automatica).map((n) => n.texto)).toEqual(['Es una actividad sin fecha']);
    expect(notas.filter((n) => n.automatica)).toHaveLength(1);
    // Reabrir un cierre manual es posible.
    expect(await screen.findByRole('button', { name: 'Reabrir' })).toBeInTheDocument();
  });

  it('una nota con etiquetas se muestra como texto literal, sin interpretarse, y no se puede editar ni borrar', async () => {
    const semilla = montar(<div />, {}).seed;
    const alerta = buscar(semilla, sinResponsable);
    const m = await abrir(null, alerta.id);
    const area = screen.getByLabelText(/Nueva nota/);
    fireEvent.change(area, { target: { value: '<script>alert(1)</script><b>negrita</b>' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar nota' }));
    const historial = await screen.findByRole('list', { name: 'Historial de la alerta' });
    expect(await within(historial).findByText('<script>alert(1)</script><b>negrita</b>')).toBeInTheDocument();
    expect(m.container.querySelector('script')).toBeNull();
    expect(historial.querySelector('b')).toBeNull();
    expect(within(historial).queryByRole('button', { name: /editar|borrar|eliminar/i })).not.toBeInTheDocument();
  });

  it('muestra la marca «condición resuelta, pendiente de cierre» sin perder responsable ni notas', async () => {
    let id = '';
    const m = await cargar({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        const a = buscar(s, (x) => x.estado === 'en_revision' && x.responsable_id !== null);
        id = a.id;
        Object.assign(a, { condicion_vigente: false });
      },
    });
    expect(filasDeDatos().filter((f) => f.textContent.includes('Condición resuelta, pendiente de cierre'))).toHaveLength(1);
    const a = await leerAlerta(m, id);
    expect(a.responsable_id).not.toBeNull();
    expect(a.notas).not.toBeNull();
    expect(a.estado).toBe('en_revision');
  });
});

describe('Acciones en lote', () => {
  it('asigna un responsable a varias alertas con confirmación y una sola llamada', async () => {
    const m = await cargar();
    const antes = (await m.cliente.from('alerta').select('*').eq('responsable_id', m.usuarioId)).data ?? [];
    // Se eligen las dos primeras filas sin responsable según el orden de la tabla.
    const filas = filasDeDatos().filter((f) => !f.textContent.includes('En revisión'));
    for (const fila of filas.slice(0, 2)) fireEvent.click(within(fila).getByRole('checkbox'));
    const barra = await screen.findByRole('region', { name: 'Acciones en lote' });
    expect(within(barra).getByText('2 alertas seleccionadas')).toBeInTheDocument();
    fireEvent.focus(within(barra).getByRole('combobox', { name: 'Asignar responsable a la selección' }));
    const opcion = await within(barra).findByRole('option', { name: /Coordinación de carrera/, hidden: true });
    fireEvent.click(opcion);
    const nombre = opcion.textContent.replace(/ \(.*\)$/, '');
    fireEvent.click(within(barra).getByRole('button', { name: 'Asignar' }));
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText(`2 alertas serán asignadas a ${nombre}.`)).toBeInTheDocument();
    const llamadas = vi.spyOn(m.cliente, 'rpc');
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Se aplicó el cambio a 2 alertas.')).toBeInTheDocument();
    expect(llamadas).toHaveBeenCalledTimes(1);
    expect(llamadas.mock.calls[0]?.[0]).toBe('gestionar_alertas');
    const asignadas = (await m.cliente.from('alerta').select('*').eq('responsable_id', m.usuarioId)).data ?? [];
    expect(asignadas).toHaveLength(antes.length + 2);
    const auto = (await m.cliente.from('bitacora').select('*').eq('automatica', true)).data ?? [];
    expect(auto.filter((e) => e.texto === 'Responsable asignado')).toHaveLength(2);
  });

  it('un lote que falla no cambia ninguna alerta y dice cuál lo impidió y por qué', async () => {
    let libre = '';
    let bloqueada = '';
    const m = await cargar({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        const [primera, segunda] = s.tablas.alerta.filter(sinResponsable);
        if (primera === undefined || segunda === undefined) throw new Error('faltan alertas');
        libre = 'descartada-libre';
        bloqueada = 'descartada-bloqueada';
        // La «bloqueada» comparte clave con la viva `segunda`: reabrirla es ALERTA_VIGENTE_DUPLICADA.
        s.tablas.alerta.push({ ...primera, id: libre, clave: 'desercion:comision:otra-condicion', estado: 'descartada', cerrada_en: '2026-11-01T10:00:00.000Z', abierta_en: '2026-10-01T10:00:00.000Z' });
        s.tablas.alerta.push({ ...segunda, id: bloqueada, estado: 'descartada', cerrada_en: '2026-11-01T10:00:00.000Z', abierta_en: '2026-10-02T10:00:00.000Z' });
      },
    });
    fireEvent.click(screen.getByRole('radio', { name: /^Descartadas/ }));
    await waitFor(() => {
      expect(filasDeDatos()).toHaveLength(2);
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir todas las visibles (2)' }));
    const barra = await screen.findByRole('region', { name: 'Acciones en lote' });
    fireEvent.click(within(barra).getByRole('button', { name: 'Reabrir' }));
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText('2 alertas pasarán a Abierta.')).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar' }));
    const alerta = await within(modal).findByRole('alert');
    expect(alerta).toHaveTextContent('No se puede reabrir: ya hay otra alerta abierta o en revisión por la misma condición.');
    expect(alerta).toHaveTextContent(/La alerta que lo impidió: .+ · PROG\d · Comisión \d\./);
    expect(alerta).toHaveTextContent('No se cambió ninguna alerta.');
    expect((await leerAlerta(m, libre)).estado).toBe('descartada');
    expect((await leerAlerta(m, bloqueada)).estado).toBe('descartada');
  });

  it('las alertas que no admiten el cambio quedan fuera con aviso', async () => {
    await cargar();
    fireEvent.click(screen.getByRole('checkbox', { name: /Elegir todas las visibles/ }));
    const barra = await screen.findByRole('region', { name: 'Acciones en lote' });
    fireEvent.click(within(barra).getByRole('button', { name: 'Pasar a en revisión' }));
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText('Quedan fuera de este cambio')).toBeInTheDocument();
    expect(within(modal).getByText(/no admite pasar de En revisión a En revisión/)).toBeInTheDocument();
  });

  it('descartar en lote exige motivo y lo guarda en cada alerta', async () => {
    const m = await cargar();
    const filas = filasDeDatos().filter((f) => !f.textContent.includes('En revisión'));
    for (const fila of filas.slice(0, 2)) fireEvent.click(within(fila).getByRole('checkbox'));
    const barra = await screen.findByRole('region', { name: 'Acciones en lote' });
    fireEvent.click(within(barra).getByRole('button', { name: 'Descartar' }));
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByRole('button', { name: 'Confirmar' })).toBeDisabled();
    fireEvent.change(within(modal).getByLabelText('Motivo del descarte'), { target: { value: 'Duplicadas' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Se aplicó el cambio a 2 alertas.')).toBeInTheDocument();
    const motivos = (await m.cliente.from('bitacora').select('*').eq('texto', 'Duplicadas')).data ?? [];
    expect(motivos).toHaveLength(2);
  });
});
