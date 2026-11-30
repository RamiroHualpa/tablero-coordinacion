/**
 * Pruebas de la vista Simulador contra el cliente demo: reglas vigentes → delta 0, cambios con resultado
 * conocido en el seed, pesos que no suman, propuesta en la bitácora, no escritura en `dictado` y modo
 * exploración.
 */

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { SeedDemo } from '../../../datos/cliente-demo';
import { catalogoDeReglas, evaluarCondiciones } from '../../../datos/evaluarCondiciones';
import { verificarAccesibilidad } from '../../../pruebas/axe';
import { leerSeed } from '../../../pruebas/ayudas';
import { entradaDelSeed, montar } from '../../planificacion/pruebas/ayudas';
import type { OpcionesMontaje } from '../../planificacion/pruebas/ayudas';
import definicion from '../index';
import Simulador from '../Simulador';
import { validarSimulacion } from '../parametros/validar';

function Sonda() {
  const { pathname, search } = useLocation();
  return <output data-testid="url">{`${pathname}${search}`}</output>;
}

function Rutas() {
  return (
    <>
      <Routes>
        <Route path="/simulador" element={<Simulador />} />
        <Route path="/administracion/reglas" element={<p>Vista Administración</p>} />
      </Routes>
      <Sonda />
    </>
  );
}

function dictadoDe(seed: SeedDemo, codigo: string) {
  const materia = seed.tablas.materia.find((m) => m.codigo === codigo);
  const dictado = seed.tablas.dictado.find((d) => d.materia_id === materia?.id);
  if (dictado === undefined) throw new Error(`Sin dictado de ${codigo}`);
  return dictado;
}

function abrir(codigo = 'PROG1', opciones: OpcionesMontaje = {}) {
  const dictado = dictadoDe(leerSeed(), codigo);
  const m = montar(<Rutas />, { ...opciones, ruta: `/simulador?d=${dictado.id}` });
  return { ...m, dictado };
}

async function abrirConReglas(opciones: OpcionesMontaje = {}) {
  const m = abrir('PROG1', opciones);
  await screen.findByText('Sin diferencias con las reglas vigentes', undefined, { timeout: 15_000 });
  return m;
}

function totalDe(condicion: string): string[] {
  const tabla = screen.getByRole('table', { name: `Delta de ${condicion}` });
  const fila = within(tabla)
    .getAllByRole('row')
    .find((r) => within(r).queryByRole('rowheader')?.textContent === 'Total');
  if (fila === undefined) throw new Error('sin fila total');
  return within(fila).getAllByRole('cell').map((c) => c.textContent);
}

describe('Simulador: reglas vigentes', () => {
  it('sin cambios todos los deltas son 0 y se indica «Sin diferencias con las reglas vigentes»', async () => {
    await abrirConReglas();
    for (const nombre of ['Habilitado al 2.º parcial', 'Promociona']) {
      const total = totalDe(nombre);
      expect(total[3]).toMatch(/^=?\s*0 \(0 pp\)$/u);
    }
    expect(screen.getByRole('button', { name: 'Revertir todo' })).toBeDisabled();
    expect(screen.getByRole('table', { name: 'Estado final: vigente por simulado' })).toBeInTheDocument();
  });

  it('no escribe nada: ni en dictado ni en actividad, y el cliente demo no registra escrituras', async () => {
    const m = await abrirConReglas();
    const nota = await screen.findByLabelText(/Aprobación mínima de «tp1»/);
    fireEvent.change(nota, { target: { value: '95' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Revertir todo' })).toBeEnabled();
    });
    expect(m.cliente.hayEscrituras()).toBe(false);
    const dictado = (await m.cliente.from('dictado').select('*').eq('id', m.dictado.id)).data?.[0];
    expect(dictado?.reglas).toEqual(m.dictado.reglas);
    expect((await m.cliente.from('actividad').select('*').eq('dictado_id', m.dictado.id)).data).toEqual(
      leerSeed().tablas.actividad.filter((a) => a.dictado_id === m.dictado.id),
    );
  });
});

describe('Simulador: cambios con resultado conocido', () => {
  it('subir la aprobación mínima de TP 1 cambia «Habilitado» como lo calcula el evaluador, y «Revertir todo» lo deja igual', async () => {
    const m = await abrirConReglas();
    const entrada = entradaDelSeed(m.seed, 'PROG1');
    const activas = entrada.filas.inscripciones.filter((i) => i.estado === 'activa');
    const cuenta = (actividades: typeof entrada.filas.actividades): number => {
      const r = evaluarCondiciones(
        m.dictado,
        actividades,
        activas.map((i) => ({ id: i.id, resultados: entrada.filas.resultados.filter((x) => x.inscripcion_id === i.id) })),
      );
      return activas.filter((i) => r.porAlumno.get(i.id)?.condiciones.habilitado_p2?.cumple === true).length;
    };
    const antes = cuenta(entrada.filas.actividades);
    const despues = cuenta(entrada.filas.actividades.map((a) => (a.clave === 'tp1' ? { ...a, aprobacion_min: 95 } : a)));
    expect(despues).toBeLessThan(antes);

    fireEvent.change(await screen.findByLabelText(/Aprobación mínima de «tp1»/), { target: { value: '95' } });
    await waitFor(() => {
      const total = totalDe('Habilitado al 2.º parcial');
      expect(total[1]?.startsWith(`${String(antes)} (`)).toBe(true);
      expect(total[2]?.startsWith(`${String(despues)} (`)).toBe(true);
      expect(total[3]).toContain(`−${String(antes - despues)}`);
    });
    expect(screen.queryByText('Sin diferencias con las reglas vigentes')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Revertir todo' }));
    await screen.findByText('Sin diferencias con las reglas vigentes');
  });

  it('un peso que deja de sumar 1 avisa y bloquea la nota final', async () => {
    await abrirConReglas();
    fireEvent.change(await screen.findByLabelText(/Peso de tpi/), { target: { value: '0.9' } });
    expect(await screen.findByText('Los pesos de la nota final no suman 1')).toBeInTheDocument();
    // Las condiciones siguen calculándose.
    expect(screen.getByRole('table', { name: 'Delta de Promociona' })).toBeInTheDocument();
  });

  it('copiar las reglas simuladas deja en el portapapeles un JSON que valida contra el esquema', async () => {
    const escribir = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escribir }, configurable: true });
    await abrirConReglas();
    // Dos pesos que siguen sumando 1 (tpi 0,4 → 0,5 y parcial 1 0,3 → 0,2).
    fireEvent.change(await screen.findByLabelText(/Peso de tpi/), { target: { value: '0.5' } });
    fireEvent.change(await screen.findByLabelText(/Peso de parcial1/), { target: { value: '0.2' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copiar reglas simuladas' })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Copiar reglas simuladas' }));
    await screen.findByText('Reglas simuladas copiadas al portapapeles.');
    const json = String((escribir.mock.calls[0] as unknown[] | undefined)?.[0]);
    const reglas: unknown = JSON.parse(json);
    const entrada = entradaDelSeed(leerSeed(), 'PROG1');
    const validacion = validarSimulacion(reglas, catalogoDeReglas(entrada.filas.actividades));
    expect(validacion.estado).toBe('ok');
    expect(validacion.erroresEsquema).toEqual([]);
    expect(validacion.pesosNoSuman).toBe(false);
    expect(entrada.dictado.reglas).not.toEqual(reglas);
  });
});

