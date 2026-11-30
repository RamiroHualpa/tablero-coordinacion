import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { Link, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { crearDemo, crearEnvoltura, espiarCliente, crearCacheEnMemoria, vistaDePrueba } from '../pruebas/ayudas';
import { Aplicacion } from '../nucleo/Aplicacion';
import { descubrirVistas } from '../nucleo/registro';
import { derivarIndicadores } from '../datos/consultas/indicadores';
import { useFiltros } from './useFiltros';
import { useEnlaceConFiltros } from './useEnlace';
import { useSeleccionCruzada } from './useSeleccionCruzada';
import { resolverFiltros } from './resolver';
import { FILTROS_VACIOS } from './tipos';
import { construirCatalogo } from '../datos/consultas/catalogo';
import type { Catalogo } from '../datos/consultas/catalogo';

function catalogoDelSeed(): { catalogo: Catalogo; seed: ReturnType<typeof crearDemo>['seed'] } {
  const { seed } = crearDemo('admin');
  const t = seed.tablas;
  return {
    seed,
    catalogo: construirCatalogo({
      carreras: t.carrera,
      campus: t.campus,
      periodos: t.periodo,
      materias: t.materia,
      dictados: t.dictado,
      comisiones: t.comision,
      docentes: t.docente_comision,
    }),
  };
}

function Sonda() {
  const { pathname, search } = useLocation();
  return <output data-testid="url">{`${pathname}${search}`}</output>;
}

function preparar(ruta: string, perfil = 'admin') {
  const { cliente, entorno, seed } = crearDemo(perfil);
  const espiado = espiarCliente(cliente);
  const envoltura = crearEnvoltura({ cliente: espiado, entorno, usuarioId: cliente.perfilActual().userId, ruta });
  return { cliente: espiado, seed, envoltura };
}

describe('filtros globales (resolución contra el catálogo)', () => {
  it('sin filtros cumplen todas las comisiones del alcance', () => {
    const { catalogo } = catalogoDelSeed();
    const r = resolverFiltros(catalogo, FILTROS_VACIOS);
    expect(r.comisionIds.size).toBe(12);
    expect(r.hayFiltros).toBe(false);
    expect(r.listo).toBe(true);
  });

  it('opciones en cascada: elegir una materia limita las comisiones y los docentes', () => {
    const { catalogo } = catalogoDelSeed();
    const r = resolverFiltros(catalogo, { ...FILTROS_VACIOS, materia: ['PROG1'] });
    expect(r.comisionIds.size).toBe(4);
    expect(r.opciones.comision).toHaveLength(4);
    expect(r.opciones.comision.every((o) => o.etiqueta.startsWith('PROG1'))).toBe(true);
    // Las opciones de la propia materia no se recortan por ella misma: se ven las 3 para poder cambiar.
    expect(r.opciones.materia.map((o) => o.valor)).toEqual(['PROG1', 'PROG2', 'PROG3']);
    const docentes = new Set(catalogo.comisionesCompletas.filter((c) => c.materia.codigo === 'PROG1').flatMap((c) => c.docentes.map((d) => String(d.moodle_user_id))));
    expect(new Set(r.opciones.docente.map((o) => o.valor))).toEqual(docentes);
  });

  it('un valor fuera del catálogo se ignora, se informa y los demás filtros siguen aplicados', () => {
    const { catalogo } = catalogoDelSeed();
    const r = resolverFiltros(catalogo, { ...FILTROS_VACIOS, carrera: ['TUP', 'INEXISTENTE'], materia: ['PROG2'], desde: 'ayer' });
    expect(r.valores.carrera).toEqual(['TUP']);
    expect(r.descartados).toEqual([
      { clave: 'carrera', valor: 'INEXISTENTE' },
      { clave: 'desde', valor: 'ayer' },
    ]);
    expect(r.comisionIds.size).toBe(4);
  });

  it('multi-selección: dos comisiones dan la unión y combinaciones imposibles dejan cero', () => {
    const { catalogo } = catalogoDelSeed();
    const [a, b] = catalogo.comisiones;
    const dos = resolverFiltros(catalogo, { ...FILTROS_VACIOS, comision: [a?.id ?? '', b?.id ?? ''] });
    expect(dos.comisionIds.size).toBe(2);
    const prog1 = catalogo.comisionesCompletas.find((c) => c.materia.codigo === 'PROG1');
    const ninguna = resolverFiltros(catalogo, { ...FILTROS_VACIOS, comision: [prog1?.comision.id ?? ''], materia: ['PROG2'] });
    expect(ninguna.comisionIds.size).toBe(0);
  });

  it('mientras el catálogo no está cargado no descarta nada', () => {
    const r = resolverFiltros(undefined, { ...FILTROS_VACIOS, carrera: ['X'] });
    expect(r.listo).toBe(false);
    expect(r.descartados).toEqual([]);
  });

  it('filtrar y agrupar sobre el seed tarda menos de 200 ms', () => {
    const { catalogo, seed } = catalogoDelSeed();
    const inicio = performance.now();
    for (let i = 0; i < 20; i += 1) {
      const r = resolverFiltros(catalogo, { ...FILTROS_VACIOS, materia: ['PROG1'], campus: ['sede-a'] });
      derivarIndicadores(seed.tablas.indicador_comision, { comisionIds: r.comisionIds, desde: null, hasta: null });
    }
    expect((performance.now() - inicio) / 20).toBeLessThan(200);
  });
});

describe('useFiltros: sincronizado con la URL', () => {
  it('lee los valores de la URL, los valida y expone las comisiones que cumplen', async () => {
    const { envoltura } = preparar('/materia?materia=PROG1&campus=sede-a&periodo=NO');
    const { result } = renderHook(() => useFiltros(), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.listo).toBe(true);
    });
    expect(result.current.valores.materia).toEqual(['PROG1']);
    expect(result.current.comisionIds.size).toBe(4);
    expect(result.current.descartados).toEqual([{ clave: 'periodo', valor: 'NO' }]);
    expect(result.current.hayFiltros).toBe(true);
  });

  it('set y limpiar actualizan la URL conservando las selecciones y descartando lo inválido', async () => {
    const { envoltura } = preparar('/materia?periodo=NO&x.estado=en_riesgo');
    const { result } = renderHook(
      () => ({ filtros: useFiltros(), ubicacion: useLocation() }),
      { wrapper: envoltura },
    );
    await waitFor(() => {
      expect(result.current.filtros.listo).toBe(true);
    });
    act(() => {
      result.current.filtros.set({ materia: ['PROG2', 'PROG3'], campus: ['sede-a'] });
    });
    await waitFor(() => {
      expect(result.current.ubicacion.search).toBe('?x.estado=en_riesgo&campus=sede-a&materia=PROG2,PROG3');
    });
    expect(result.current.filtros.comisionIds.size).toBe(8);
    act(() => {
      result.current.filtros.limpiar();
    });
    await waitFor(() => {
      expect(result.current.ubicacion.search).toBe('?x.estado=en_riesgo');
    });
    expect(result.current.filtros.comisionIds.size).toBe(12);
  });

  it('aplicarAFilas filtra por comisión o por dictado', async () => {
    const { envoltura, seed } = preparar('/?materia=PROG1');
    const { result } = renderHook(() => useFiltros(), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.listo).toBe(true);
    });
    const porComision = result.current.aplicarAFilas(seed.tablas.inscripcion);
    expect(porComision.length).toBeGreaterThan(0);
    expect(porComision.length).toBeLessThan(seed.tablas.inscripcion.length);
    const porDictado = result.current.aplicarAFilas(seed.tablas.actividad);
    expect(new Set(porDictado.map((a) => a.dictado_id)).size).toBe(1);
  });

  it('las opciones se limitan al alcance del usuario (tutor: una sola comisión)', async () => {
    const { envoltura } = preparar('/', 'tutor');
    const { result } = renderHook(() => useFiltros(), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.listo).toBe(true);
    });
    expect(result.current.opciones.comision).toHaveLength(1);
    expect(result.current.opciones.materia).toHaveLength(1);
    expect(result.current.comisionIds.size).toBe(1);
  });
});

