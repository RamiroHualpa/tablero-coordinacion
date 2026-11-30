import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SeedDemo } from '../../../datos/cliente-demo';
import type { VistaGuardada } from '../../../datos/tipos';
import { leerSeed } from '../../../pruebas/ayudas';
import { configVacia } from '../pivot/config';
import type { ConfigPivot } from '../pivot/config';
import { validarDefinicion } from '../pivot/esquema';
import { decodificarConfig } from '../pivot/url';
import { montarExplorador } from './montaje';

vi.mock('../../../ui/echarts', () => ({
  echarts: {
    init: () => ({ setOption: vi.fn(), on: vi.fn(), resize: vi.fn(), dispose: vi.fn(), renderToSVGString: () => '<svg width="900" height="460"></svg>' }),
  },
}));

const ubicacion = (): string => screen.getByTestId('ubicacion').textContent;
const idDeVista = (): string => new URLSearchParams(ubicacion()).get('v') ?? '';

async function plantilla(titulo: string): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: titulo }));
  await screen.findByRole('table', { name: 'Tabla dinámica' });
}

async function guardar(nombre: string, compartir = false): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Guardar vista' }));
  const dialogo = await screen.findByRole('dialog', { name: 'Guardar vista' });
  fireEvent.change(within(dialogo).getByRole('textbox', { name: 'Nombre de la vista' }), { target: { value: nombre } });
  if (compartir) fireEvent.click(within(dialogo).getByRole('switch', { name: /Compartir con otras personas/ }));
  fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
  await waitFor(() => {
    expect(ubicacion()).toContain('v=');
  });
  await screen.findByText(`Vista: ${nombre}`);
}

/** Una vista que ya estaba guardada en la base (del administrador) antes de montar la pantalla. */
function vistaSembrada(definicion: unknown, extra: Partial<VistaGuardada> = {}): { vista: VistaGuardada; alterarSeed: (seed: SeedDemo) => void } {
  const dueno = leerSeed().perfiles_demo.find((p) => p.clave === 'admin')?.user_id ?? '';
  const vista: VistaGuardada = { id: crypto.randomUUID(), usuario_id: dueno, nombre: 'Vista de prueba', definicion, compartida: false, ...extra };
  return {
    vista,
    alterarSeed: (seed) => {
      seed.tablas.vista_guardada.push(structuredClone(vista));
    },
  };
}

function ponerPortapapeles(): ReturnType<typeof vi.fn> {
  const escribir = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: escribir }, configurable: true });
  return escribir;
}

