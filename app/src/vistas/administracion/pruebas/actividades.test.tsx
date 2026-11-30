/** Pruebas de la página Actividades (clasificación) contra el cliente demo. */

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import type { SeedDemo } from '../../../datos/cliente-demo';
import type { Actividad } from '../../../datos/tipos';
import { verificarAccesibilidad } from '../../../pruebas/axe';
import { leerSeed } from '../../../pruebas/ayudas';
import Administracion from '../Administracion';
import { sugerirClave } from '../validacion/sugeridor';
import { filasDe, montar } from './montaje';
import type { OpcionesMontaje } from './montaje';

function dictadoDe(seed: SeedDemo, codigoMateria: string) {
  const materia = seed.tablas.materia.find((m) => m.codigo === codigoMateria);
  const dictado = seed.tablas.dictado.find((d) => d.materia_id === materia?.id);
  if (dictado === undefined) throw new Error(`El seed no trae el dictado de ${codigoMateria}`);
  return dictado;
}

/** Deja las actividades del dictado como las crea la ingesta: sin clave, sin clasificar y sin incluir. */
function comoIngesta(codigoMateria: string): (seed: SeedDemo) => void {
  return (seed) => {
    const dictado = dictadoDe(seed, codigoMateria);
    for (const a of seed.tablas.actividad) {
      if (a.dictado_id !== dictado.id) continue;
      a.clave = null;
      a.clasificada = false;
      a.incluida = false;
      a.tipo = 'otro';
      a.obligatoria = false;
      a.aprobacion_min = null;
      a.aprobacion_etiquetas = null;
    }
  };
}

function montarActividades(codigoMateria: string, opciones: OpcionesMontaje = {}) {
  const idDe = dictadoDe(leerSeed(), codigoMateria).id;
  return montar(
    <Routes>
      <Route path="/administracion/:pagina?" element={<Administracion />} />
    </Routes>,
    { ruta: `/administracion/actividades?dictado=${idDe}`, ...opciones },
  );
}

const delDictado = (filas: Actividad[], dictadoId: string): Actividad[] => filas.filter((a) => a.dictado_id === dictadoId);