describe('useSeleccionCruzada', () => {
  function Selector() {
    const { seleccion, alternar, limpiar, quitar } = useSeleccionCruzada('prueba');
    return (
      <div>
        <button onClick={() => { alternar('comision', 'C3'); }}>c3</button>
        <button onClick={() => { alternar('comision', 'C4', { sumar: true }); }}>c4+</button>
        <button onClick={() => { alternar('estado', 'en_riesgo', { sumar: true }); }}>riesgo</button>
        <button onClick={() => { quitar('comision', 'C3'); }}>quitar c3</button>
        <button onClick={limpiar}>limpiar</button>
        <output data-testid="seleccion">{JSON.stringify(seleccion)}</output>
        <Sonda />
      </div>
    );
  }

  it('clic, suma, segundo clic, cruce de dimensiones y limpiar, todo en la URL', () => {
    const { envoltura } = preparar('/comision?periodo=2026-2C');
    const Envoltura = envoltura;
    render(<Envoltura><Selector /></Envoltura>);
    const seleccion = () => JSON.parse(screen.getByTestId('seleccion').textContent) as Record<string, string[]>;
    fireEvent.click(screen.getByText('c3'));
    expect(seleccion()).toEqual({ comision: ['C3'] });
    expect(screen.getByTestId('url').textContent).toBe('/comision?periodo=2026-2C&x.comision=C3');
    fireEvent.click(screen.getByText('c4+'));
    expect(seleccion()).toEqual({ comision: ['C3', 'C4'] });
    fireEvent.click(screen.getByText('riesgo'));
    expect(seleccion()).toEqual({ comision: ['C3', 'C4'], estado: ['en_riesgo'] });
    fireEvent.click(screen.getByText('quitar c3'));
    expect(seleccion()).toEqual({ comision: ['C4'], estado: ['en_riesgo'] });
    fireEvent.click(screen.getByText('limpiar'));
    expect(seleccion()).toEqual({});
    expect(screen.getByTestId('url').textContent).toBe('/comision?periodo=2026-2C');
  });

  it('dos alternar seguidos en el mismo ciclo se acumulan (mapa de calor: fila y columna)', () => {
    const { envoltura } = preparar('/');
    const { result } = renderHook(() => useSeleccionCruzada('prueba'), { wrapper: envoltura });
    act(() => {
      result.current.alternar('materia', 'PROG1');
      result.current.alternar('comision', 'C1', { sumar: true });
    });
    expect(result.current.seleccion).toEqual({ materia: ['PROG1'], comision: ['C1'] });
  });

  it('un filtro global y una selección cambiados en el mismo clic se acumulan (hooks distintos)', async () => {
    const { envoltura } = preparar('/');
    const { result } = renderHook(
      () => ({ filtros: useFiltros(), cruzada: useSeleccionCruzada('prueba'), ubicacion: useLocation() }),
      { wrapper: envoltura },
    );
    await waitFor(() => {
      expect(result.current.filtros.listo).toBe(true);
    });
    act(() => {
      result.current.filtros.set({ materia: ['PROG1'] });
      result.current.cruzada.alternar('comision', 'C1');
    });
    await waitFor(() => {
      expect(result.current.ubicacion.search).toBe('?materia=PROG1&x.comision=C1');
    });
  });

  it('una URL con x.* ya aplica la selección al cargar (enlace desde una alerta)', () => {
    const { envoltura } = preparar('/materia?x.comision=abc,def&x.estado=en_riesgo');
    const { result } = renderHook(() => useSeleccionCruzada('materia'), { wrapper: envoltura });
    expect(result.current.seleccion).toEqual({ comision: ['abc', 'def'], estado: ['en_riesgo'] });
    expect(result.current.predicado('estado')({ comision: 'abc', estado: 'activo' })).toBe(true);
    expect(result.current.predicado()({ comision: 'abc', estado: 'activo' })).toBe(false);
  });

  it('los enlaces internos conservan los filtros globales y descartan las selecciones', () => {
    const { envoltura } = preparar('/materia?carrera=TUP&x.comision=C3&periodo=2026-2C');
    const { result } = renderHook(() => useEnlaceConFiltros(), { wrapper: envoltura });
    expect(result.current('/comision/abc')).toBe('/comision/abc?carrera=TUP&periodo=2026-2C');
    expect(result.current('/materia', { 'x.estado': ['en_riesgo'] })).toBe('/materia?carrera=TUP&periodo=2026-2C&x.estado=en_riesgo');
  });

  it('al cambiar de vista por un enlace sin x.* la selección se descarta y los filtros siguen', () => {
    function Enlaces() {
      const enlace = useEnlaceConFiltros();
      const { seleccion } = useSeleccionCruzada('a');
      return (
        <div>
          <Link to={enlace('/otra')}>ir a otra</Link>
          <output data-testid="seleccion">{JSON.stringify(seleccion)}</output>
          <Sonda />
        </div>
      );
    }
    const { envoltura } = preparar('/materia?periodo=2026-2C&x.comision=C3');
    const Envoltura = envoltura;
    render(<Envoltura><Enlaces /></Envoltura>);
    expect(screen.getByTestId('seleccion').textContent).toBe('{"comision":["C3"]}');
    fireEvent.click(screen.getByText('ir a otra'));
    expect(screen.getByTestId('url').textContent).toBe('/otra?periodo=2026-2C');
    expect(screen.getByTestId('seleccion').textContent).toBe('{}');
  });
});

