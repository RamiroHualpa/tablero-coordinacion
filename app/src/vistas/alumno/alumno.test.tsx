/**
 * Pruebas de la vista Alumno contra el cliente demo. Los valores esperados se derivan del seed.
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import type { SeedDemo } from '../../datos/cliente-demo';
import { verificarAccesibilidad } from '../../pruebas/axe';
import { crearCacheEnMemoria, crearDemo, crearEnvoltura, espiarCliente } from '../../pruebas/ayudas';
import Alumno from './Alumno';
import { idsHomonimos } from './datos/fichaAlumno';
import definicion from './index';

type Fila = Record<string, unknown>;
function requerido<T>(valor: T | null | undefined, que = 'el dato'): T {
  if (valor === null || valor === undefined) throw new Error(`El seed no trae ${que}`);
  return valor;
}

interface AlumnoSeed {
  id: string;
  apellido: string;
  nombres: string;
  moodle_user_id: number;
}

function Sonda() {
  const { pathname, search } = useLocation();
  return <output data-testid="url">{`${pathname}${search}`}</output>;
}

function montar(ruta = '/alumno', perfil = 'admin') {
  const { cliente, entorno, seed } = crearDemo(perfil);
  const espiado = espiarCliente(cliente);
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
        <Route path="/alumno/:alumnoId?" element={<Alumno />} />
      </Routes>
      <Sonda />
    </>,
    { wrapper: Envoltura },
  );
  return { ...resultado, seed, cliente: espiado };
}

// ---- derivaciones del seed ---------------------------------------------------------------------

function tablas(seed: SeedDemo): Record<string, Fila[]> {
  return seed.tablas as unknown as Record<string, Fila[]>;
}

function alumnosDe(seed: SeedDemo): AlumnoSeed[] {
  return tablas(seed).alumno as unknown as AlumnoSeed[];
}

/** Materia y comisión de cada inscripción de un alumno, como «PROG1 Comisión 1». */
function inscripcionesDeAlumno(seed: SeedDemo, alumnoId: string): { inscripcionId: string; comisionId: string; materia: string; comision: string }[] {
  const t = tablas(seed);
  return (t.inscripcion ?? [])
    .filter((i) => i.alumno_id === alumnoId)
    .map((i) => {
      const comision = t.comision?.find((c) => c.id === i.comision_id);
      const dictado = t.dictado?.find((d) => d.id === comision?.dictado_id);
      const materia = t.materia?.find((m) => m.id === dictado?.materia_id);
      return {
        inscripcionId: i.id as string,
        comisionId: i.comision_id as string,
        materia: materia?.codigo as string,
        comision: comision?.nombre as string,
      };
    })
    .sort((a, b) => `${a.materia}${a.comision}`.localeCompare(`${b.materia}${b.comision}`, 'es', { numeric: true }));
}

function enDosDictados(seed: SeedDemo): AlumnoSeed {
  const alumno = alumnosDe(seed).find((a) => new Set(inscripcionesDeAlumno(seed, a.id).map((i) => i.materia)).size === 2);
  if (alumno === undefined) throw new Error('El seed no trae un alumno inscripto en dos dictados');
  return alumno;
}

function buscar(texto: string) {
  fireEvent.change(screen.getByRole('textbox', { name: /Buscar alumno/ }), { target: { value: texto } });
}

