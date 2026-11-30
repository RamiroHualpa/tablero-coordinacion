/** Pruebas de la página Reglas y umbrales contra el cliente demo (el editor CodeMirror se reemplaza por un área de texto). */

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { SeedDemo } from '../../../datos/cliente-demo';
import { leerSeed } from '../../../pruebas/ayudas';
import Administracion from '../Administracion';
import { PLANTILLAS } from '../validacion/plantillas';
import { textoDeReglas } from '../validacion/reglas';
import { filasDe, montar } from './montaje';
import type { OpcionesMontaje } from './montaje';

vi.mock('../componentes/EditorJson', () => ({
  default: ({ valor, alCambiar, etiqueta, soloLectura }: { valor: string; alCambiar: (t: string) => void; etiqueta: string; soloLectura?: boolean }) => (
    <textarea
      aria-label={etiqueta}
      value={valor}
      readOnly={soloLectura === true}
      onChange={(e) => {
        alCambiar(e.currentTarget.value);
      }}
    />
  ),
}));

function dictadoDe(seed: SeedDemo, codigoMateria: string) {
  const materia = seed.tablas.materia.find((m) => m.codigo === codigoMateria);
  const dictado = seed.tablas.dictado.find((d) => d.materia_id === materia?.id);
  if (dictado === undefined) throw new Error(`El seed no trae el dictado de ${codigoMateria}`);
  return dictado;
}

function montarReglas(codigoMateria: string, opciones: OpcionesMontaje = {}) {
  const id = dictadoDe(leerSeed(), codigoMateria).id;
  return montar(
    <Routes>
      <Route path="/administracion/:pagina?" element={<Administracion />} />
    </Routes>,
    { ruta: `/administracion/reglas?dictado=${id}`, ...opciones },
  );
}

const esperarEditor = (): Promise<HTMLElement> => screen.findByRole('textbox', { name: 'Reglas del dictado (JSON)' });
const editor = (): HTMLTextAreaElement => screen.getByRole('textbox', { name: 'Reglas del dictado (JSON)' });

async function elegirOpcion(etiqueta: RegExp | string, opcion: string): Promise<void> {
  // El desplegable de Mantine existe en jsdom pero figura como oculto; se busca dentro de su propia lista.
  const combo = screen.getByRole('combobox', { name: etiqueta });
  fireEvent.click(combo);
  const lista = await waitFor(() => {
    const encontrada = document.getElementById(combo.getAttribute('aria-controls') ?? '');
    if (encontrada === null) throw new Error('El desplegable todavía no se abrió');
    return encontrada;
  });
  fireEvent.click(within(lista).getByRole('option', { name: opcion, hidden: true }));
}