describe('vistas guardadas: guardar, compartir y abrir', { timeout: 90_000 }, () => {
  it('guarda la configuración con su nombre, la URL pasa a llevar su identificador y aparece en «Mis vistas»', async () => {
    const { cliente } = montarExplorador();
    await plantilla('Entregas por comisión y actividad');
    await guardar('Entregas por tipo y semana');
    expect(idDeVista()).toMatch(/^[0-9a-f-]{36}$/);
    // La fila guardada es del usuario, con la definición versionada y sin datos.
    const guardada = (await cliente.from('vista_guardada').select('*').eq('id', idDeVista()).maybeSingle()).data;
    expect(guardada?.nombre).toBe('Entregas por tipo y semana');
    expect(guardada?.compartida).toBe(false);
    const validada = validarDefinicion(guardada?.definicion);
    expect(validada.ok && validada.config.version).toBe(1);
    expect(validada.ok && validada.config.filas).toEqual(['comision']);
    // La tabla sigue armada con la vista abierta y no figura como modificada.
    expect(await screen.findByRole('table', { name: 'Tabla dinámica' })).toBeInTheDocument();
    expect(screen.queryByText('Con cambios sin guardar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vistas guardadas' }));
    const lista = await screen.findByRole('dialog', { name: 'Vistas guardadas' });
    expect(await within(lista).findByRole('tab', { name: 'Mis vistas (1)' })).toBeInTheDocument();
    expect(within(lista).getByRole('button', { name: 'Abrir Entregas por tipo y semana' })).toHaveAttribute('aria-current', 'true');
  });

  it('con un nombre repetido ofrece reemplazar la vista o elegir otro nombre', async () => {
    const { vista, alterarSeed } = vistaSembrada(configVacia('alumnos'), { nombre: 'Mi tabla' });
    const { cliente } = montarExplorador({ alterarSeed });
    await plantilla('Entregas por comisión y actividad');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar vista' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Guardar vista' });
    fireEvent.change(within(dialogo).getByRole('textbox', { name: 'Nombre de la vista' }), { target: { value: 'mi TABLA' } });
    // Con el nombre de otra vista propia no se puede guardar como nueva: se ofrece reemplazarla.
    expect(await within(dialogo).findByText('Ya tenés una vista con ese nombre')).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Guardar' })).toBeDisabled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Reemplazarla' }));
    await waitFor(() => {
      expect(ubicacion()).toContain(`v=${vista.id}`);
    });
    const reemplazada = (await cliente.from('vista_guardada').select('*').eq('id', vista.id).maybeSingle()).data;
    expect((reemplazada?.definicion as ConfigPivot).fuente).toBe('resultados');
    expect(reemplazada?.nombre).toBe('Mi tabla');
    // Y cambiar el nombre alcanza para guardarla aparte.
    expect((await cliente.from('vista_guardada').select('*')).data).toHaveLength(1);
  });

  it('sin «Incluir filtros globales» la vista no fija carrera, periodo ni materia', async () => {
    const { cliente } = montarExplorador({ ruta: '/explorador?carrera=TUP&periodo=2026-2C&materia=PROG1' });
    await plantilla('Entregas por comisión y actividad');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar vista' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Guardar vista' });
    fireEvent.change(within(dialogo).getByRole('textbox', { name: 'Nombre de la vista' }), { target: { value: 'Sin globales' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => {
      expect(ubicacion()).toContain('v=');
    });
    const fila = (await cliente.from('vista_guardada').select('*').eq('id', idDeVista()).maybeSingle()).data;
    expect((fila?.definicion as ConfigPivot).globales).toBeNull();
    // Al abrirse toma los filtros del encabezado (los de la URL siguen ahí).
    expect(ubicacion()).toContain('materia=PROG1');
  });

  it('con «Incluir filtros globales» guarda carrera, periodo y materia; el periodo vigente puede quedar relativo', async () => {
    const { cliente } = montarExplorador({ ruta: '/explorador?carrera=TUP&periodo=2026-2C&materia=PROG1' });
    await plantilla('Entregas por comisión y actividad');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar vista' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Guardar vista' });
    fireEvent.change(within(dialogo).getByRole('textbox', { name: 'Nombre de la vista' }), { target: { value: 'Con globales' } });
    fireEvent.click(within(dialogo).getByRole('switch', { name: /Incluir filtros globales/ }));
    // Con el periodo vigente en el encabezado, «Usar siempre el periodo vigente» viene marcado.
    expect(await within(dialogo).findByRole('checkbox', { name: /Usar siempre el periodo vigente/ })).toBeChecked();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => {
      expect(ubicacion()).toContain('v=');
    });
    const fila = (await cliente.from('vista_guardada').select('*').eq('id', idDeVista()).maybeSingle()).data;
    const globales = (fila?.definicion as ConfigPivot).globales;
    expect(globales?.filtros.carrera).toEqual(['TUP']);
    expect(globales?.filtros.materia).toEqual(['PROG1']);
    expect(globales?.filtros.periodo).toEqual(['@periodo_actual']);
  });

  it('otra persona abre la vista compartida de solo lectura y puede duplicarla a sus vistas', async () => {
    const primero = montarExplorador();
    await plantilla('Entregas por comisión y actividad');
    await guardar('Entregas por tipo y semana', true);
    const id = idDeVista();
    const { cliente } = primero;
    primero.unmount();

    const otra = montarExplorador({ cliente, perfil: 'coordinacion', ruta: `/explorador?v=${id}` });
    expect(await screen.findByText('Vista: Entregas por tipo y semana')).toBeInTheDocument();
    expect(screen.getByText('De otra persona · solo lectura')).toBeInTheDocument();
    expect(await screen.findByText(/se calcula con los datos de tu alcance/)).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Tabla dinámica' })).toBeInTheDocument();
    // Los controles de guardar están deshabilitados y se ofrece duplicarla.
    expect(screen.queryByRole('button', { name: 'Guardar vista' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar a mis vistas' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Guardar vista' });
    expect(within(dialogo).getByRole('textbox', { name: 'Nombre de la vista' })).toBeDisabled();
    expect(within(dialogo).queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Duplicar a mis vistas' }));
    await screen.findByText('Vista: Entregas por tipo y semana (copia)');
    expect(idDeVista()).not.toBe(id);
    expect(screen.queryByText('De otra persona · solo lectura')).not.toBeInTheDocument();
    const copia = (await cliente.from('vista_guardada').select('*').eq('id', idDeVista()).maybeSingle()).data;
    expect(copia?.usuario_id).toBe(otra.usuarioId);
    expect(copia?.compartida).toBe(false);
    // La original sigue siendo de la primera persona.
    expect((await cliente.from('vista_guardada').select('*').eq('id', id).maybeSingle()).data?.usuario_id).toBe(primero.usuarioId);
  });

  it('una vista privada ajena y un identificador inexistente muestran el mismo mensaje', async () => {
    const primero = montarExplorador();
    await plantilla('Entregas por comisión y actividad');
    await guardar('Privada');
    const id = idDeVista();
    const { cliente } = primero;
    primero.unmount();
    montarExplorador({ cliente, perfil: 'coordinacion', ruta: `/explorador?v=${id}` });
    expect(await screen.findByText('No encontramos esa vista')).toBeInTheDocument();
    expect(screen.queryByText(/no existe|privada|permiso/i)).not.toBeInTheDocument();
  });

  it('un enlace a una vista inexistente dice «No encontramos esa vista»', async () => {
    montarExplorador({ ruta: '/explorador?v=00000000-0000-4000-8000-000000000000' });
    expect(await screen.findByText('No encontramos esa vista')).toBeInTheDocument();
  });

  it('borrar una vista compartida pide confirmación y los enlaces dejan de encontrarla', async () => {
    const primero = montarExplorador();
    await plantilla('Entregas por comisión y actividad');
    await guardar('Para borrar', true);
    const id = idDeVista();
    fireEvent.click(screen.getByRole('button', { name: 'Vistas guardadas' }));
    const lista = await screen.findByRole('dialog', { name: 'Vistas guardadas' });
    fireEvent.click(await within(lista).findByRole('button', { name: 'Borrar Para borrar' }));
    const confirmar = await screen.findByRole('dialog', { name: 'Borrar vista' });
    expect(confirmar).toHaveTextContent(/Está compartida: deja de estar disponible para todos/);
    fireEvent.click(within(confirmar).getByRole('button', { name: 'Borrar' }));
    await waitFor(async () => {
      expect((await primero.cliente.from('vista_guardada').select('*').eq('id', id).maybeSingle()).data).toBeNull();
    });
    primero.unmount();
    montarExplorador({ cliente: primero.cliente, ruta: `/explorador?v=${id}` });
    expect(await screen.findByText('No encontramos esa vista')).toBeInTheDocument();
  });

  it('el propietario deja de compartir y la vista desaparece de «Compartidas conmigo» de los demás', async () => {
    const primero = montarExplorador();
    await plantilla('Entregas por comisión y actividad');
    await guardar('Se deja de compartir', true);
    const id = idDeVista();
    fireEvent.click(screen.getByRole('button', { name: 'Vistas guardadas' }));
    const lista = await screen.findByRole('dialog', { name: 'Vistas guardadas' });
    fireEvent.click(await within(lista).findByRole('switch', { name: 'Compartir Se deja de compartir' }));
    await waitFor(async () => {
      expect((await primero.cliente.from('vista_guardada').select('*').eq('id', id).maybeSingle()).data?.compartida).toBe(false);
    });
    const { cliente } = primero;
    primero.unmount();
    montarExplorador({ cliente, perfil: 'coordinacion' });
    fireEvent.click(await screen.findByRole('button', { name: 'Vistas guardadas' }));
    const otra = await screen.findByRole('dialog', { name: 'Vistas guardadas' });
    expect(await within(otra).findByRole('tab', { name: 'Compartidas conmigo (0)' })).toBeInTheDocument();
  });
});

