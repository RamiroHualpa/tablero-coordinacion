/** Pruebas de la vista Administración (shell) y de la página Catálogo contra el cliente demo. */

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { puedeVerVista, rutaDeMenu, vistasRegistradas } from '../../../nucleo/registro';
import { verificarAccesibilidad } from '../../../pruebas/axe';
import Administracion from '../Administracion';
import definicion from '../index';
import { PLANTILLAS } from '../validacion/plantillas';
import { MENSAJE_SIN_PERMISO } from '../datos/errores';
import { filasDe, montar } from './montaje';
import type { OpcionesMontaje } from './montaje';

function montarAdmin(ruta: string, opciones: OpcionesMontaje = {}) {
  return montar(
    <Routes>
      <Route path="/administracion/:pagina?" element={<Administracion />} />
    </Routes>,
    { ruta, ...opciones },
  );
}

async function elegirOpcion(etiqueta: RegExp | string, opcion: string): Promise<void> {
  // En jsdom el desplegable de Mantine existe pero figura como oculto: se busca con `hidden`.
  fireEvent.click(screen.getByRole('combobox', { name: etiqueta }));
  fireEvent.click(await screen.findByRole('option', { name: opcion, hidden: true }));
}

describe('registro de la vista', () => {
  it('se registra sola con orden 90 y los roles admin y coordinación de carrera', () => {
    const registrada = vistasRegistradas.find((v) => v.id === 'administracion');
    expect(registrada).toBeDefined();
    expect(registrada?.orden).toBe(90);
    expect(registrada?.roles).toEqual(['admin', 'coordinacion_carrera']);
    expect(definicion.titulo).toBe('Administración');
  });

  it('aparece en el menú con la ruta /administracion y no la ven los demás roles', () => {
    expect(rutaDeMenu(definicion)).toBe('/administracion');
    expect(puedeVerVista(definicion, 'admin')).toBe(true);
    expect(puedeVerVista(definicion, 'coordinacion_carrera')).toBe(true);
    for (const rol of ['coordinacion_materia', 'tutor', 'lectura'] as const) expect(puedeVerVista(definicion, rol)).toBe(false);
  });
});