describe('editor de reglas', () => {
  it('un dictado sin reglas muestra el estado vacío y no se puede guardar', async () => {
    montarReglas('PROG2');
    expect(await screen.findByText('Este dictado no tiene reglas todavía')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar reglas' })).toBeDisabled();
    expect(await screen.findByRole('textbox', { name: 'Reglas del dictado (JSON)' })).toHaveValue('');
  });

  it('cargar una plantilla llena el editor sin guardar nada y marca las claves que el dictado no tiene', async () => {
    const { cliente, seed } = montarReglas('PROG2');
    const dictado = dictadoDe(seed, 'PROG2');
    await screen.findByText('Este dictado no tiene reglas todavía');
    await elegirOpcion('Partir de una plantilla', 'Programación II (TUPaD)');
    fireEvent.click(screen.getByRole('button', { name: 'Cargar plantilla' }));
    const plantilla = PLANTILLAS.find((p) => p.id === 'prog2-tupad');
    await waitFor(() => {
      expect(editor().value).toBe(textoDeReglas(plantilla?.reglas));
    });
    expect((await filasDe(cliente, 'dictado')).find((d) => d.id === dictado.id)?.reglas).toEqual({});
    const panel = await screen.findByRole('region', { name: 'Problemas de las reglas' });
    expect(within(panel).getAllByText(/clave_desconocida/).length).toBeGreaterThan(0);
    expect(within(panel).getAllByText(/La clave tp_u1 no existe en este dictado/).length).toBeGreaterThan(0);
    expect(within(panel).getAllByRole('link', { name: 'Ir a la clasificación de actividades' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Guardar reglas' })).toBeDisabled();
  });

  it('un JSON mal formado marca la línea y bloquea el guardado', async () => {
    montarReglas('PROG1');
    await screen.findByRole('textbox', { name: 'Reglas del dictado (JSON)' });
    fireEvent.change(editor(), { target: { value: '{\n  "version": 1,\n  "condiciones": [\n}' } });
    const panel = await screen.findByRole('region', { name: 'Problemas de las reglas' });
    expect(within(panel).getByText(/json_invalido/)).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Línea 4' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar reglas' })).toBeDisabled();
  });

  it('informa operador_desconocido, ciclo_de_condiciones y pesos_no_suman_uno', async () => {
    montarReglas('PROG1');
    await esperarEditor();
    const reglas = {
      version: 1,
      condiciones: [
        { id: 'a', nombre: 'A', si: { casi_todas: [{ aprobada: 'tp1' }] } },
        { id: 'b', nombre: 'B', si: { condicion: 'c' } },
        { id: 'c', nombre: 'C', si: { condicion: 'b' } },
      ],
      nota_final: { ponderada: [['tp1', 0.5], ['parcial1', 0.2]] },
    };
    fireEvent.change(editor(), { target: { value: JSON.stringify(reglas, null, 2) } });
    const panel = await screen.findByRole('region', { name: 'Problemas de las reglas' });
    for (const codigo of ['operador_desconocido', 'ciclo_de_condiciones', 'pesos_no_suman_uno']) {
      expect(within(panel).getAllByText(new RegExp(codigo)).length, codigo).toBeGreaterThan(0);
    }
    expect(screen.getByRole('button', { name: 'Guardar reglas' })).toBeDisabled();
  });

  it('guarda las reglas válidas y deja una entrada automática en la bitácora del dictado', async () => {
    const { cliente, seed } = montarReglas('PROG1');
    const dictado = dictadoDe(seed, 'PROG1');
    await esperarEditor();
    expect(screen.getByRole('button', { name: 'Guardar reglas' })).toBeDisabled();
    fireEvent.change(editor(), { target: { value: editor().value.replace('Habilitado al 2.º parcial', 'Habilitado al segundo parcial') } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Guardar reglas' })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reglas' }));
    expect(await screen.findByText(/Reglas guardadas/)).toBeInTheDocument();
    const guardado = (await filasDe(cliente, 'dictado')).find((d) => d.id === dictado.id);
    expect(JSON.stringify(guardado?.reglas)).toContain('Habilitado al segundo parcial');
    const entrada = (await filasDe(cliente, 'bitacora')).find((b) => b.texto.startsWith('Reglas:'));
    expect(entrada).toMatchObject({ ambito: 'dictado', ambito_id: dictado.id, automatica: true });
    expect(entrada?.texto).toBe('Reglas: condición habilitado_p2 modificada');
  });

  it('si otra persona guardó antes, rechaza el guardado, muestra las diferencias y permite recargar', async () => {
    const { cliente, seed } = montarReglas('PROG1');
    const dictado = dictadoDe(seed, 'PROG1');
    await esperarEditor();
    const ajeno = { version: 1, condiciones: [{ id: 'ajena', nombre: 'Cambio ajeno', si: { aprobada: 'tp1' } }] };
    fireEvent.change(editor(), { target: { value: editor().value.replace('Promociona', 'Promociona con otro nombre') } });
    await cliente.from('dictado').update({ reglas: ajeno }).eq('id', dictado.id);
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar reglas' }));
    expect(await screen.findByText('Otra persona guardó cambios mientras editabas')).toBeInTheDocument();
    expect(screen.getByLabelText('Diferencias con la versión actual')).toBeInTheDocument();
    expect((await filasDe(cliente, 'dictado')).find((d) => d.id === dictado.id)?.reglas).toEqual(ajeno);
    fireEvent.click(screen.getByRole('button', { name: 'Recargar la versión actual' }));
    await waitFor(() => {
      expect(editor().value).toBe(textoDeReglas(ajeno));
    });
  });

  it('«Probar» muestra comisión × condición con las reglas guardadas al lado y no escribe nada', async () => {
    const { cliente, seed, espiado } = montarReglas('PROG1');
    const dictado = dictadoDe(seed, 'PROG1');
    const comisiones = seed.tablas.comision.filter((c) => c.dictado_id === dictado.id);
    const probar = await screen.findByRole('button', { name: 'Probar con los datos del dictado' });
    await waitFor(() => {
      expect(probar).toBeEnabled();
    });
    fireEvent.click(probar);
    const tabla = await screen.findByRole('table', { name: 'Alumnos que cumplen cada condición, por comisión' });
    for (const c of comisiones) expect(within(tabla).getByText(c.nombre)).toBeInTheDocument();
    expect(within(tabla).getByText('Todas las comisiones')).toBeInTheDocument();
    expect(within(tabla).getAllByText(/Con estas reglas: \d+ \(\d+ ?%\)/).length).toBeGreaterThan(0);
    expect(within(tabla).getAllByText(/Guardadas: \d+ \(\d+ ?%\)/).length).toBeGreaterThan(0);
    expect(espiado.consultas.length).toBeGreaterThan(0);
    expect((await filasDe(cliente, 'bitacora')).length).toBe(seed.tablas.bitacora.length);
  });

  it('sin relevamientos «Probar» queda deshabilitado con su explicación', async () => {
    montarReglas('PROG1', {
      alterarSeed: (seed) => {
        const dictado = dictadoDe(seed, 'PROG1');
        seed.tablas.snapshot = seed.tablas.snapshot.filter((s) => s.dictado_id !== dictado.id);
      },
    });
    expect(await screen.findByText('Este dictado no tiene datos todavía.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Probar con los datos del dictado' })).toBeDisabled();
  });

  it('un rol sin capacidad de escritura ve el editor en solo lectura y sin botón de guardar', async () => {
    montarReglas('PROG1', { perfil: 'tutor' });
    expect(await screen.findByText(/no modificarlos/)).toBeInTheDocument();
    expect(editor()).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Guardar reglas' })).toBeNull();
  });

  it('copiar de otro dictado de la misma materia muestra las diferencias y solo carga el editor', async () => {
    const { cliente, seed } = montarReglas('PROG1', {
      alterarSeed: (s) => {
        const original = dictadoDe(s, 'PROG1');
        s.tablas.dictado.push({ ...structuredClone(original), id: 'd1c10000-0000-4000-8000-000000000001', moodle_course_id: 5555, nombre_curso: 'PROG1 anterior', reglas: {}, umbrales: { desercion_critica: 0.2 } });
      },
    });
    await esperarEditor();
    await elegirOpcion('Dictado de origen', 'PROG1 · 2026-2C · sede-a');
    expect(await screen.findByLabelText('Diferencias de reglas')).toBeInTheDocument();
    expect(screen.getByLabelText('Diferencias de umbrales')).toHaveTextContent('desercion_critica');
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar al editor (sin guardar)' }));
    await waitFor(() => {
      expect(editor()).toHaveValue('');
    });
    expect((await filasDe(cliente, 'dictado')).find((d) => d.id === dictadoDe(seed, 'PROG1').id)?.reglas).toEqual(dictadoDe(seed, 'PROG1').reglas);
  });
});

