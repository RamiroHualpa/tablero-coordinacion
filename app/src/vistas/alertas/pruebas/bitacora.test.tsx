import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SeedDemo } from '../../../datos/cliente-demo';
import type { Bitacora as FilaBitacora } from '../../../datos/tipos';
import { verificarAccesibilidad } from '../../../pruebas/axe';
import Bandeja from '../paginas/Bandeja';
import Bitacora from '../paginas/Bitacora';
import { montar } from './ayudas';
import type { Montaje } from './ayudas';

vi.mock('../../../ui/echarts', () => ({
  echarts: {
    init: () => ({ setOption: vi.fn(), on: vi.fn(), resize: vi.fn(), dispose: vi.fn() }),
  },
}));

type Opciones = Parameters<typeof montar>[1];

async function cargar(opciones: Opciones = { perfil: 'coordinacion' }): Promise<Montaje> {
  const m = montar(<Bitacora />, { ruta: '/alertas/bitacora', ...opciones });
  await screen.findByRole('search', { name: 'Filtros de la bitácora' });
  return m;
}

const tarjetas = (): HTMLElement[] => screen.queryAllByRole('article');

async function entradas(m: Montaje): Promise<FilaBitacora[]> {
  return (await m.cliente.from('bitacora').select('*')).data ?? [];
}

function entradaDe(seed: SeedDemo, f: (e: FilaBitacora) => boolean): FilaBitacora {
  const e = seed.tablas.bitacora.find(f);
  if (e === undefined) throw new Error('El seed no trae la entrada buscada');
  return e;
}

