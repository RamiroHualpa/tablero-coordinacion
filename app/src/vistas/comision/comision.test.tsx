/**
 * Pruebas de la vista Comisión contra el cliente demo. Los valores esperados se derivan del seed
 * (`seed.json`) con cuentas independientes de la vista; no se copian a mano.
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import type { SeedDemo } from '../../datos/cliente-demo';
import { verificarAccesibilidad } from '../../pruebas/axe';
import { crearCacheEnMemoria, crearDemo, crearEnvoltura, espiarCliente } from '../../pruebas/ayudas';
import Comision from './Comision';
import definicion from './index';

function requerido<T>(valor: T | null | undefined, que = 'el dato'): T {
  if (valor === null || valor === undefined) throw new Error(`El seed no trae ${que}`);
  return valor;
}

type Tablas = SeedDemo['tablas'];
type Fila = Record<string, unknown>;

function Sonda() {
  const { pathname, search } = useLocation();
  return <output data-testid="url">{`${pathname}${search}`}</output>;
}

function montar(
  ruta: string,
  { perfil = 'admin', fallar }: { perfil?: string; fallar?: Parameters<typeof espiarCliente>[1] } = {},
) {
  const { cliente, entorno, seed } = crearDemo(perfil);
  const espiado = espiarCliente(cliente, fallar);
  const Envoltura = crearEnvoltura({
    cliente: espiado,
    entorno,
    usuarioId: cliente.perfilActual().userId,
    ruta,
    cache: crearCacheEnMemoria(),
  });
  const resultado = render(
    <>
      <Routes>
        <Route path="/comision/:comisionId?" element={<Comision />} />
        <Route path="/alumno/:alumnoId?" element={<p>Vista Alumno</p>} />
      </Routes>
      <Sonda />
    </>,
    { wrapper: Envoltura },
  );
  return { ...resultado, seed, cliente: espiado };
}

// ---- derivaciones del seed ---------------------------------------------------------------------

function comisionDe(seed: SeedDemo, codigoMateria: string, nombre: string) {
  const t = seed.tablas as unknown as Record<string, Fila[]>;
  const materia = t.materia?.find((m) => m.codigo === codigoMateria);
  const dictado = t.dictado?.find((d) => d.materia_id === materia?.id);
  const comision = t.comision?.find((c) => c.dictado_id === dictado?.id && c.nombre === nombre);
  if (materia === undefined || dictado === undefined || comision === undefined) throw new Error('El seed no trae la comisión pedida');
  return { materia, dictado, comision, id: comision.id as string };
}

function inscripcionesDe(seed: SeedDemo, comisionId: string) {
  const t = seed.tablas as unknown as Tablas & Record<string, Fila[]>;
  const alumnos = new Map((t.alumno as unknown as { id: string; apellido: string; nombres: string }[]).map((a) => [a.id, a]));
  const ultimos = new Map<string, Fila>();
  for (const e of t.estado_alumno as unknown as Fila[]) {
    const previo = ultimos.get(e.inscripcion_id as string);
    if (previo === undefined || (e.fecha_corte as string) > (previo.fecha_corte as string)) ultimos.set(e.inscripcion_id as string, e);
  }
  return (t.inscripcion as unknown as { id: string; alumno_id: string; comision_id: string }[])
    .filter((i) => i.comision_id === comisionId)
    .map((i) => ({ inscripcion: i, alumno: alumnos.get(i.alumno_id), estado: ultimos.get(i.id) }))
    .sort(
      (a, b) =>
        (a.alumno?.apellido ?? '').localeCompare(b.alumno?.apellido ?? '', 'es') ||
        (a.alumno?.nombres ?? '').localeCompare(b.alumno?.nombres ?? '', 'es'),
    );
}

function valorKpi(titulo: string): string {
  const grupo = screen.getByRole('group', { name: 'Resumen de la comisión' });
  const tarjeta = within(grupo).getByRole('region', { name: titulo });
  return tarjeta.textContent.replace(titulo, '').trim();
}

function filasDe(nombreTabla: string) {
  return within(screen.getByRole('table', { name: nombreTabla }))
    .getAllByRole('row')
    .slice(2);
}

const hayCeldas = (fila: HTMLElement) => within(fila).queryAllByRole('cell').length > 0;

describe('vista Comisión: definición', () => {
  it('es una vista de lectura (orden 10-19) con ruta de comisión opcional', () => {
    expect(definicion.id).toBe('comision');
    expect(definicion.ruta).toBe('/comision/:comisionId?');
    expect(definicion.orden).toBeGreaterThanOrEqual(10);
    expect(definicion.orden).toBeLessThanOrEqual(19);
  });
});

describe('vista Comisión: dictado con reglas (PROG1, comisión 1)', () => {
  it('muestra el padrón ordenado por apellido y el resumen por estado leído del último corte', async () => {
    const { seed } = montar(`/comision/${comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1').id}`);
    const { id } = comisionDe(seed, 'PROG1', 'Comisión 1');
    const esperado = inscripcionesDe(seed, id);
    expect(esperado.length).toBeGreaterThan(0);

    await screen.findByRole('table', { name: 'Padrón de la comisión' });
    expect(screen.getByRole('heading', { name: `Padrón (${String(esperado.length)})` })).toBeInTheDocument();
    expect(valorKpi('Inscriptos')).toBe(String(esperado.length));
    for (const [clasificacion, titulo] of [
      ['activo', 'Activo'],
      ['en_riesgo', 'En riesgo'],
      ['inactivo', 'Inactivo'],
      ['baja', 'Baja'],
    ] as const) {
      const cuantos = esperado.filter((e) => e.estado?.clasificacion === clasificacion).length;
      if (cuantos > 0) expect(valorKpi(titulo)).toBe(String(cuantos));
    }

    // Orden por apellido y nombres (las primeras filas; la tabla está virtualizada).
    const primeras = filasDe('Padrón de la comisión').filter(hayCeldas).slice(0, 6);
    const apellidos = primeras.map((f) => within(f).getAllByRole('cell')[0]?.textContent);
    expect(apellidos).toEqual(esperado.slice(0, 6).map((e) => e.alumno?.apellido));
    const nombres = primeras.map((f) => within(f).getAllByRole('cell')[1]?.textContent);
    expect(nombres).toEqual(esperado.slice(0, 6).map((e) => e.alumno?.nombres));
  });

  it('calcula las condiciones con el evaluador y cuenta cuántos las cumplen', async () => {
    const { seed } = montar(`/comision/${comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1').id}`);
    const { id, dictado } = comisionDe(seed, 'PROG1', 'Comisión 1');
    const t = seed.tablas as unknown as Record<string, Fila[]>;
    const reglas = dictado.reglas as { condiciones: { id: string; nombre: string }[] };
    expect(reglas.condiciones.map((c) => c.id)).toEqual(['habilitado_p2', 'promocion']);

    // Cuenta independiente de «habilitado_p2»: tp1, tp2 y tp3 aprobadas (nota >= aprobacion_min).
    const actividades = requerido(t.actividad).filter((a) => a.dictado_id === dictado.id);
    const porClave = (clave: string) => actividades.find((a) => a.clave === clave);
    const inscripciones = inscripcionesDe(seed, id);
    const resultados = requerido(t.resultado);
    const aprobada = (inscripcionId: string, clave: string): boolean => {
      const actividad = porClave(clave);
      const r = resultados.find((x) => x.inscripcion_id === inscripcionId && x.actividad_id === actividad?.id);
      return r?.nota !== null && r?.nota !== undefined && (r.nota as number) >= (actividad?.aprobacion_min as number);
    };
    const habilitados = inscripciones.filter((i) => ['tp1', 'tp2', 'tp3'].every((c) => aprobada(i.inscripcion.id, c))).length;

    await screen.findByRole('table', { name: 'Padrón de la comisión' });
    expect(screen.queryByText('Este dictado no tiene reglas válidas')).not.toBeInTheDocument();
    expect(valorKpi('Habilitado al 2.º parcial')).toContain(String(habilitados));
    expect(valorKpi('Habilitado al 2.º parcial')).toContain(`de ${String(inscripciones.length)} cumplen`);
    const encabezados = within(screen.getByRole('table', { name: 'Padrón de la comisión' }))
      .getAllByRole('columnheader')
      .map((c) => c.textContent);
    expect(encabezados.some((h) => h.startsWith('Habilitado al 2.º parcial'))).toBe(true);
    expect(encabezados.some((h) => h.startsWith('Promociona'))).toBe(true);
    expect(encabezados.some((h) => h.startsWith('Estado final'))).toBe(true);
  });

  it('la matriz sigue el orden de vencimiento y cada celda trae símbolo y texto', async () => {
    const { seed } = montar(`/comision/${comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1').id}`);
    const { id, dictado } = comisionDe(seed, 'PROG1', 'Comisión 1');
    const t = seed.tablas as unknown as Record<string, Fila[]>;
    const incluidas = requerido(t.actividad).filter((a) => a.dictado_id === dictado.id && a.incluida === true);
    const porVencimiento = [...incluidas].sort((a, b) => String(a.vence).localeCompare(String(b.vence)));

    const tabla = await screen.findByRole('table', { name: 'Matriz alumno por actividad' });
    const encabezados = within(tabla)
      .getAllByRole('columnheader')
      .map((c) => c.textContent.replace(/[▲▼]/g, '').replace(/, ordenar$/, '').trim());
    expect(encabezados).toEqual(['Alumno', ...porVencimiento.map((a) => a.titulo as string)]);

    // Primera fila: texto de cada celda según el resultado del seed.
    const primero = inscripcionesDe(seed, id)[0];
    const fila = filasDe('Matriz alumno por actividad').find(hayCeldas);
    expect(fila).toBeDefined();
    const celdas = within(requerido(fila)).getAllByRole('cell');
    expect(celdas[0]?.textContent).toBe(`${primero?.alumno?.apellido ?? ''}, ${primero?.alumno?.nombres ?? ''}`);
    porVencimiento.forEach((actividad, i) => {
      const r = requerido(t.resultado).find((x) => x.inscripcion_id === primero?.inscripcion.id && x.actividad_id === actividad.id);
      const texto = celdas[i + 1]?.textContent ?? '';
      if (r === undefined) expect(texto).toContain('Sin dato');
      else if (r.entrega === 'sin_entrega') expect(texto).toContain('Sin entrega');
      else if (r.entrega === 'no_aplica') expect(texto).toContain('No aplica');
      else if (r.entrega === 'borrador') expect(texto).toContain('Borrador');
      else if (r.correccion === 'corregida') expect(texto).toContain(`Corregida ${typeof r.nota_texto === 'string' ? r.nota_texto : ''}`.trim());
      else expect(texto).toMatch(/Entregada/);
    });
  });

  it('el contacto del docente sale del catálogo', async () => {
    const { seed } = montar(`/comision/${comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1').id}`);
    const { id } = comisionDe(seed, 'PROG1', 'Comisión 1');
    const docentes = (seed.tablas as unknown as Record<string, Fila[]>).docente_comision?.filter((d) => d.comision_id === id) ?? [];
    expect(docentes.length).toBeGreaterThan(0);
    const lista = await screen.findByRole('list', { name: 'Docentes de la comisión' });
    for (const d of docentes) expect(lista).toHaveTextContent(String(d.nombre));
    expect(within(lista).getAllByRole('link', { name: 'Perfil en el campus' })[0]).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/campus-a\.example\.edu\/user\/profile\.php\?id=\d+$/),
    );
  });

  it('un clic en una fila del padrón abre la vista Alumno con su id (sin el nombre en la URL)', async () => {
    montar(`/comision/${comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1').id}`);
    await screen.findByRole('table', { name: 'Padrón de la comisión' });
    const fila = filasDe('Padrón de la comisión').find(hayCeldas);
    fireEvent.click(requerido(fila));
    expect(await screen.findByText('Vista Alumno')).toBeInTheDocument();
    expect(screen.getByTestId('url').textContent).toMatch(/^\/alumno\/[0-9a-f-]{36}$/);
  });
});

describe('vista Comisión: dictado sin reglas (PROG2 y PROG3, reglas {})', () => {
  it.each(['PROG2', 'PROG3'])('%s: avisa que no hay reglas válidas, sin columnas de condiciones, y sigue mostrando el padrón', async (codigo) => {
    const demo = crearDemo();
    const { id, dictado } = comisionDe(demo.seed, codigo, 'Comisión 1');
    expect(dictado.reglas).toEqual({});
    montar(`/comision/${id}`);
    expect(await screen.findByText('Este dictado no tiene reglas válidas')).toBeInTheDocument();
    const tabla = await screen.findByRole('table', { name: 'Padrón de la comisión' });
    const encabezados = within(tabla).getAllByRole('columnheader').map((c) => c.textContent);
    expect(encabezados.some((h) => h.startsWith('Promociona') || h.startsWith('Estado final'))).toBe(false);
    expect(screen.getByRole('heading', { name: `Padrón (${String(inscripcionesDe(demo.seed, id).length)})` })).toBeInTheDocument();
  });

  it('el aviso no ofrece Administración a quien no puede escribir el catálogo', async () => {
    const { id } = comisionDe(crearDemo().seed, 'PROG2', 'Comisión 1');
    montar(`/comision/${id}`);
    await screen.findByText('Este dictado no tiene reglas válidas');
    expect(screen.queryByRole('link', { name: 'Ir a Administración' })).not.toBeInTheDocument();
  });
});

describe('vista Comisión: comisión sin datos (PROG3, comisión 4)', () => {
  it('muestra el estado vacío con causas y el contacto, sin romper', async () => {
    const demo = crearDemo();
    const { id } = comisionDe(demo.seed, 'PROG3', 'Comisión 4');
    expect(inscripcionesDe(demo.seed, id)).toHaveLength(0);
    montar(`/comision/${id}`);
    expect(await screen.findByText('Esta comisión todavía no tiene datos')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Docentes de la comisión' })).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Padrón de la comisión' })).not.toBeInTheDocument();
  });
});

describe('vista Comisión: estados sin clasificar o sin dato de acceso', () => {
  it('lee la clasificación guardada: nula con acceso_materia = sin_dato sale «Sin dato de acceso» y no cuenta como inactivo', async () => {
    const demo = crearDemo();
    const t = demo.seed.tablas as unknown as Record<string, Fila[]>;
    const nulos = (t.estado_alumno ?? []).filter((e) => e.clasificacion === null);
    expect(nulos.length).toBeGreaterThan(0);
    expect(nulos.every((e) => e.acceso_materia === 'sin_dato')).toBe(true);
    const comisionId = nulos[0]?.comision_id as string;
    const inscripciones = inscripcionesDe(demo.seed, comisionId);
    const sinDato = inscripciones.filter((i) => i.estado?.clasificacion === null && i.estado.acceso_materia === 'sin_dato').length;
    const inactivos = inscripciones.filter((i) => i.estado?.clasificacion === 'inactivo').length;

    montar(`/comision/${comisionId}`);
    await screen.findByRole('table', { name: 'Padrón de la comisión' });
    expect(valorKpi('Sin dato de acceso')).toBe(String(sinDato));
    if (inactivos > 0) expect(valorKpi('Inactivo')).toBe(String(inactivos));
    else expect(within(screen.getByRole('group', { name: 'Resumen de la comisión' })).queryByRole('region', { name: 'Inactivo' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Sin clasificar' })).not.toBeInTheDocument();
  });
});

describe('vista Comisión: filtros y alcance', () => {
  it('sin comisión elegida pide elegir una y no carga el detalle', async () => {
    const { cliente } = montar('/comision');
    expect(await screen.findByText('Elegí una comisión', { selector: 'h3' })).toBeInTheDocument();
    expect(cliente.contar('resultado')).toBe(0);
  });

  it('carga solo la comisión pedida (no todo el dictado)', async () => {
    const { id } = comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1');
    const { cliente } = montar(`/comision/${id}`);
    await screen.findByRole('table', { name: 'Padrón de la comisión' });
    expect(cliente.contar('resultado')).toBeGreaterThan(0);
    expect(cliente.consultas.filter((c) => c.tabla === 'resultado' && !c.head)).toHaveLength(1);
  });

  it('un tutor no ve comisiones ajenas: la ruta directa dice que está fuera de su alcance', async () => {
    const ajena = comisionDe(crearDemo().seed, 'PROG2', 'Comisión 2').id;
    montar(`/comision/${ajena}`, { perfil: 'tutor' });
    expect(await screen.findByText('La comisión pedida no existe o está fuera de tu alcance.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Padrón de la comisión' })).not.toBeInTheDocument();
  });

  it('el filtro de comisión de los filtros globales elige la comisión sin parámetro de ruta', async () => {
    const { id } = comisionDe(crearDemo().seed, 'PROG1', 'Comisión 2');
    const demo = crearDemo();
    const esperado = inscripcionesDe(demo.seed, id).length;
    montar(`/comision?comision=${id}`);
    expect(await screen.findByRole('heading', { name: `Padrón (${String(esperado)})` })).toBeInTheDocument();
  });
});

describe('vista Comisión: errores', () => {
  it('si fallan los resultados avisa con «Reintentar» y el resto de la vista sigue', async () => {
    const { id } = comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1');
    montar(`/comision/${id}`, {
      fallar: (info) => (info.tabla === 'resultado' && !info.head ? { message: 'Caída simulada', code: 'XX', esRed: true } : null),
    });
    // Sin timeout propio: vale el de `pruebas/preparar.ts` (10 s), pensado para la suite en paralelo.
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Reintentar' }).length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('heading', { name: 'Comisión', level: 2 })).toBeInTheDocument();
    expect(screen.getAllByLabelText('Comisión').length).toBeGreaterThan(0);
  });
});

describe('vista Comisión: reglas de presentación', () => {
  it('ninguna tabla tiene columnas de posición o puntaje', async () => {
    const { id } = comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1');
    montar(`/comision/${id}`);
    await screen.findByRole('table', { name: 'Matriz alumno por actividad' });
    for (const tabla of screen.getAllByRole('table')) {
      for (const encabezado of within(tabla).getAllByRole('columnheader')) {
        const texto = encabezado.textContent;
        expect(texto).not.toMatch(/posici|ranking|puntaje|puesto|^#/i);
      }
    }
  });

  it('no guarda datos de alumnos en localStorage ni en la URL', async () => {
    const demo = crearDemo();
    const { id } = comisionDe(demo.seed, 'PROG1', 'Comisión 1');
    montar(`/comision/${id}`);
    await screen.findByRole('table', { name: 'Padrón de la comisión' });
    const apellidos = inscripcionesDe(demo.seed, id).map((e) => e.alumno?.apellido ?? '');
    const guardado = JSON.stringify(Object.entries(window.localStorage));
    for (const apellido of apellidos) expect(guardado).not.toContain(apellido);
    expect(screen.getByTestId('url').textContent).toBe(`/comision/${id}`);
  });

  it('no tiene violaciones de accesibilidad (WCAG 2 A y AA)', async () => {
    const { id } = comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1');
    const { container } = montar(`/comision/${id}`);
    await screen.findByRole('table', { name: 'Matriz alumno por actividad' });
    await verificarAccesibilidad(container);
  });
});

describe('vista Comisión: enlaces con selección (desde una alerta)', () => {
  it('x.estado=inactivo,en_riesgo deja en el padrón solo esos estados y se puede quitar', async () => {
    const { seed } = montar(`/comision/${comisionDe(crearDemo().seed, 'PROG1', 'Comisión 1').id}?x.estado=inactivo,en_riesgo`);
    const { id } = comisionDe(seed, 'PROG1', 'Comisión 1');
    const todos = inscripcionesDe(seed, id);
    const enDesercion = todos.filter((e) => e.estado?.clasificacion === 'inactivo' || e.estado?.clasificacion === 'en_riesgo');
    expect(enDesercion.length).toBeGreaterThan(0);

    expect(await screen.findByRole('heading', { name: `Padrón (${String(enDesercion.length)})` })).toBeInTheDocument();
    const estados = filasDe('Padrón de la comisión')
      .filter(hayCeldas)
      .map((f) => within(f).getAllByRole('cell')[2]?.textContent ?? '');
    expect(estados.every((t) => t.includes('Inactivo') || t.includes('En riesgo'))).toBe(true);

    const campo = screen.getAllByLabelText('Filtrar por estado').find((e) => e.tagName === 'INPUT');
    if (campo === undefined) throw new Error('Falta el campo de estado');
    fireEvent.keyDown(campo, { key: 'Backspace' });
    fireEvent.keyDown(campo, { key: 'Backspace' });
    expect(await screen.findByRole('heading', { name: `Padrón (${String(todos.length)})` })).toBeInTheDocument();
    expect(screen.getByTestId('url').textContent).not.toContain('x.estado');
  });

  it('x.actividad deja en la matriz solo esa actividad, con «Ver todas las actividades»', async () => {
    const semilla = crearDemo().seed;
    const { dictado, id } = comisionDe(semilla, 'PROG1', 'Comisión 1');
    const actividades = (semilla.tablas.actividad as unknown as { id: string; dictado_id: string; titulo: string; incluida: boolean }[])
      .filter((a) => a.dictado_id === dictado.id && a.incluida);
    const elegida = requerido(actividades[0], 'una actividad incluida');
    montar(`/comision/${id}?x.actividad=${elegida.id}`);

    const tabla = await screen.findByRole('table', { name: 'Matriz alumno por actividad' });
    const encabezados = within(tabla).getAllByRole('columnheader').map((c) => c.textContent);
    expect(encabezados.some((t) => t.includes(elegida.titulo))).toBe(true);
    expect(encabezados.length).toBe(2);

    fireEvent.click(screen.getByRole('button', { name: 'Ver todas las actividades' }));
    await waitFor(() => {
      expect(within(screen.getByRole('table', { name: 'Matriz alumno por actividad' })).getAllByRole('columnheader').length).toBe(actividades.length + 1);
    });
  });
});
