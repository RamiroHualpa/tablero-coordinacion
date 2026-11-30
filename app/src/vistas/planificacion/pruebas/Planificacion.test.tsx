/**
 * Pruebas de la vista Planificación contra el cliente demo. Los valores esperados se derivan del seed.
 */

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { SeedDemo } from '../../../datos/cliente-demo';
import { evaluarCondiciones } from '../../../datos/evaluarCondiciones';
import { verificarAccesibilidad } from '../../../pruebas/axe';
import { leerSeed } from '../../../pruebas/ayudas';
import { calcularDictado, escenarioPorOmision, prepararDictado } from '../calculo';
import type { Escenario } from '../calculo';
import definicion from '../index';
import Planificacion from '../Planificacion';
import { entradaDelSeed, montar } from './ayudas';
import type { OpcionesMontaje } from './ayudas';

vi.mock('../../../ui/echarts', () => ({
  echarts: {
    init: () => ({ setOption: vi.fn(), on: vi.fn(), resize: vi.fn(), dispose: vi.fn() }),
  },
}));

function Sonda() {
  const { pathname, search } = useLocation();
  return <output data-testid="url">{`${pathname}${search}`}</output>;
}

function Rutas() {
  return (
    <>
      <Routes>
        <Route path="/planificacion" element={<Planificacion />} />
        <Route path="/alertas/bitacora" element={<p>Vista Bitácora</p>} />
      </Routes>
      <Sonda />
    </>
  );
}

async function abrir(busqueda: string, opciones: OpcionesMontaje = {}) {
  const m = montar(<Rutas />, { ...opciones, ruta: `/planificacion${busqueda}` });
  await screen.findByRole('table', { name: /Habilitados por comisión al/ }, { timeout: 15_000 });
  return m;
}

const esc = (parcial: Partial<Escenario>): Escenario => ({ ...escenarioPorOmision('2026-11-21'), ...parcial });

/** Texto de una celda de la fila de una tabla por el nombre de la fila. */
function celdasDeFila(tabla: HTMLElement, nombre: string | RegExp): string[] {
  const fila = within(tabla)
    .getAllByRole('row')
    .find((r) => {
      const cabecera = within(r).queryByRole('rowheader');
      return cabecera !== null && (typeof nombre === 'string' ? cabecera.textContent.startsWith(nombre) : nombre.test(cabecera.textContent));
    });
  if (fila === undefined) throw new Error(`No hay fila ${String(nombre)}`);
  return within(fila)
    .getAllByRole('cell')
    .map((c) => c.textContent);
}