describe('Bitácora: línea de tiempo', () => {
  it('lista las entradas del alcance de la más reciente a la más antigua, agrupadas por día', async () => {
    const m = await cargar();
    expect(tarjetas()).toHaveLength(m.seed.tablas.bitacora.length);
    const dias = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(dias).toEqual(['20/11/2026', '18/11/2026', '12/11/2026']);
    expect(tarjetas()[0]).toHaveTextContent(m.seed.tablas.bitacora.find((e) => e.fecha === '2026-11-20')?.texto ?? 'falta');
  });

  it('marca las entradas automáticas y se pueden ocultar con el interruptor', async () => {
    await cargar({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        const base = entradaDe(s, () => true);
        s.tablas.bitacora.push({ ...base, id: 'auto-1', texto: 'Estado: abierta → en_revision; Responsable asignado', automatica: true, alerta_id: null });
      },
    });
    const automatica = tarjetas().find((t) => t.textContent.includes('Estado: Abierta → En revisión'));
    expect(automatica).toBeDefined();
    expect(within(automatica ?? document.body).getByText('Automática')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Mostrar entradas automáticas' }));
    expect(tarjetas().some((t) => t.textContent.includes('Automática'))).toBe(false);
    expect(tarjetas().length).toBeGreaterThan(0);
  });

  it('la búsqueda no distingue mayúsculas ni acentos', async () => {
    await cargar();
    fireEvent.change(screen.getByLabelText('Buscar en el texto'), { target: { value: 'COORDINACION' } });
    expect(tarjetas()).toHaveLength(1);
    expect(tarjetas()[0]).toHaveTextContent('coordinación de la materia');
    fireEvent.change(screen.getByLabelText('Buscar en el texto'), { target: { value: 'nada de esto' } });
    expect(await screen.findByText('No hay entradas con estos filtros')).toBeInTheDocument();
  });

  it('filtra por autor, por «solo con alerta» y por rango de fechas', async () => {
    await cargar({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        const base = entradaDe(s, (e) => e.alerta_id === null);
        const admin = s.perfiles_demo.find((p) => p.clave === 'admin')?.user_id ?? '';
        s.tablas.bitacora.push({ ...base, id: 'del-admin', autor_id: admin, fecha: '2026-11-05', texto: 'Entrada de otra persona', alerta_id: null });
      },
    });
    const total = tarjetas().length;
    expect(total).toBe(4);
    fireEvent.click(screen.getByRole('switch', { name: 'Solo con alerta' }));
    expect(tarjetas()).toHaveLength(1);
    fireEvent.click(screen.getByRole('switch', { name: 'Solo con alerta' }));
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-11-19' } });
    expect(tarjetas()).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-11-12' } });
    expect(tarjetas()).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '' } });
    const autor = within(screen.getByLabelText('Autor')).getAllByRole('option').find((o) => o.textContent === 'Admin Ficticio');
    fireEvent.change(screen.getByLabelText('Autor'), { target: { value: (autor as HTMLOptionElement).value } });
    expect(tarjetas()).toHaveLength(1);
    expect(tarjetas()[0]).toHaveTextContent('Entrada de otra persona');
  });

  it('con una materia en los filtros globales muestra las entradas de su carrera, su dictado y sus comisiones', async () => {
    const semilla = montar(<div />, {}).seed;
    const entrada = entradaDe(semilla, (e) => e.ambito === 'comision');
    const comision = semilla.tablas.comision.find((c) => c.id === entrada.ambito_id);
    const dictado = semilla.tablas.dictado.find((d) => d.id === comision?.dictado_id);
    const materia = semilla.tablas.materia.find((x) => x.id === dictado?.materia_id);
    const otra = semilla.tablas.materia.find((x) => x.id !== materia?.id);
    montar(<Bitacora />, {
      perfil: 'coordinacion',
      ruta: `/alertas/bitacora?materia=${materia?.codigo ?? ''}`,
      alterarSeed: (s) => {
        s.tablas.bitacora.push({ ...entrada, id: 'de-la-carrera', ambito: 'carrera', ambito_id: s.tablas.carrera[0]?.id ?? '', texto: 'Decisión de toda la carrera', alerta_id: null });
      },
    });
    await screen.findByRole('search', { name: 'Filtros de la bitácora' });
    await waitFor(() => {
      expect(tarjetas().length).toBeGreaterThanOrEqual(1);
    });
    expect(tarjetas().some((t) => t.textContent.includes('Decisión de toda la carrera'))).toBe(true);
    expect(tarjetas().some((t) => t.textContent.includes(`Comisión: ${materia?.codigo ?? '?'} · `))).toBe(true);
    expect(otra).toBeDefined();
  });

  it('el selector de ámbito trae las entradas del ámbito y sus relacionados, pero no las de una comisión hermana', async () => {
    let propia = '';
    await cargar({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        const base = entradaDe(s, (e) => e.ambito === 'comision');
        const comision = s.tablas.comision.find((c) => c.id === base.ambito_id);
        const hermana = s.tablas.comision.find((c) => c.dictado_id === comision?.dictado_id && c.id !== base.ambito_id);
        propia = `comision:${base.ambito_id}`;
        s.tablas.bitacora.push({ ...base, id: 'hermana', ambito_id: hermana?.id ?? '', texto: 'Solo de la hermana', alerta_id: null });
        s.tablas.bitacora.push({ ...base, id: 'dictado', ambito: 'dictado', ambito_id: comision?.dictado_id ?? '', texto: 'Del dictado', alerta_id: null });
      },
    });
    expect(tarjetas().some((t) => t.textContent.includes('Solo de la hermana'))).toBe(true);
    fireEvent.change(screen.getByLabelText('Ámbito'), { target: { value: propia } });
    expect(tarjetas().some((t) => t.textContent.includes('Del dictado'))).toBe(true);
    expect(tarjetas().some((t) => t.textContent.includes('Solo de la hermana'))).toBe(false);
    expect(tarjetas()).toHaveLength(4);
  });

  it('muestra el texto de las entradas escapado', async () => {
    const m = await cargar({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        const base = entradaDe(s, () => true);
        s.tablas.bitacora.push({ ...base, id: 'xss', texto: '<img src=x onerror=alert(1)> <b>hola</b>', alerta_id: null });
      },
    });
    expect(screen.getByText('<img src=x onerror=alert(1)> <b>hola</b>')).toBeInTheDocument();
    expect(m.container.querySelector('img')).toBeNull();
    expect(m.container.querySelector('b')).toBeNull();
  });

  it('es accesible', async () => {
    const m = await cargar();
    await verificarAccesibilidad(m.container);
  });
});