describe('filtros en el layout', () => {
  const vistas = () =>
    descubrirVistas({ '/src/vistas/p/index.ts': { default: vistaDePrueba({ id: 'panorama', ruta: '/', titulo: 'Panorama' }) } });

  it('una combinación sin resultados nombra los filtros responsables y ofrece «Limpiar filtros»', async () => {
    const { cliente, entorno, seed } = crearDemo('admin');
    const prog1 = seed.tablas.materia.find((m) => m.codigo === 'PROG1');
    const dictado = seed.tablas.dictado.find((d) => d.materia_id === prog1?.id);
    const comision = seed.tablas.comision.find((c) => c.dictado_id === dictado?.id);
    window.location.hash = `#/?materia=PROG2&comision=${comision?.id ?? ''}`;
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas()} />);
    expect(await screen.findByText('Ningún resultado con estos filtros')).toBeInTheDocument();
    const [limpiar] = screen.getAllByRole('button', { name: 'Limpiar filtros' });
    if (limpiar === undefined) throw new Error('Falta el botón «Limpiar filtros»');
    fireEvent.click(limpiar);
    await waitFor(() => {
      expect(window.location.hash).toBe('#/');
    });
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
  });

  it('los chips de filtros y selecciones se pueden quitar y el conteo se anuncia', async () => {
    const { cliente, entorno } = crearDemo('admin');
    window.location.hash = '#/?materia=PROG1&x.estado=en_riesgo';
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas()} />);
    expect(await screen.findByText('4 comisiones')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Quitar .*en riesgo/i }));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/?materia=PROG1');
    });
    fireEvent.click(screen.getByRole('button', { name: /Quitar .*PROG1/i }));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/');
    });
    await waitFor(() => {
      expect(screen.getByTestId('region-anuncios').textContent).toBe('Mostrando 12 comisiones');
    });
  });

  it('el chip de una selección de semana muestra la fecha legible', async () => {
    const { cliente, entorno } = crearDemo('admin');
    window.location.hash = '#/?x.semana=2026-11-09';
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas()} />);
    expect(await screen.findByRole('button', { name: /Quitar .*Semana del 09\/11/i })).toBeInTheDocument();
  });

  it('en pantallas angostas los filtros se abren en un panel desplegable', async () => {
    const { cliente, entorno } = crearDemo('admin');
    window.location.hash = '#/?materia=PROG1';
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas()} />);
    const boton = await screen.findByRole('button', { name: 'Filtros (1)' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(boton);
    expect(screen.getByRole('button', { name: 'Ocultar filtros' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByLabelText(/^Materia/).length).toBeGreaterThan(0);
  });

  it('un valor del enlace fuera del catálogo avisa con un mensaje breve y el resto sigue aplicado', async () => {
    const { cliente, entorno } = crearDemo('admin');
    window.location.hash = '#/?materia=PROG1&periodo=NADA';
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas()} />);
    expect(await screen.findByText('Se ignoraron algunos filtros')).toBeInTheDocument();
    expect(await screen.findByText('4 comisiones')).toBeInTheDocument();
  });
});
