/** Pruebas de la página Usuarios contra el cliente demo (solo administración). */

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import Administracion from '../Administracion';
import { INVITADOS_DEMO } from '../datos/rpcDemo';
import { filasDe, montar } from './montaje';
import type { OpcionesMontaje } from './montaje';

function montarUsuarios(opciones: OpcionesMontaje = {}) {
  return montar(
    <Routes>
      <Route path="/administracion/:pagina?" element={<Administracion />} />
    </Routes>,
    { ruta: '/administracion/usuarios', ...opciones },
  );
}

async function elegirOpcion(etiqueta: RegExp | string, opcion: string): Promise<void> {
  const combo = screen.getByRole('combobox', { name: etiqueta });
  fireEvent.click(combo);
  const lista = await waitFor(() => {
    const encontrada = document.getElementById(combo.getAttribute('aria-controls') ?? '');
    if (encontrada === null) throw new Error('El desplegable todavía no se abrió');
    return encontrada;
  });
  fireEvent.click(within(lista).getByRole('option', { name: opcion, hidden: true }));
}

const invitada = (() => {
  const primera = INVITADOS_DEMO[0];
  if (primera === undefined) throw new Error('El demo debe ofrecer invitados');
  return primera;
})();

/** Asigna perfil de tutor a la primera invitada y deja abierto el administrador de alcances. */
async function crearPerfilDeTutor(nombre = 'Nueva Tutora') {
  const montaje = montarUsuarios();
  fireEvent.click(await screen.findByRole('button', { name: `Asignar perfil a ${invitada.email}` }));
  fireEvent.change(await screen.findByRole('textbox', { name: /Nombre/ }), { target: { value: nombre } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear perfil' }));
  expect(await screen.findByText(/no verá datos hasta que le agregues un alcance/)).toBeInTheDocument();
  await screen.findByRole('dialog', { name: `Alcances de ${nombre}` });
  return montaje;
}

describe('invitados y alta de perfil', () => {
  it('lista a los invitados sin perfil con su email', async () => {
    montarUsuarios();
    const tabla = await screen.findByRole('table', { name: 'Invitados sin perfil' });
    for (const i of INVITADOS_DEMO) expect(within(tabla).getByText(i.email)).toBeInTheDocument();
    expect(within(tabla).getByText('Nunca ingresó')).toBeInTheDocument();
  });

  it('«Asignar perfil» crea el perfil sin pegar el UUID, avisa que falta un alcance y saca al invitado de la lista', async () => {
    const { cliente } = await crearPerfilDeTutor();
    const perfil = (await filasDe(cliente, 'perfil')).find((p) => p.user_id === invitada.user_id);
    expect(perfil).toMatchObject({ nombre: 'Nueva Tutora', rol: 'tutor', activo: true });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: `Asignar perfil a ${invitada.email}` })).toBeNull();
    });
  });

  it('el alta manual valida que el identificador tenga formato de UUID y continúa con el pegado', async () => {
    const { cliente } = montarUsuarios();
    const campo = await screen.findByRole('textbox', { name: /Alta manual por identificador/ });
    fireEvent.change(campo, { target: { value: 'no-es-un-uuid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('El identificador debe tener el formato de un UUID')).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: '7B0C1D2E-0000-4A00-8000-00000000F001' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Nombre/ }), { target: { value: 'Alta Manual' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear perfil' }));
    await waitFor(async () => {
      expect((await filasDe(cliente, 'perfil')).some((p) => p.user_id === '7b0c1d2e-0000-4a00-8000-00000000f001')).toBe(true);
    });
  });

  it('solo muestra el nombre obligatorio como error y no crea nada sin él', async () => {
    const { cliente, seed } = montarUsuarios();
    fireEvent.click(await screen.findByRole('button', { name: `Asignar perfil a ${invitada.email}` }));
    expect(await screen.findByText('El nombre es obligatorio')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear perfil' })).toBeDisabled();
    expect(await filasDe(cliente, 'perfil')).toHaveLength(seed.tablas.perfil.length);
  });
});