describe('Bitácora: alta de entradas', () => {
  it('registra una decisión en un ámbito del alcance, sin alerta, con autor y fecha del sistema', async () => {
    const m = await cargar();
    expect(screen.queryByRole('form', { name: 'Guardar entrada' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nueva entrada' }));
    const formulario = await screen.findByRole('form', { name: 'Guardar entrada' });
    const guardar = within(formulario).getByRole('button', { name: 'Guardar entrada' });
    expect(guardar).toBeDisabled();
    const ambito = within(formulario).getByLabelText('Ámbito');
    const opcion = within(ambito).getAllByRole('option').find((o) => o.textContent.startsWith('Comisión: '));
    fireEvent.change(ambito, { target: { value: (opcion as HTMLOptionElement).value } });
    expect(guardar).toBeDisabled();
    const texto = 'Se fija el 2.º parcial de Prog I para el 12/12 con 5 TP exigidos';
    fireEvent.change(within(formulario).getByLabelText(/Texto de la decisión/), { target: { value: texto } });
    expect(guardar).toBeEnabled();
    fireEvent.click(guardar);
    await waitFor(() => {
      expect(tarjetas()[0]).toHaveTextContent(texto);
    });
    const nueva = (await entradas(m)).find((e) => e.texto === texto);
    expect(nueva).toMatchObject({ autor_id: m.usuarioId, alerta_id: null, automatica: false, fecha: '2026-11-21' });
    expect(tarjetas()[0]).toHaveTextContent('Coordinación de carrera Ficticia');
    expect(screen.getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('21/11/2026');
  });

  it('el texto vacío o de más de 2000 caracteres no se puede guardar', async () => {
    await cargar();
    fireEvent.click(screen.getByRole('button', { name: 'Nueva entrada' }));
    const formulario = await screen.findByRole('form', { name: 'Guardar entrada' });
    const ambito = within(formulario).getByLabelText('Ámbito');
    const opcion = within(ambito).getAllByRole('option').find((o) => o.textContent.startsWith('Carrera: '));
    fireEvent.change(ambito, { target: { value: (opcion as HTMLOptionElement).value } });
    const area = within(formulario).getByLabelText(/Texto de la decisión/);
    fireEvent.change(area, { target: { value: '   ' } });
    expect(within(formulario).getByRole('button', { name: 'Guardar entrada' })).toBeDisabled();
    fireEvent.change(area, { target: { value: 'x'.repeat(2001) } });
    expect(within(formulario).getByRole('button', { name: 'Guardar entrada' })).toBeDisabled();
    fireEvent.change(area, { target: { value: 'x'.repeat(2000) } });
    expect(within(formulario).getByRole('button', { name: 'Guardar entrada' })).toBeEnabled();
  });

  it('el selector solo ofrece ámbitos dentro del alcance de quien escribe', async () => {
    await cargar({
      perfil: 'coordinacion',
      alterarSeed: (s) => {
        const yo = s.perfiles_demo.find((p) => p.clave === 'coordinacion')?.user_id;
        const dictado = s.tablas.dictado[0];
        const alcance = s.tablas.alcance.find((a) => a.user_id === yo);
        if (alcance === undefined || dictado === undefined) throw new Error('faltan datos');
        // La coordinación pasa a tener solo un dictado.
        Object.assign(alcance, { tipo: 'dictado', ref_id: dictado.id });
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Nueva entrada' }));
    const formulario = await screen.findByRole('form', { name: 'Guardar entrada' });
    const etiquetas = within(within(formulario).getByLabelText('Ámbito'))
      .getAllByRole('option')
      .map((o) => o.textContent)
      .filter((t) => t !== 'Elegí un ámbito');
    expect(etiquetas.filter((t) => t.startsWith('Carrera: '))).toHaveLength(0);
    expect(etiquetas.filter((t) => t.startsWith('Materia: '))).toHaveLength(1);
    expect(etiquetas.filter((t) => t.startsWith('Comisión: ')).length).toBeGreaterThan(0);
    expect(etiquetas.filter((t) => t.startsWith('Comisión: ')).length).toBeLessThan(12);
  });

  it('«Agregar corrección» crea una entrada nueva que cita la original y no modifica ni borra nada', async () => {
    const semilla = montar(<div />, {}).seed;
    const original = entradaDe(semilla, (e) => e.alerta_id !== null);
    const m = await cargar();
    const antes = await entradas(m);
    const tarjeta = tarjetas().find((t) => t.textContent.includes(original.texto));
    expect(tarjeta).toBeDefined();
    fireEvent.click(within(tarjeta ?? document.body).getByRole('button', { name: 'Agregar corrección' }));
    const formulario = await screen.findByRole('form', { name: 'Guardar corrección' });
    const area = within(formulario).getByLabelText(/Texto de la corrección/);
    expect((area as HTMLTextAreaElement).value).toBe('Corrige la entrada del 18/11/2026: ');
    fireEvent.change(area, { target: { value: 'Corrige la entrada del 18/11/2026: el informe se pidió a la coordinación' } });
    fireEvent.click(within(formulario).getByRole('button', { name: 'Guardar corrección' }));
    await waitFor(async () => {
      expect(await entradas(m)).toHaveLength(antes.length + 1);
    });
    const despues = await entradas(m);
    expect(despues.find((e) => e.id === original.id)).toEqual(original);
    const correccion = despues.find((e) => e.texto.startsWith('Corrige la entrada del 18/11/2026: el informe'));
    expect(correccion).toMatchObject({ ambito: original.ambito, ambito_id: original.ambito_id, alerta_id: original.alerta_id });
    for (const t of tarjetas()) {
      expect(within(t).queryByRole('button', { name: /editar|borrar|eliminar/i })).not.toBeInTheDocument();
    }
  });

  it('una decisión registrada desde una alerta queda vinculada a ella, con su ámbito, y se ve en el historial y en la bitácora', async () => {
    const semilla = montar(<div />, {}).seed;
    const alerta = semilla.tablas.alerta.find((a) => a.estado === 'abierta' && a.ambito === 'comision');
    if (alerta === undefined) throw new Error('falta la alerta');
    const m = montar(<Bandeja />, { perfil: 'coordinacion', ruta: `/alertas/${alerta.id}` });
    await screen.findByRole('region', { name: 'Detalle de la alerta' });
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar decisión' }));
    const formulario = await screen.findByRole('form', { name: 'Registrar decisión' });
    expect(within(formulario).getByLabelText('Ámbito')).toHaveValue(`comision:${alerta.ambito_id}`);
    fireEvent.change(within(formulario).getByLabelText(/Texto de la decisión/), { target: { value: 'Llamar a los alumnos inactivos esta semana' } });
    fireEvent.click(within(formulario).getByRole('button', { name: 'Registrar decisión' }));
    const historial = await screen.findByRole('list', { name: 'Historial de la alerta' });
    expect(await within(historial).findByText('Llamar a los alumnos inactivos esta semana')).toBeInTheDocument();
    const guardada = (await entradas(m)).find((e) => e.texto === 'Llamar a los alumnos inactivos esta semana');
    expect(guardada).toMatchObject({ ambito: 'comision', ambito_id: alerta.ambito_id, alerta_id: alerta.id, automatica: false });
  });
});

describe('Bitácora: lectura según el rol', () => {
  it('un tutor ve las entradas de su comisión y no tiene botón para crear ni corregir', async () => {
    const semilla = montar(<div />, {}).seed;
    const tutor = semilla.perfiles_demo.find((p) => p.clave === 'tutor')?.user_id ?? '';
    const suComision = semilla.tablas.alcance.find((a) => a.user_id === tutor)?.ref_id ?? '';
    await cargar({
      perfil: 'tutor',
      alterarSeed: (s) => {
        const base = entradaDe(s, () => true);
        s.tablas.bitacora.push({ ...base, id: 'de-la-comision', ambito: 'comision', ambito_id: suComision, autor_id: tutor, texto: 'Entrada de la comisión del tutor', alerta_id: null });
      },
    });
    expect(tarjetas().map((t) => t.textContent).some((t) => t.includes('Entrada de la comisión del tutor'))).toBe(true);
    expect(tarjetas()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Nueva entrada' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar corrección' })).not.toBeInTheDocument();
    expect(screen.getByText('Tu rol puede leer la bitácora pero no agregar entradas.')).toBeInTheDocument();
  });
});