function opcionDe(alumno: AlumnoSeed): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${alumno.apellido}, ${alumno.nombres}`) });
}

describe('vista Alumno: definición', () => {
  it('es una vista de lectura (orden 10-19) con id opcional en la ruta (entra al menú)', () => {
    expect(definicion.id).toBe('alumno');
    expect(definicion.ruta).toBe('/alumno/:alumnoId?');
    expect(definicion.orden).toBeGreaterThanOrEqual(10);
    expect(definicion.orden).toBeLessThanOrEqual(19);
  });
});

describe('vista Alumno: búsqueda', () => {
  it('con menos de 3 caracteres no consulta a la base', async () => {
    const { cliente } = montar();
    buscar('ab');
    expect(await screen.findByText(/Faltan caracteres/)).toBeInTheDocument();
    // Dar tiempo a cualquier consulta que se disparara por error.
    await new Promise((r) => setTimeout(r, 50));
    expect(cliente.contar('alumno')).toBe(0);
    expect(cliente.contar('inscripcion')).toBe(0);
  });

  it('desde 3 caracteres busca y lista los alumnos con su campus y comisiones', async () => {
    const demo = crearDemo();
    const alumno = enDosDictados(demo.seed);
    const { cliente } = montar();
    buscar(alumno.apellido);
    const boton = await waitFor(() => opcionDe(alumno));
    expect(cliente.contar('alumno')).toBeGreaterThan(0);
    const esperado = inscripcionesDeAlumno(demo.seed, alumno.id)
      .map((i) => `${i.materia} ${i.comision}`)
      .join(', ');
    expect(boton).toHaveTextContent(`Sede A · ${esperado}`);
    const apellidos = alumnosDe(demo.seed).filter((a) => a.apellido.toLowerCase().includes(alumno.apellido.toLowerCase()));
    expect(screen.getByRole('list', { name: 'Alumnos encontrados' }).querySelectorAll('li')).toHaveLength(apellidos.length);
  });

  it('un texto sin coincidencias muestra el estado vacío', async () => {
    montar();
    buscar('zzzzqq');
    expect(await screen.findByText('Sin resultados')).toBeInTheDocument();
  });

  it('los comodines % y _ se buscan como texto', async () => {
    montar();
    buscar('%%%');
    expect(await screen.findByText('Sin resultados')).toBeInTheDocument();
  });

  it('distingue homónimos por campus y comisión, sin email ni DNI', async () => {
    const demo = crearDemo();
    const alumnos = alumnosDe(demo.seed);
    const homonimos = [...idsHomonimos(alumnos)];
    expect(homonimos.length).toBeGreaterThanOrEqual(2);
    const primero = requerido(alumnos.find((a) => a.id === homonimos[0]));
    const gemelos = alumnos.filter((a) => a.apellido === primero.apellido && a.nombres === primero.nombres);
    expect(gemelos).toHaveLength(2);

    montar();
    buscar(primero.apellido);
    await waitFor(() => screen.getAllByRole('button', { name: new RegExp(`^${primero.apellido}, ${primero.nombres}`) }));
    const botones = screen.getAllByRole('button', { name: new RegExp(`^${primero.apellido}, ${primero.nombres}`) });
    expect(botones).toHaveLength(2);
    const textos = botones.map((b) => b.textContent);
    // Cada uno se distingue por campus y comisiones.
    for (const gemelo of gemelos) {
      const esperado = inscripcionesDeAlumno(demo.seed, gemelo.id)
        .map((i) => `${i.materia} ${i.comision}`)
        .join(', ');
      expect(textos.some((t) => t.includes(`Sede A · ${esperado}`))).toBe(true);
    }
    expect(screen.getAllByText('Hay otro alumno con el mismo nombre: se distinguen por campus y comisión.')).toHaveLength(2);
    expect(screen.getByRole('list', { name: 'Alumnos encontrados' }).textContent).not.toMatch(/@|DNI/);
  });

  it('el texto buscado no queda en la URL ni en localStorage', async () => {
    const demo = crearDemo();
    const alumno = enDosDictados(demo.seed);
    montar();
    buscar(alumno.apellido);
    await waitFor(() => opcionDe(alumno));
    expect(screen.getByTestId('url').textContent).toBe('/alumno');
    expect(JSON.stringify(Object.entries(window.localStorage))).not.toContain(alumno.apellido);
  });
});

describe('vista Alumno: ficha', () => {
  it('un alumno inscripto en dos dictados muestra una sección por dictado, con su estado leído', async () => {
    const demo = crearDemo();
    const alumno = enDosDictados(demo.seed);
    const inscripciones = inscripcionesDeAlumno(demo.seed, alumno.id);
    expect(new Set(inscripciones.map((i) => i.materia)).size).toBe(2);
    montar();
    buscar(alumno.apellido);
    fireEvent.click(await waitFor(() => opcionDe(alumno)));

    expect(await screen.findByRole('heading', { name: `${alumno.apellido}, ${alumno.nombres}` })).toBeInTheDocument();
    expect(screen.getByTestId('url').textContent).toBe(`/alumno/${alumno.id}`);
    expect(screen.getByText(`Sede A · ID de Moodle ${String(alumno.moodle_user_id)}`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver perfil en el campus' })).toHaveAttribute(
      'href',
      `https://campus-a.example.edu/user/profile.php?id=${String(alumno.moodle_user_id)}`,
    );

    const t = tablas(demo.seed);
    const nombreDeMateria = (codigo: string) => (t.materia ?? []).find((m) => m.codigo === codigo)?.nombre as string;
    for (const i of inscripciones) {
      const seccion = await screen.findByRole('region', { name: (nombre) => nombre.startsWith(`${nombreDeMateria(i.materia)} · ${i.comision} (`) });
      const ultimo = (t.estado_alumno ?? [])
        .filter((e) => e.inscripcion_id === i.inscripcionId)
        .sort((a, b) => String(b.fecha_corte).localeCompare(String(a.fecha_corte)))[0];
      const textoEstado = { activo: 'Activo', en_riesgo: 'En riesgo', inactivo: 'Inactivo', baja: 'Baja' }[String(ultimo?.clasificacion)] ?? 'Sin dato de acceso';
      await waitFor(() => {
        expect(within(seccion).getByText(textoEstado)).toBeInTheDocument();
      });
    }
    // Hay exactamente tantas secciones de dictado como inscripciones.
    const dictados = screen.getAllByRole('region').filter((r) => r.tagName === 'SECTION' && within(r).queryByText(/Último acceso a la materia/) !== null);
    expect(dictados).toHaveLength(inscripciones.length);
  });

  it('el dictado con reglas muestra las condiciones calculadas y el sin reglas lo avisa', async () => {
    const demo = crearDemo();
    const t = tablas(demo.seed);
    const alumno = requerido(alumnosDe(demo.seed).find((a) => {
      const materias = inscripcionesDeAlumno(demo.seed, a.id).map((i) => i.materia);
      return materias.includes('PROG1') && materias.includes('PROG2');
    }));
    const dictadoConReglas = (t.dictado ?? []).find((d) => Object.keys(d.reglas as object).length > 0);
    expect(dictadoConReglas).toBeDefined();
    const { condiciones } = dictadoConReglas?.reglas as { condiciones: { nombre: string }[] };

    montar();
    buscar(alumno.apellido);
    fireEvent.click(await waitFor(() => opcionDe(alumno)));
    const conReglas = await screen.findByRole('list', { name: 'Condiciones calculadas' });
    for (const c of condiciones) expect(conReglas).toHaveTextContent(c.nombre);
    expect(within(conReglas).getAllByText(/Cumple|No cumple/).length).toBe(condiciones.length);
    expect(await screen.findByText('Este dictado no tiene reglas válidas')).toBeInTheDocument();
  });

  it('una inscripción con clasificación nula y sin dato de acceso se muestra «Sin dato de acceso»', async () => {
    const demo = crearDemo();
    const t = tablas(demo.seed);
    const nulo = (t.estado_alumno ?? []).find((e) => e.clasificacion === null);
    const inscripcion = (t.inscripcion ?? []).find((i) => i.id === nulo?.inscripcion_id);
    const alumno = requerido(alumnosDe(demo.seed).find((a) => a.id === inscripcion?.alumno_id));
    expect(nulo?.acceso_materia).toBe('sin_dato');

    montar();
    buscar(alumno.apellido);
    fireEvent.click(await waitFor(() => opcionDe(alumno)));
    expect(await screen.findByText('Sin dato de acceso')).toBeInTheDocument();
  });

  it('un tutor ve solo los dictados dentro de su alcance y omite el resto en silencio', async () => {
    const demo = crearDemo('tutor');
    const t = tablas(demo.seed);
    const miComision = (t.alcance ?? []).find((a) => a.user_id === demo.cliente.perfilActual().userId)?.ref_id as string;
    const alumno = requerido(alumnosDe(demo.seed).find((a) => {
      const ins = inscripcionesDeAlumno(demo.seed, a.id);
      return ins.length > 1 && ins.some((i) => i.comisionId === miComision);
    }));
    expect(alumno).toBeDefined();
    const total = inscripcionesDeAlumno(demo.seed, alumno.id).length;
    expect(total).toBeGreaterThan(1);

    montar('/alumno', 'tutor');
    buscar(alumno.apellido);
    fireEvent.click(await waitFor(() => opcionDe(alumno)));
    await screen.findByRole('heading', { name: `${alumno.apellido}, ${alumno.nombres}` });
    await waitFor(() => {
      expect(screen.getAllByText(/Último acceso a la materia/)).toHaveLength(1);
    });
    expect(screen.queryByText(/fuera de tu alcance/)).not.toBeInTheDocument();
  });

  it('abrir una ficha por id sin haber buscado pide buscar al alumno', async () => {
    const demo = crearDemo();
    montar(`/alumno/${enDosDictados(demo.seed).id}`);
    expect(await screen.findByText('Buscá al alumno para abrir su ficha')).toBeInTheDocument();
  });

  it('no tiene violaciones de accesibilidad (WCAG 2 A y AA) en la búsqueda ni en la ficha', async () => {
    const demo = crearDemo();
    const alumno = enDosDictados(demo.seed);
    const { container } = montar();
    await verificarAccesibilidad(container);
    buscar(alumno.apellido);
    fireEvent.click(await waitFor(() => opcionDe(alumno)));
    await screen.findByRole('heading', { name: `${alumno.apellido}, ${alumno.nombres}` });
    await waitFor(() => {
      expect(screen.getAllByText(/Último acceso a la materia/)).toHaveLength(inscripcionesDeAlumno(demo.seed, alumno.id).length);
    });
    await verificarAccesibilidad(container);
  });

  it('ninguna tabla de la ficha tiene columnas de posición o puntaje', async () => {
    const demo = crearDemo();
    const alumno = enDosDictados(demo.seed);
    montar();
    buscar(alumno.apellido);
    fireEvent.click(await waitFor(() => opcionDe(alumno)));
    await waitFor(() => {
      expect(screen.getAllByRole('table').length).toBeGreaterThan(0);
    });
    for (const tabla of screen.getAllByRole('table')) {
      for (const encabezado of within(tabla).getAllByRole('columnheader')) {
        expect(encabezado.textContent).not.toMatch(/posici|ranking|puntaje|puesto|^#/i);
      }
    }
  });
});