describe('umbrales', () => {
  async function abrirUmbrales(codigo = 'PROG1', opciones: OpcionesMontaje = {}) {
    const montaje = montarReglas(codigo, opciones);
    fireEvent.click(await screen.findByRole('tab', { name: 'Umbrales' }));
    await screen.findByRole('button', { name: 'Guardar umbrales' });
    return montaje;
  }
  const campo = (nombre: string): HTMLInputElement => screen.getByRole('textbox', { name: nombre });

  it('rechaza una crítica menor que el aviso con el mensaje de la spec y no deja guardar', async () => {
    await abrirUmbrales();
    fireEvent.change(campo('Deserción: aviso'), { target: { value: '0.20' } });
    expect(await screen.findByText('La crítica debe ser mayor o igual que el aviso')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar umbrales' })).toBeDisabled();
  });

  it('valida porcentajes entre 0 y 1 y días enteros positivos', async () => {
    await abrirUmbrales();
    fireEvent.change(campo('Deserción: crítica'), { target: { value: '1.5' } });
    expect(await screen.findByText('Debe estar entre 0 y 1')).toBeInTheDocument();
    fireEvent.change(campo('Días para considerar activo'), { target: { value: '0' } });
    expect(await screen.findByText('Debe ser un entero positivo')).toBeInTheDocument();
  });

  it('guarda lo tocado, avisa que se recalcula en la próxima ingesta y registra la bitácora; restaurar vuelve a los defaults', async () => {
    const { cliente, seed } = await abrirUmbrales();
    const dictado = dictadoDe(seed, 'PROG1');
    fireEvent.change(campo('Deserción: crítica'), { target: { value: '0.2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar umbrales' }));
    expect(await screen.findByText(/se recalculan en la próxima ingesta/)).toBeInTheDocument();
    expect((await filasDe(cliente, 'dictado')).find((d) => d.id === dictado.id)?.umbrales).toEqual({ desercion_critica: 0.2 });
    expect((await filasDe(cliente, 'bitacora')).some((b) => b.automatica && b.texto === 'Umbrales: desercion_critica 0.15 → 0.2')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Restaurar valores por defecto' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => {
      expect(campo('Deserción: crítica')).toHaveValue('0.15');
    });
    expect((await filasDe(cliente, 'dictado')).find((d) => d.id === dictado.id)?.umbrales).toEqual({ desercion_critica: 0.2 });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar umbrales' }));
    await waitFor(async () => {
      expect((await filasDe(cliente, 'dictado')).find((d) => d.id === dictado.id)?.umbrales).toEqual({});
    });
  });

  it('muestra el valor por defecto de cada campo y conserva las claves desconocidas', async () => {
    await abrirUmbrales('PROG1', {
      alterarSeed: (s) => {
        dictadoDe(s, 'PROG1').umbrales = { clave_nueva_del_change_7: 3 };
      },
    });
    expect(screen.getAllByText(/Valor por defecto: 0.15/).length).toBeGreaterThan(0);
    expect(screen.getByText(/clave_nueva_del_change_7/)).toBeInTheDocument();
  });
});