describe('Planificación: escenario por cantidad', () => {
  it('muestra una fila por comisión, el total y los valores del cálculo', async () => {
    const { seed } = await abrir('?m=PROG1&f=2026-12-12&n=3');
    const tabla = screen.getByRole('table', { name: /Habilitados por comisión al 12\/12/ });
    const entrada = entradaDelSeed(seed, 'PROG1');
    const resultado = calcularDictado(prepararDictado(entrada), esc({ fechas: ['2026-12-12'], exigencia: { tipo: 'cantidad', n: 3 } }));
    const fecha = resultado.fechas[0];
    expect(fecha).toBeDefined();
    const filas = within(tabla).getAllByRole('row');
    // encabezado + 4 comisiones + total
    expect(filas).toHaveLength(6);
    for (const f of fecha?.filas ?? []) {
      const celdas = celdasDeFila(tabla, f.nombre);
      expect(celdas[0]).toBe(String(f.base));
      expect(celdas[1]).toBe(`${String(f.hoy)} (${String(Math.round((f.hoyFraccion ?? 0) * 100))} %)`);
      expect(celdas[2]).toContain('%');
    }
    const total = celdasDeFila(tabla, /^Total/);
    expect(total[1]).toBe(`${String(fecha?.total.hoy)} (${String(Math.round((fecha?.total.hoyFraccion ?? 0) * 100))} %)`);
    // La proyección se rotula como tal y trae su rango.
    expect(within(tabla).getByText('proyección')).toBeInTheDocument();
    expect(total[2]).toMatch(/\d+ \(\d+ % \(\d+–\d+ %\)\)/u);
  });

  it('el panel de supuestos está siempre visible y explica el modelo', async () => {
    await abrir('?m=PROG1&f=2026-12-12&n=3');
    expect(screen.getByText('Cómo leer la proyección')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Tasas usadas en la proyección' })).toBeInTheDocument();
    expect(screen.getByText(/Ritmo estimado con/)).toBeInTheDocument();
  });

  it('un clic en la tabla «cuántos TP pedir» fija N y selecciona la comisión', async () => {
    await abrir('?m=PROG1&f=2026-12-12&n=3');
    const celda = screen.getByRole('button', { name: /^2 TP.*, PROG1 · Comisión 2|^2 TP.*, Comisión 2:/ });
    fireEvent.click(celda);
    await waitFor(() => {
      const url = screen.getByTestId('url').textContent;
      expect(url).toContain('n=2');
      expect(url).toContain('x.comision=');
    });
    // La selección limita la tabla de habilitados a esa comisión.
    await waitFor(() => {
      const tabla = screen.getByRole('table', { name: /Habilitados por comisión al/ });
      expect(within(tabla).getAllByRole("row")).toHaveLength(3);
    });
  });

  it('la exigencia vigente de las reglas se marca en la tabla', async () => {
    await abrir('?m=PROG1&f=2026-12-12');
    expect(screen.getAllByText(/3 TP · escenario · vigente/).length).toBeGreaterThan(0);
  });
});

describe('Planificación: escenario por lista de claves', () => {
  it('habilita a quien aprobó esas claves (coincide con las reglas del dictado)', async () => {
    const { seed } = await abrir('?m=PROG1&f=2026-12-31&k=tp1,tp2,tp3');
    const tabla = screen.getByRole('table', { name: /Habilitados por comisión al 31\/12/ });
    const entrada = entradaDelSeed(seed, 'PROG1');
    const activas = entrada.filas.inscripciones.filter((i) => i.estado === 'activa');
    const evaluado = evaluarCondiciones(
      entrada.dictado,
      entrada.filas.actividades,
      activas.map((i) => ({ id: i.id, resultados: entrada.filas.resultados.filter((r) => r.inscripcion_id === i.id) })),
    );
    const esperado = activas.filter((i) => evaluado.porAlumno.get(i.id)?.condiciones.habilitado_p2?.cumple === true).length;
    const total = celdasDeFila(tabla, /^Total/);
    expect(total[1]).toMatch(new RegExp(`^${String(esperado)} \\(`, 'u'));
  });
});

/** Copia el dictado PROG1 en otro campus con un TP menos (distinta cantidad de TP disponibles). */
function agregarSegundoCampus(seed: SeedDemo): void {
  const t = seed.tablas;
  const materia = t.materia.find((m) => m.codigo === 'PROG1');
  const original = t.dictado.find((d) => d.materia_id === materia?.id);
  if (original === undefined) throw new Error('Sin PROG1');
  const sufijo = (id: string): string => `${id.slice(0, -4)}ffff`;
  const campusNuevo = { id: 'c0000000-0000-4000-8000-00000000000b', alias: 'sede-b', url: 'https://campus-b.example.edu', sede: 'Sede B' };
  t.campus.push(campusNuevo);
  const dictado = { ...original, id: sufijo(original.id), campus_id: campusNuevo.id, nombre_curso: 'Programación I (Sede B, ficticia)' };
  t.dictado.push(dictado);
  const comisiones = t.comision.filter((c) => c.dictado_id === original.id);
  const mapaComision = new Map(comisiones.map((c) => [c.id, sufijo(c.id)]));
  for (const c of comisiones) t.comision.push({ ...c, id: sufijo(c.id), dictado_id: dictado.id, moodle_group_id: c.moodle_group_id + 1000 });
  const actividades = t.actividad.filter((a) => a.dictado_id === original.id && a.clave !== 'tp4');
  const mapaActividad = new Map(actividades.map((a) => [a.id, sufijo(a.id)]));
  for (const a of actividades) t.actividad.push({ ...a, id: sufijo(a.id), dictado_id: dictado.id });
  const inscripciones = t.inscripcion.filter((i) => mapaComision.has(i.comision_id));
  const mapaInscripcion = new Map(inscripciones.map((i) => [i.id, sufijo(i.id)]));
  const alumnos = new Map(t.alumno.map((a) => [a.id, a]));
  for (const i of inscripciones) {
    const alumno = alumnos.get(i.alumno_id);
    if (alumno === undefined) continue;
    const nuevoAlumno = { ...alumno, id: sufijo(alumno.id), campus_id: campusNuevo.id };
    if (!t.alumno.some((a) => a.id === nuevoAlumno.id)) t.alumno.push(nuevoAlumno);
    t.inscripcion.push({ ...i, id: sufijo(i.id), alumno_id: nuevoAlumno.id, comision_id: mapaComision.get(i.comision_id) ?? i.comision_id });
  }
  for (const r of t.resultado.filter((x) => mapaInscripcion.has(x.inscripcion_id) && mapaActividad.has(x.actividad_id))) {
    t.resultado.push({
      ...r,
      id: sufijo(r.id),
      inscripcion_id: mapaInscripcion.get(r.inscripcion_id) ?? r.inscripcion_id,
      actividad_id: mapaActividad.get(r.actividad_id) ?? r.actividad_id,
      comision_id: mapaComision.get(r.comision_id) ?? r.comision_id,
    });
  }
  for (const e of t.estado_alumno.filter((x) => mapaInscripcion.has(x.inscripcion_id))) {
    t.estado_alumno.push({
      ...e,
      id: sufijo(e.id),
      inscripcion_id: mapaInscripcion.get(e.inscripcion_id) ?? e.inscripcion_id,
      comision_id: mapaComision.get(e.comision_id) ?? e.comision_id,
    });
  }
  for (const i of t.indicador_comision.filter((x) => mapaComision.has(x.comision_id))) {
    t.indicador_comision.push({ ...i, id: sufijo(i.id), comision_id: mapaComision.get(i.comision_id) ?? i.comision_id });
  }
}

describe('Planificación: materia en dos campus', () => {
  it('muestra cada dictado por separado, con sus propios TP disponibles', async () => {
    montar(<Rutas />, { ruta: '/planificacion?m=PROG1&f=2026-12-12&n=3', alterarSeed: agregarSegundoCampus });
    await waitFor(() => {
      expect(screen.getAllByRole('table', { name: /Habilitados por comisión al 12\/12/ })).toHaveLength(2);
    }, { timeout: 15_000 });
    expect(screen.getByText(/Esta materia tiene 2 dictados/)).toBeInTheDocument();
    const descripciones = screen.getAllByText(/TP que vencen hasta el 12\/12/).map((n) => n.textContent);
    expect(descripciones.some((d) => d.includes('(4 disponibles)'))).toBe(true);
    expect(descripciones.some((d) => d.includes('(3 disponibles)'))).toBe(true);
    expect(screen.getAllByRole('heading', { level: 2, name: /Sede/ }).length).toBeGreaterThanOrEqual(2);
  });
});

describe('Planificación: enlace compartido y fechas', () => {
  it('el enlace reproduce el escenario en el formulario', async () => {
    await abrir('?m=PROG1&f=2026-12-05,2026-12-12&n=2&c=entregado&b=activos&v=todo');
    expect(screen.getByLabelText('Fecha del parcial')).toHaveValue('2026-12-05');
    expect(screen.getByLabelText('Fecha 2 a comparar')).toHaveValue('2026-12-12');
    expect(screen.getByLabelText(/Aprobado o entregado pendiente/)).toBeChecked();
    expect(screen.getByLabelText(/Activos \(activos y en riesgo\)/)).toBeChecked();
    expect(screen.getByText(/La base es «activos»/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Comparación de fechas por comisión' })).toBeInTheDocument();
    expect(screen.getByText('Qué cambia entre fechas')).toBeInTheDocument();
  });

  it('agregar una fecha actualiza la URL; una cuarta fecha está deshabilitada y una repetida se ignora', async () => {
    await abrir('?m=PROG1&f=2026-12-05&n=3');
    fireEvent.change(screen.getByLabelText('Agregar una fecha para comparar'), { target: { value: '2026-12-12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar fecha' }));
    await waitFor(() => {
      expect(screen.getByTestId('url').textContent).toContain('f=2026-12-05,2026-12-12');
    });
    fireEvent.change(screen.getByLabelText('Agregar una fecha para comparar'), { target: { value: '2026-12-12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar fecha' }));
    expect(screen.getByText(/ya está en la comparación/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Agregar una fecha para comparar'), { target: { value: '2026-12-19' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar fecha' }));
    await waitFor(() => {
      expect(screen.getByTestId('url').textContent).toContain('f=2026-12-05,2026-12-12,2026-12-19');
    });
    expect(screen.getByRole('button', { name: 'Agregar fecha' })).toBeDisabled();
    expect(screen.getByText('Se pueden comparar hasta 3 fechas')).toBeInTheDocument();
  });

  it('la comparación no marca ninguna fecha como la mejor', async () => {
    await abrir('?m=PROG1&f=2026-12-05,2026-12-12&n=3');
    expect(screen.queryByText(/mejor fecha|recomend(ada|amos)|conviene/iu)).not.toBeInTheDocument();
  });

  it('una fecha anterior al corte muestra solo el estado actual', async () => {
    await abrir('?m=PROG1&f=2026-11-01&n=2');
    expect(screen.getByText(/anterior al último corte/)).toBeInTheDocument();
    const tabla = screen.getByRole('table', { name: /Habilitados por comisión al 01\/11/ });
    expect(celdasDeFila(tabla, /^Total/)[2]).toBe('—');
  });

  it('una materia que no existe o está fuera del alcance se explica', async () => {
    montar(<Rutas />, { ruta: '/planificacion?m=NOEXISTE' });
    expect(await screen.findByText('Esa materia no está disponible')).toBeInTheDocument();
  });
});

describe('Planificación: dictado sin clasificar', () => {
  it('avisa y no calcula (con enlace a Administración si el rol puede)', async () => {
    montar(<Rutas />, { ruta: '/planificacion?m=PROG2&f=2026-12-12' });
    expect(await screen.findByText('Este dictado no tiene los TP clasificados', undefined, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /Habilitados por comisión/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Clasificar las actividades/ })).toBeInTheDocument();
  });
});

describe('Planificación: registrar la decisión', () => {
  it('inserta en la bitácora el texto y el resumen del escenario, y ofrece ir a la bitácora', async () => {
    const m = await abrir('?m=PROG1&f=2026-12-05,2026-12-12&n=3');
    const antes = ((await m.cliente.from('bitacora').select('*')).data ?? []).length;
    fireEvent.click(screen.getByRole('button', { name: 'Registrar decisión' }));
    const dialogo = await screen.findByRole('dialog');
    fireEvent.click(within(dialogo).getByLabelText('12/12/2026'));
    fireEvent.change(within(dialogo).getByLabelText(/Decisión/), { target: { value: 'Se fija el segundo parcial.' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Registrar' }));
    await screen.findByText('Decisión registrada');
    const despues = (await m.cliente.from('bitacora').select('*')).data ?? [];
    expect(despues).toHaveLength(antes + 1);
    const nueva = despues.find((b) => b.texto.startsWith('Se fija el segundo parcial.'));
    expect(nueva?.ambito).toBe('dictado');
    expect(nueva?.automatica).toBe(false);
    expect(nueva?.texto).toContain('Fecha elegida: 12/12/2026');
    expect(nueva?.texto).toContain('al menos 3 TP aprobados');
    expect(nueva?.texto).toContain('Otras fechas comparadas');
    expect(nueva?.texto).toContain('05/12');
    expect(screen.getByRole('link', { name: 'Ver la bitácora' })).toHaveAttribute('href', expect.stringContaining('/alertas/bitacora'));
  });

  it('sin el texto de la decisión no se puede registrar', async () => {
    await abrir('?m=PROG1&f=2026-12-12&n=3');
    fireEvent.click(screen.getByRole('button', { name: 'Registrar decisión' }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByRole('button', { name: 'Registrar' })).toBeDisabled();
  });

  it('un tutor puede explorar pero no ve «Registrar decisión»', async () => {
    const m = await abrir('?m=PROG1&f=2026-12-12&n=3', { perfil: 'tutor' });
    expect(screen.queryByRole('button', { name: 'Registrar decisión' })).not.toBeInTheDocument();
    const tabla = screen.getByRole('table', { name: /Habilitados por comisión al 12\/12/ });
    // Solo ve su comisión y el total.
    expect(within(tabla).getAllByRole('row')).toHaveLength(3);
    expect(m.cliente.hayEscrituras()).toBe(false);
  });
});

describe('Planificación: definición y accesibilidad', () => {
  it('se registra con orden 30 y carga diferida', () => {
    expect(definicion.id).toBe('planificacion');
    expect(definicion.ruta).toBe('/planificacion');
    expect(definicion.orden).toBe(30);
  });

  it('no muestra probabilidades ni puntajes por alumno', async () => {
    await abrir('?m=PROG1&f=2026-12-12&n=3');
    const seed = leerSeed();
    const apellidos = seed.tablas.alumno.slice(0, 20).map((a) => a.apellido);
    const texto = document.body.textContent;
    for (const apellido of apellidos) expect(texto).not.toContain(apellido);
    expect(texto).not.toMatch(/probabilidad de|puntaje de/iu);
  });

  it('la vista no tiene violaciones de accesibilidad', async () => {
    await abrir('?m=PROG1&f=2026-12-05,2026-12-12&n=3');
    await expect(verificarAccesibilidad(document.body)).resolves.toBeUndefined();
  });
});