describe('página Actividades', () => {
  it('cuenta las sin clasificar y permite filtrarlas', async () => {
    const { seed } = montarActividades('PROG2', { alterarSeed: comoIngesta('PROG2') });
    const total = delDictado(seed.tablas.actividad, dictadoDe(seed, 'PROG2').id).length;
    expect(await screen.findByText(`${String(total)} sin clasificar`)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Sin clasificar', { selector: 'label, span' }));
    expect(await screen.findByRole('table', { name: /Actividades de/ })).toBeInTheDocument();
  });

  it('edita una fila: queda clasificada, con su clave, y deja una entrada automática en la bitácora', async () => {
    const { cliente, seed } = montarActividades('PROG2', { alterarSeed: comoIngesta('PROG2') });
    const dictado = dictadoDe(seed, 'PROG2');
    const objetivo = delDictado(seed.tablas.actividad, dictado.id).find((a) => sugerirClave(a.titulo) === 'tp_1');
    if (objetivo === undefined) throw new Error('El seed no trae un TP 1 en PROG2');
    fireEvent.click(await screen.findByRole('button', { name: `Editar ${objetivo.titulo}` }));
    const clave = await screen.findByRole('textbox', { name: /Clave/ });
    fireEvent.change(clave, { target: { value: 'tp_u1' } });
    fireEvent.click(screen.getByRole('switch', { name: /Obligatoria/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar clasificación' }));
    expect(await screen.findByText(/Clasificación guardada/)).toBeInTheDocument();
    const fila = (await filasDe(cliente, 'actividad')).find((a) => a.id === objetivo.id);
    expect(fila).toMatchObject({ clave: 'tp_u1', clasificada: true, obligatoria: true });
    const entrada = (await filasDe(cliente, 'bitacora')).find((b) => b.texto.startsWith('Clasificación:'));
    expect(entrada).toMatchObject({ ambito: 'dictado', ambito_id: dictado.id, automatica: true, alerta_id: null });
  });

  it('rechaza una clave que ya usa otra actividad del dictado y nombra la otra', async () => {
    const { seed } = montarActividades('PROG1');
    const dictado = dictadoDe(seed, 'PROG1');
    const filas = delDictado(seed.tablas.actividad, dictado.id);
    const conClave = filas.find((a) => a.clave === 'tp1');
    const otra = filas.find((a) => a.clave === null);
    if (conClave === undefined || otra === undefined) throw new Error('El seed no trae lo esperado en PROG1');
    fireEvent.click(await screen.findByRole('button', { name: `Editar ${otra.titulo}` }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Clave/ }), { target: { value: 'tp1' } });
    expect(await screen.findByText(new RegExp(`Esa clave ya la usa la actividad «${conClave.titulo}»`))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar clasificación' })).toBeDisabled();
  });

  it('renombrar una clave que usan las reglas advierte qué condición la usa y pide confirmar', async () => {
    const { cliente, seed } = montarActividades('PROG1');
    const filas = delDictado(seed.tablas.actividad, dictadoDe(seed, 'PROG1').id);
    const tp1 = filas.find((a) => a.clave === 'tp1');
    if (tp1 === undefined) throw new Error('El seed no trae tp1 en PROG1');
    fireEvent.click(await screen.findByRole('button', { name: `Editar ${tp1.titulo}` }));
    fireEvent.change(await screen.findByRole('textbox', { name: /Clave/ }), { target: { value: 'tp_1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar clasificación' }));
    expect(await screen.findByText('La condición habilitado_p2 usa tp1')).toBeInTheDocument();
    expect((await filasDe(cliente, 'actividad')).find((a) => a.id === tp1.id)?.clave).toBe('tp1');
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(async () => {
      expect((await filasDe(cliente, 'actividad')).find((a) => a.id === tp1.id)?.clave).toBe('tp_1');
    });
  });

  it('acepta las sugerencias de clave: asigna las que no chocan y deja las demás sin cambios', async () => {
    const { cliente, seed } = montarActividades('PROG2', { alterarSeed: comoIngesta('PROG2') });
    const dictado = dictadoDe(seed, 'PROG2');
    const sugeridas = delDictado(seed.tablas.actividad, dictado.id).filter((a) => sugerirClave(a.titulo) !== null);
    const botonPrincipal = await screen.findByRole('button', { name: `Aceptar sugerencias (${String(sugeridas.length)})` });
    fireEvent.click(botonPrincipal);
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getAllByRole('row').length).toBe(sugeridas.length + 1);
    fireEvent.click(within(modal).getByRole('button', { name: /^Asignar \d+ claves$/ }));
    expect(await screen.findByText(/Se asignaron \d+ claves/)).toBeInTheDocument();
    const despues = delDictado(await filasDe(cliente, 'actividad'), dictado.id);
    for (const a of despues) {
      const original = seed.tablas.actividad.find((x) => x.id === a.id);
      const propuesta = sugerirClave(original?.titulo ?? '');
      if (propuesta === null) expect(a.clave).toBeNull();
    }
    const conClave = despues.filter((a) => a.clave !== null);
    expect(conClave.length).toBeGreaterThan(0);
    expect(conClave.every((a) => a.clasificada)).toBe(true);
    expect(new Set(conClave.map((a) => a.clave)).size).toBe(conClave.length);
  });

  it('la edición masiva aplica un mismo valor a todas las seleccionadas con una sola sentencia', async () => {
    const { cliente, seed } = montarActividades('PROG2', { alterarSeed: comoIngesta('PROG2') });
    const dictado = dictadoDe(seed, 'PROG2');
    const sentencias: { valores: unknown }[] = [];
    const original = cliente.from.bind(cliente);
    cliente.from = ((tabla: Parameters<typeof original>[0]) => {
      const consulta = original(tabla);
      if (tabla === 'actividad') {
        const actualizar = consulta.update.bind(consulta);
        consulta.update = (valores) => {
          sentencias.push({ valores });
          return actualizar(valores);
        };
      }
      return consulta;
    }) as typeof cliente.from;
    const tareas = delDictado(seed.tablas.actividad, dictado.id).filter((a) => a.modulo === 'assign').slice(0, 3);
    for (const t of tareas) fireEvent.click(await screen.findByRole('checkbox', { name: `Seleccionar ${t.titulo}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Editar 3 seleccionadas' }));
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText(/3 actividades cambiarán de tipo/)).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Aplicar a 3 actividades' }));
    expect(await screen.findByText(/Se actualizaron 3 actividades y quedaron clasificadas/)).toBeInTheDocument();
    expect(sentencias).toHaveLength(1);
    const despues = delDictado(await filasDe(cliente, 'actividad'), dictado.id);
    for (const t of tareas) expect(despues.find((a) => a.id === t.id)).toMatchObject({ tipo: 'tp', clasificada: true });
    expect((await filasDe(cliente, 'bitacora')).some((b) => b.automatica && b.texto.includes('3 actividades cambiadas'))).toBe(true);
  });

  it('si la base rechaza el lote no cambia ninguna actividad y muestra el motivo', async () => {
    const { cliente, seed } = montarActividades('PROG2', {
      alterarSeed: comoIngesta('PROG2'),
      // La primera consulta a `actividad` es la lectura; la segunda es el lote.
      fallar: (info) =>
        info.tabla === 'actividad' && !info.head && info.numero === 2
          ? { message: 'permission denied for table actividad', code: '42501', esRed: false }
          : null,
    });
    const dictado = dictadoDe(seed, 'PROG2');
    const tareas = delDictado(seed.tablas.actividad, dictado.id).filter((a) => a.modulo === 'assign').slice(0, 2);
    for (const t of tareas) fireEvent.click(await screen.findByRole('checkbox', { name: `Seleccionar ${t.titulo}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Editar 2 seleccionadas' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Aplicar a 2 actividades' }));
    expect(await screen.findByText(/No se aplicó ningún cambio: Tu usuario no tiene permiso para esta operación/)).toBeInTheDocument();
    expect(delDictado(await filasDe(cliente, 'actividad'), dictado.id).every((a) => !a.clasificada)).toBe(true);
  });

  it('un rol sin la capacidad de escribir el catálogo ve la tabla en solo lectura', async () => {
    const { seed } = montarActividades('PROG1', { perfil: 'tutor' });
    const dictado = dictadoDe(seed, 'PROG1');
    expect(await screen.findByText(/no clasificarlas/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Editar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Aceptar sugerencias/ })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(dictado.id).toBeDefined();
  });

  it('la copia de clasificación avisa si no hay otro dictado de la misma materia', async () => {
    montarActividades('PROG1');
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar clasificación de otro dictado' }));
    expect(await screen.findByText(/No hay otro dictado de la misma materia/)).toBeInTheDocument();
  });

  it('no tiene violaciones de accesibilidad detectables', async () => {
    const { container } = montarActividades('PROG1');
    await screen.findByRole('table', { name: /Actividades de/ });
    await verificarAccesibilidad(container);
  });
});