describe('Simulador: proponer el cambio', () => {
  it('sin motivo el botón está deshabilitado; con motivo inserta en la bitácora (ámbito dictado) sin tocar las reglas', async () => {
    const m = await abrirConReglas();
    const boton = screen.getByRole('button', { name: 'Proponer el cambio' });
    expect(boton).toBeDisabled();
    fireEvent.change(await screen.findByLabelText(/Aprobación mínima de «tp1»/), { target: { value: '70' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Revertir todo' })).toBeEnabled();
    });
    expect(screen.getByRole('button', { name: 'Proponer el cambio' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Motivo de la propuesta/), { target: { value: 'Deserción del 17 % en C4-03' } });
    const antes = ((await m.cliente.from('bitacora').select('*')).data ?? []).length;
    fireEvent.click(screen.getByRole('button', { name: 'Proponer el cambio' }));
    await screen.findByText('Propuesta registrada en la bitácora');
    const filas = (await m.cliente.from('bitacora').select('*')).data ?? [];
    expect(filas).toHaveLength(antes + 1);
    const nueva = filas.find((f) => f.texto.includes('Deserción del 17 % en C4-03'));
    expect(nueva?.ambito).toBe('dictado');
    expect(nueva?.ambito_id).toBe(m.dictado.id);
    expect(nueva?.automatica).toBe(false);
    expect(nueva?.texto).toContain('60 → 70');
    expect(nueva?.texto).toContain('Habilitado al 2.º parcial');
    expect(screen.getByRole('link', { name: /Ir a Administración/ })).toHaveAttribute('href', expect.stringContaining('/administracion/reglas'));
    const dictado = (await m.cliente.from('dictado').select('*').eq('id', m.dictado.id)).data?.[0];
    expect(dictado?.reglas).toEqual(m.dictado.reglas);
  });
});

describe('Simulador: modo exploración y dictado sin reglas', () => {
  it('un tutor puede cambiar parámetros pero no ve «Proponer el cambio» ni el enlace a Administración', async () => {
    const m = await abrirConReglas({ perfil: 'tutor' });
    expect(screen.getByText(/Modo exploración/)).toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText(/Aprobación mínima de «tp1»/), { target: { value: '70' } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Revertir todo' })).toBeEnabled();
    });
    expect(screen.queryByRole('button', { name: 'Proponer el cambio' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Administración/ })).not.toBeInTheDocument();
    // Ve el delta de su comisión.
    const tabla = screen.getByRole('table', { name: 'Delta de Habilitado al 2.º parcial' });
    expect(within(tabla).getAllByRole('row')).toHaveLength(3);
    expect(m.cliente.hayEscrituras()).toBe(false);
  });

  it('un dictado sin reglas ofrece una plantilla como base y aclara que no es la regla vigente', async () => {
    abrir('PROG2');
    expect(await screen.findByText('Este dictado no tiene reglas', undefined, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.getByText(/no es la regla vigente del dictado/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('combobox', { name: 'Plantilla de reglas' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Programación II (TUPaD)', hidden: true }));
    await screen.findByRole('button', { name: 'Revertir todo' }, { timeout: 15_000 });
    expect(screen.getByText('Sin diferencias con las reglas vigentes')).toBeInTheDocument();
  });
});

describe('Simulador: definición y accesibilidad', () => {
  it('se registra con orden 31', () => {
    expect(definicion.id).toBe('simulador');
    expect(definicion.ruta).toBe('/simulador');
    expect(definicion.orden).toBe(31);
  });

  it('no tiene violaciones de accesibilidad', async () => {
    await abrirConReglas();
    await expect(verificarAccesibilidad(document.body)).resolves.toBeUndefined();
  });
});