describe('barra de páginas', () => {
  it('administración ve las cuatro páginas', async () => {
    montarAdmin('/administracion/catalogo');
    const nav = await screen.findByRole('navigation', { name: 'Páginas de administración' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Catálogo', 'Actividades', 'Reglas y umbrales', 'Usuarios']);
    expect(within(nav).getByRole('link', { name: 'Catálogo' })).toHaveAttribute('aria-current', 'page');
  });

  it('coordinación de carrera no ve Usuarios y la ruta directa dice «No tenés acceso a esta sección»', async () => {
    montarAdmin('/administracion/catalogo', { perfil: 'coordinacion' });
    const nav = await screen.findByRole('navigation', { name: 'Páginas de administración' });
    expect(within(nav).queryByRole('link', { name: 'Usuarios' })).toBeNull();
    montarAdmin('/administracion/usuarios', { perfil: 'coordinacion' });
    expect(await screen.findByText(/No tenés acceso a esta sección/)).toBeInTheDocument();
  });

  it('sin página elegida va al catálogo', async () => {
    montarAdmin('/administracion');
    expect(await screen.findByRole('heading', { name: 'Catálogo' })).toBeInTheDocument();
  });
});

describe('catálogo: alta y edición según el rol', () => {
  it('coordinación de carrera da de alta una materia y aparece en la tabla', async () => {
    const { cliente } = montarAdmin('/administracion/catalogo', { perfil: 'coordinacion' });
    fireEvent.click(await screen.findByRole('button', { name: 'Nueva materia' }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Código/ }), { target: { value: 'PROG9' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre/ }), { target: { value: 'Programación IX' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear materia' }));
    expect(await screen.findByText(/La materia se creó correctamente/)).toBeInTheDocument();
    await waitFor(async () => {
      expect((await filasDe(cliente, 'materia')).map((m) => m.codigo)).toContain('PROG9');
    });
    expect(await screen.findByText('PROG9')).toBeInTheDocument();
  });

  it('el código duplicado marca el campo y no envía nada', async () => {
    const { cliente, seed } = montarAdmin('/administracion/catalogo');
    const antes = seed.tablas.materia.length;
    fireEvent.click(await screen.findByRole('button', { name: 'Nueva materia' }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Código/ }), { target: { value: 'PROG1' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre/ }), { target: { value: 'Repetida' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear materia' }));
    expect(await screen.findByText('Ya existe una materia con ese código')).toBeInTheDocument();
    expect(await filasDe(cliente, 'materia')).toHaveLength(antes);
  });

  it('coordinación de carrera ve los periodos en solo lectura y administración puede crear', async () => {
    const lectura = montarAdmin('/administracion/catalogo', { perfil: 'coordinacion' });
    fireEvent.click(await screen.findByText('Periodos'));
    expect((await screen.findAllByText(/solo lectura/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Nuevo periodo' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Editar periodo/ })).toBeNull();
    lectura.unmount();
    montarAdmin('/administracion/catalogo');
    fireEvent.click(await screen.findByText('Periodos'));
    expect(await screen.findByRole('button', { name: 'Nuevo periodo' })).toBeInTheDocument();
  });

  it('administración crea una carrera; el alta de periodo valida el formato AAAA-NC', async () => {
    const { cliente } = montarAdmin('/administracion/catalogo');
    fireEvent.click(await screen.findByText('Periodos'));
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo periodo' }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Código/ }), { target: { value: '2027-1' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre/ }), { target: { value: 'Periodo 2027' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Inicio/ }), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Fin/ }), { target: { value: '2027-07-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear periodo' }));
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: /Código/ })).toHaveAttribute('aria-invalid', 'true');
    });
    expect(screen.getAllByText('Formato AAAA-NC, por ejemplo 2026-2C').length).toBeGreaterThanOrEqual(2);
    fireEvent.change(screen.getByRole('textbox', { name: /Código/ }), { target: { value: '2027-1C' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear periodo' }));
    expect(await screen.findByText(/El periodo se creó correctamente/)).toBeInTheDocument();
    expect((await filasDe(cliente, 'periodo')).map((p) => p.codigo)).toContain('2027-1C');
  });

  it('si la base rechaza la escritura por RLS muestra el mensaje y no deja nada en la tabla', async () => {
    const { cliente } = montarAdmin('/administracion/catalogo', {
      // La primera consulta a `materia` es la del catálogo; la segunda es la inserción.
      fallar: (info) =>
        info.tabla === 'materia' && !info.head && info.numero === 2
          ? { message: 'new row violates row-level security policy for table "materia"', code: '42501', esRed: false }
          : null,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Nueva materia' }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Código/ }), { target: { value: 'PROG8' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre/ }), { target: { value: 'Rechazada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear materia' }));
    expect(await screen.findByText(MENSAJE_SIN_PERMISO)).toBeInTheDocument();
    expect((await filasDe(cliente, 'materia')).map((m) => m.codigo)).not.toContain('PROG8');
    expect(screen.queryByText('PROG8', { selector: 'td, span' })).toBeNull();
  });
});

describe('catálogo: dictados', () => {
  it('crea un dictado desde una plantilla con las reglas copiadas y los umbrales por defecto', async () => {
    const { cliente, seed } = montarAdmin('/administracion/catalogo', {
      alterarSeed: (s) => {
        // Libera la combinación materia-periodo-campus de PROG3 para poder darla de alta de nuevo.
        const materia = s.tablas.materia.find((m) => m.codigo === 'PROG3');
        s.tablas.dictado = s.tablas.dictado.filter((d) => d.materia_id !== materia?.id);
      },
    });
    fireEvent.click(await screen.findByText('Dictados'));
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo dictado' }));
    await elegirOpcion(/Materia/, 'PROG3 · Programación III');
    fireEvent.change(screen.getByRole('textbox', { name: /Id del curso/ }), { target: { value: '9876' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre del curso/ }), { target: { value: 'Programación II (alta de prueba)' } });
    fireEvent.change(screen.getByRole('combobox', { name: /Reglas de partida/ }), { target: { value: 'prog2-tupad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear dictado' }));
    expect(await screen.findByText(/Las actividades llegan con el primer relevamiento/)).toBeInTheDocument();
    const creado = (await filasDe(cliente, 'dictado')).find((d) => d.moodle_course_id === 9876);
    expect(creado).toBeDefined();
    expect(creado?.reglas).toEqual(PLANTILLAS.find((p) => p.id === 'prog2-tupad')?.reglas);
    expect(creado?.umbrales).toEqual({});
    expect(creado?.estado).toBe('activo');
    expect(seed.tablas.dictado.some((d) => d.moodle_course_id === 9876)).toBe(false);
  });

  it('cierra y reabre un dictado con confirmación y sin ofrecer el borrado', async () => {
    const { cliente } = montarAdmin('/administracion/catalogo');
    fireEvent.click(await screen.findByText('Dictados'));
    const botones = await screen.findAllByRole('button', { name: /^Cerrar dictado/ });
    expect(screen.queryByRole('button', { name: /borrar|eliminar/i })).toBeNull();
    const primero = botones[0];
    if (primero === undefined) throw new Error('No hay botones de cierre');
    fireEvent.click(primero);
    const modal = await screen.findByRole('dialog');
    fireEvent.click(within(modal).getByRole('button', { name: 'Cerrar' }));
    await waitFor(async () => {
      expect((await filasDe(cliente, 'dictado')).filter((d) => d.estado === 'cerrado')).toHaveLength(1);
    });
    const reabrir = await screen.findByRole('button', { name: /^Reabrir dictado/ });
    fireEvent.click(reabrir);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reabrir' }));
    await waitFor(async () => {
      expect((await filasDe(cliente, 'dictado')).every((d) => d.estado === 'activo')).toBe(true);
    });
  });

  it('en comisiones explica cómo dar de alta una «no catalogada» y completa el nombre desde el aviso', async () => {
    const { cliente, seed } = montarAdmin('/administracion/catalogo');
    fireEvent.click(await screen.findByText('Comisiones'));
    expect(await screen.findByText(/comisión no catalogada: M25 C4-16/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Nueva comisión' }));
    await elegirOpcion(/Dictado/, 'PROG1 · 2026-2C · sede-a');
    fireEvent.change(screen.getByRole('textbox', { name: /Aviso de la skill/ }), { target: { value: 'comisión no catalogada: M25 C4-16' } });
    expect(screen.getByRole('textbox', { name: /Nombre/ })).toHaveValue('M25 C4-16');
    fireEvent.change(screen.getByRole('textbox', { name: /Id del grupo/ }), { target: { value: '88123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear comisión' }));
    expect(await screen.findByText(/La comisión se creó correctamente/)).toBeInTheDocument();
    const nueva = (await filasDe(cliente, 'comision')).find((c) => c.moodle_group_id === 88123);
    expect(nueva?.nombre).toBe('M25 C4-16');
    expect(nueva?.estado).toBe('activa');
    expect(seed.tablas.comision.some((c) => c.moodle_group_id === 88123)).toBe(false);
  });

  it('un grupo de Moodle repetido nombra la comisión que ya lo usa', async () => {
    const { seed } = montarAdmin('/administracion/catalogo');
    const existente = seed.tablas.comision[0];
    if (existente === undefined) throw new Error('El seed no trae comisiones');
    fireEvent.click(await screen.findByText('Comisiones'));
    fireEvent.click(await screen.findByRole('button', { name: 'Nueva comisión' }));
    const dictado = seed.tablas.dictado.find((d) => d.id === existente.dictado_id);
    const materia = seed.tablas.materia.find((m) => m.id === dictado?.materia_id);
    await elegirOpcion(/Dictado/, `${materia?.codigo ?? ''} · 2026-2C · sede-a`);
    fireEvent.change(screen.getByRole('textbox', { name: /Id del grupo/ }), { target: { value: String(existente.moodle_group_id) } });
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre/ }), { target: { value: 'Otra' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear comisión' }));
    expect(await screen.findByText(new RegExp(`ya lo usa la comisión «${existente.nombre}»`, 'i'))).toBeInTheDocument();
  });
});

describe('accesibilidad', () => {
  it('el catálogo no tiene violaciones detectables por axe', async () => {
    const { container } = montarAdmin('/administracion/catalogo');
    await screen.findByRole('button', { name: 'Nueva materia' });
    await verificarAccesibilidad(container);
  });
});