describe('edición de perfiles y guardas', () => {
  it('un administrador no puede cambiar su propio rol ni desactivarse', async () => {
    const { seed } = montarUsuarios();
    const yo = seed.tablas.perfil.find((p) => p.rol === 'admin');
    if (yo === undefined) throw new Error('El seed no trae un administrador');
    fireEvent.click(await screen.findByRole('button', { name: `Editar el perfil de ${yo.nombre}` }));
    expect(await screen.findByText(/No podés cambiar tu propio rol ni desactivarte/)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Rol' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Activo' })).toBeDisabled();
  });

  it('cambiar el rol de otra persona pide confirmación y guarda', async () => {
    const { cliente, seed } = montarUsuarios();
    const coordinacion = seed.tablas.perfil.find((p) => p.rol === 'coordinacion_carrera');
    if (coordinacion === undefined) throw new Error('El seed no trae coordinación de carrera');
    fireEvent.click(await screen.findByRole('button', { name: `Editar el perfil de ${coordinacion.nombre}` }));
    await elegirOpcion('Rol', 'Coordinación de materia');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    const confirmar = await screen.findByText(/Vas a cambiar el rol de/);
    expect(confirmar).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText(new RegExp(`Se actualizó el perfil de ${coordinacion.nombre}`))).toBeInTheDocument();
    expect((await filasDe(cliente, 'perfil')).find((p) => p.user_id === coordinacion.user_id)?.rol).toBe('coordinacion_materia');
  });

  it('desactivar a una persona avisa que deja de ver datos', async () => {
    const { cliente, seed } = montarUsuarios();
    const tutor = seed.tablas.perfil.find((p) => p.rol === 'tutor');
    if (tutor === undefined) throw new Error('El seed no trae tutores');
    fireEvent.click(await screen.findByRole('button', { name: `Editar el perfil de ${tutor.nombre}` }));
    fireEvent.click(await screen.findByRole('switch', { name: 'Activo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText(/dejará de ver datos en su próxima consulta/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText(/Deja de ver datos en su próxima consulta/)).toBeInTheDocument();
    expect((await filasDe(cliente, 'perfil')).find((p) => p.user_id === tutor.user_id)?.activo).toBe(false);
  });
});

describe('alcances', () => {
  it('agrega un alcance de comisión, resume «1 comisión de 1 dictado» y registra la bitácora en el ámbito del nodo', async () => {
    const { cliente, seed } = await crearPerfilDeTutor();
    const comision = seed.tablas.comision[0];
    if (comision === undefined) throw new Error('El seed no trae comisiones');
    const dictado = seed.tablas.dictado.find((d) => d.id === comision.dictado_id);
    const materia = seed.tablas.materia.find((m) => m.id === dictado?.materia_id);
    await elegirOpcion('Nodo del catálogo', `${materia?.codigo ?? ''} · 2026-2C · sede-a · ${comision.nombre}`);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar alcance' }));
    expect(await screen.findByText('Alcance efectivo: 1 comisión de 1 dictado.')).toBeInTheDocument();
    const alcance = (await filasDe(cliente, 'alcance')).find((a) => a.user_id === invitada.user_id);
    expect(alcance).toMatchObject({ tipo: 'comision', ref_id: comision.id });
    const entrada = (await filasDe(cliente, 'bitacora')).find((b) => b.texto.startsWith('Alcance de comision agregado a Nueva Tutora'));
    expect(entrada).toMatchObject({ ambito: 'comision', ambito_id: comision.id, automatica: true });
  });

  it('avisa que un alcance es redundante cuando ya lo cubre uno de dictado y permite cancelar', async () => {
    const { cliente, seed } = await crearPerfilDeTutor();
    const comision = seed.tablas.comision[0];
    if (comision === undefined) throw new Error('El seed no trae comisiones');
    const dictado = seed.tablas.dictado.find((d) => d.id === comision.dictado_id);
    const materia = seed.tablas.materia.find((m) => m.id === dictado?.materia_id);
    const etiquetaDictado = `${materia?.codigo ?? ''} · 2026-2C · sede-a`;
    // Primero el alcance de dictado (con la advertencia de que un tutor verá todo el dictado).
    await elegirOpcion('Tipo de alcance', 'Dictado');
    await elegirOpcion('Nodo del catálogo', etiquetaDictado);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar alcance' }));
    expect(await screen.findByText(/verá todas las comisiones del dictado/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar igual' }));
    expect(await screen.findByText(/Alcance efectivo: \d+ comisiones? de 1 dictado\./)).toBeInTheDocument();
    // Ahora una comisión de ese mismo dictado: es redundante.
    await elegirOpcion('Tipo de alcance', 'Comisión');
    await elegirOpcion('Nodo del catálogo', `${etiquetaDictado} · ${comision.nombre}`);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar alcance' }));
    expect(await screen.findByText(/es redundante/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect((await filasDe(cliente, 'alcance')).filter((a) => a.user_id === invitada.user_id)).toHaveLength(1);
  });

  it('advierte que un alcance de carrera para un tutor mostrará todos los datos de la carrera', async () => {
    await crearPerfilDeTutor();
    await elegirOpcion('Tipo de alcance', 'Carrera');
    fireEvent.click(screen.getByRole('combobox', { name: 'Nodo del catálogo' }));
    await elegirOpcion('Nodo del catálogo', 'TUP · Tecnicatura Universitaria en Programación (carrera ficticia)');
    fireEvent.click(screen.getByRole('button', { name: 'Agregar alcance' }));
    expect(await screen.findByText(/verá todos los datos de la carrera/)).toBeInTheDocument();
  });

  it('quita un alcance con confirmación y deja la entrada en la bitácora', async () => {
    const { cliente, seed } = montarUsuarios();
    const alcance = seed.tablas.alcance.find((a) => a.tipo === 'comision');
    const perfil = seed.tablas.perfil.find((p) => p.user_id === alcance?.user_id);
    if (alcance === undefined || perfil === undefined) throw new Error('El seed no trae alcances de comisión');
    fireEvent.click(await screen.findByRole('button', { name: `Alcances de ${perfil.nombre}` }));
    const quitar = await screen.findAllByRole('button', { name: /^Quitar el alcance/ });
    fireEvent.click(quitar[0] ?? screen.getByText('no existe'));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Quitar el alcance' })).getByRole('button', { name: 'Quitar' }));
    await waitFor(async () => {
      expect((await filasDe(cliente, 'alcance')).length).toBe(seed.tablas.alcance.length - 1);
    });
    expect((await filasDe(cliente, 'bitacora')).some((b) => b.automatica && b.texto.includes('quitado a'))).toBe(true);
  });
});