describe('vistas guardadas: definiciones robustas ante cambios', { timeout: 90_000 }, () => {
  it('abre una definición con un campo retirado sin ese campo y lo avisa', async () => {
    const { vista, alterarSeed } = vistaSembrada({ ...configVacia('resultados'), filas: ['comision', 'campo_retirado'], columnas: ['tipo_actividad'], medidas: [{ tipo: 'conteo' }] });
    montarExplorador({ alterarSeed, ruta: `/explorador?v=${vista.id}` });
    expect(await screen.findByText('Se omitió el campo «campo_retirado» que ya no existe.')).toBeInTheDocument();
    const tabla = await screen.findByRole('table', { name: 'Tabla dinámica' });
    expect(within(tabla).getByRole('button', { name: 'tp' })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Filas' })).queryByText('campo_retirado')).not.toBeInTheDocument();
  });

  it('rechaza una versión mayor que la soportada con un mensaje', async () => {
    const { vista, alterarSeed } = vistaSembrada({ ...configVacia(), version: 9 });
    montarExplorador({ alterarSeed, ruta: `/explorador?v=${vista.id}` });
    expect(await screen.findByText('No se pudo abrir la vista')).toBeInTheDocument();
    expect(screen.getByText(/versión más nueva del Explorador/)).toBeInTheDocument();
  });

  it('un periodo relativo (@periodo_actual) se resuelve con el periodo vigente al abrir la vista', async () => {
    const { vista, alterarSeed } = vistaSembrada({
      ...configVacia('resultados'),
      filas: ['materia'],
      filtros: [{ campo: 'periodo', tipo: 'valores', valores: ['@periodo_actual'] }],
      globales: { filtros: { carrera: ['TUP'], campus: [], periodo: ['@periodo_actual'], materia: [], tipo: [], desde: null, hasta: null }, seleccion: {} },
    });
    montarExplorador({ alterarSeed, ruta: `/explorador?v=${vista.id}&periodo=2025-1C` });
    // Los filtros globales de la vista pisan los del encabezado, con el periodo ya resuelto.
    await waitFor(() => {
      expect(ubicacion()).toContain('periodo=2026-2C');
    });
    expect(ubicacion()).toContain('carrera=TUP');
    expect(ubicacion()).not.toContain('2025-1C');
    const tabla = await screen.findByRole('table', { name: 'Tabla dinámica' });
    expect(within(tabla).getByRole('button', { name: 'PROG1' })).toBeInTheDocument();
    expect(await screen.findByText(/Periodo: periodo vigente/)).toBeInTheDocument();
  });

  it('la selección cruzada guardada con la vista se aplica al abrirla', async () => {
    const { vista, alterarSeed } = vistaSembrada({
      ...configVacia('resultados'),
      filas: ['comision'],
      globales: { filtros: { carrera: [], campus: [], periodo: [], materia: [], tipo: [], desde: null, hasta: null }, seleccion: { comision: ['PROG1 · Comisión 2'] } },
    });
    montarExplorador({ alterarSeed, ruta: `/explorador?v=${vista.id}` });
    await waitFor(() => {
      expect(decodeURIComponent(ubicacion())).toContain('x.comision=PROG1 · Comisión 2');
    });
  });
});

describe('enlaces', { timeout: 90_000 }, () => {
  it('«Copiar enlace» de una configuración sin guardar codifica la configuración en c=', async () => {
    const escribir = ponerPortapapeles();
    montarExplorador();
    await plantilla('Aprobados por tipo y materia');
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar enlace' }));
    await waitFor(() => {
      expect(escribir).toHaveBeenCalledTimes(1);
    });
    const url = String((escribir.mock.calls as unknown[][])[0]?.[0]);
    expect(url).toContain('#/explorador?');
    const c = new URLSearchParams(url.split('?')[1]).get('c');
    expect(c).toMatch(/^z/);
    const decodificada = validarDefinicion(await decodificarConfig(c ?? ''));
    expect(decodificada.ok && decodificada.config.filas).toEqual(['materia']);
    expect(decodificada.ok && decodificada.config.medidas).toEqual([{ tipo: 'promedio', campo: 'es_aprobada' }]);
  });

  it('una configuración guardada se comparte por su identificador', async () => {
    const escribir = ponerPortapapeles();
    montarExplorador();
    await plantilla('Aprobados por tipo y materia');
    await guardar('Aprobados');
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar enlace' }));
    await waitFor(() => {
      expect(escribir).toHaveBeenCalled();
    });
    expect(String((escribir.mock.calls as unknown[][])[0]?.[0])).toContain(`#/explorador?v=${idDeVista()}`);
  });

  it('abre una configuración sin guardar desde c=', async () => {
    const config: ConfigPivot = { ...configVacia('resultados'), filas: ['materia'], medidas: [{ tipo: 'conteo' }] };
    const { codificarConfig } = await import('../pivot/url');
    const { valor } = await codificarConfig(config);
    montarExplorador({ ruta: `/explorador?c=${valor}` });
    expect(await screen.findByText('Configuración abierta desde un enlace (sin guardar)')).toBeInTheDocument();
    const tabla = await screen.findByRole('table', { name: 'Tabla dinámica' });
    expect(within(tabla).getByRole('button', { name: 'PROG1' })).toBeInTheDocument();
  });

  it('un enlace c= dañado muestra un mensaje en lugar de romper la vista', async () => {
    montarExplorador({ ruta: '/explorador?c=zNOVALE' });
    expect(await screen.findByText('No se pudo abrir la vista')).toBeInTheDocument();
  });

  it('con una configuración demasiado grande «Copiar enlace» se reemplaza por «Guardar para compartir»', async () => {
    const valores = Array.from({ length: 200 }, (_, i) => `PROG${String(i)} · Comisión ${String(i * 7919)}-${String((i * 104729) % 9973)}`);
    const grande: ConfigPivot = {
      ...configVacia('resultados'),
      filas: ['materia'],
      filtros: ['comision', 'actividad', 'carrera', 'campus'].map((campo) => ({ campo, tipo: 'valores' as const, valores })),
    };
    const { vista, alterarSeed } = vistaSembrada(grande);
    montarExplorador({ alterarSeed, ruta: `/explorador?v=${vista.id}` });
    await screen.findByText('Vista: Vista de prueba');
    // Sin cambios, la vista guardada se comparte por su identificador.
    expect(screen.getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument();
    // Al modificarla ya no cabe en una URL: hay que guardarla.
    fireEvent.click(screen.getByRole('button', { name: 'Mover Tipo de actividad' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /^Mover a columnas/ }));
    expect(await screen.findByRole('button', { name: 'Guardar para compartir' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar enlace' })).not.toBeInTheDocument();
  });
});
