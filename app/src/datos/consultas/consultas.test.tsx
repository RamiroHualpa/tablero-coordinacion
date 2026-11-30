import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { FiltrosDeDatos } from '../../filtros/tipos';
import { crearDemo, crearEnvoltura, espiarCliente } from '../../pruebas/ayudas';
import { useAlertasAbiertas } from './alertas';
import { MINIMO_BUSQUEDA, textoDeBusqueda, useBuscarAlumnos } from './alumnos';
import { useCatalogo } from './catalogo';
import { useFrescura } from './frescura';
import { useIndicadores } from './indicadores';
import { NOMBRE_DESCONOCIDO, usePerfilesDelAlcance } from './perfiles';
import { useSnapshots } from './snapshots';

function filtrosDe(comisionIds: Iterable<string>, resto: Partial<FiltrosDeDatos> = {}): FiltrosDeDatos {
  const ids = new Set(comisionIds);
  return {
    comisionIds: ids,
    dictadoIds: new Set(),
    carreraIds: new Set(),
    hayFiltros: false,
    desde: null,
    hasta: null,
    tipos: [],
    ...resto,
  };
}

function preparar(perfil = 'admin') {
  const { cliente, entorno, seed } = crearDemo(perfil);
  const espiado = espiarCliente(cliente);
  const envoltura = crearEnvoltura({ cliente: espiado, entorno, usuarioId: cliente.perfilActual().userId });
  return { cliente: espiado, base: cliente, seed, envoltura };
}

describe('consultas del tablero', () => {
  it('useCatalogo arma los índices y las comisiones con su contexto', async () => {
    const { envoltura } = preparar();
    const { result } = renderHook(() => useCatalogo(), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    const catalogo = result.current.data;
    expect(catalogo?.carreras).toHaveLength(1);
    expect(catalogo?.materias).toHaveLength(3);
    expect(catalogo?.comisiones).toHaveLength(12);
    expect(catalogo?.comisionesCompletas).toHaveLength(12);
    const primera = catalogo?.comisionesCompletas[0];
    expect(catalogo?.completaPorComisionId.get(primera?.comision.id ?? '')).toBe(primera);
    expect(primera?.docentes.length).toBeGreaterThan(0);
  });

  it('useCatalogo del tutor solo trae su comisión (el alcance lo aplica la base)', async () => {
    const { envoltura } = preparar('tutor');
    const { result } = renderHook(() => useCatalogo(), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    expect(result.current.data?.comisiones).toHaveLength(1);
    expect(result.current.data?.docentes.length).toBeGreaterThan(0);
  });

  it('useIndicadores entrega el último por comisión y la serie por fecha, y filtrar no hace pedidos', async () => {
    const { envoltura, cliente, seed } = preparar();
    const todas = seed.tablas.comision.map((c) => c.id);
    const una = todas.slice(0, 1);
    const { result, rerender } = renderHook(({ ids }: { ids: string[] }) => useIndicadores(filtrosDe(ids)), {
      wrapper: envoltura,
      initialProps: { ids: todas },
    });
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    expect(result.current.data?.ultimos.length).toBeLessThanOrEqual(12);
    const fechas = result.current.data?.serie.map((i) => i.fecha) ?? [];
    expect([...fechas].sort()).toEqual(fechas);
    const pedidos = cliente.contar('indicador_comision');
    rerender({ ids: una });
    await waitFor(() => {
      expect(new Set(result.current.data?.serie.map((i) => i.comision_id))).toEqual(new Set(una));
    });
    expect(cliente.contar('indicador_comision')).toBe(pedidos);
    expect(result.current.data?.ultimos).toHaveLength(1);
  });

  it('useIndicadores respeta el rango de fechas', async () => {
    const { envoltura, seed } = preparar();
    const todas = seed.tablas.comision.map((c) => c.id);
    const { result } = renderHook(() => useIndicadores(filtrosDe(todas, { desde: '2026-11-01', hasta: '2026-11-13' })), {
      wrapper: envoltura,
    });
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    const serie = result.current.data?.serie ?? [];
    expect(serie.length).toBeGreaterThan(0);
    expect(serie.every((i) => i.fecha >= '2026-11-01' && i.fecha <= '2026-11-13')).toBe(true);
  });

  it('useAlertasAbiertas trae solo abiertas y en revisión, con las críticas primero', async () => {
    const { envoltura, seed } = preparar();
    const filtros = filtrosDe(seed.tablas.comision.map((c) => c.id), {
      dictadoIds: new Set(seed.tablas.dictado.map((d) => d.id)),
      carreraIds: new Set(seed.tablas.carrera.map((c) => c.id)),
    });
    const { result } = renderHook(() => useAlertasAbiertas(filtros), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    const alertas = result.current.data ?? [];
    expect(alertas.length).toBeGreaterThan(0);
    expect(alertas.every((a) => a.estado === 'abierta' || a.estado === 'en_revision')).toBe(true);
    const niveles = alertas.map((a) => a.nivel);
    expect(niveles.indexOf('aviso')).toBeGreaterThanOrEqual(niveles.lastIndexOf('critica'));
  });

  it('useSnapshots pagina de a 50 con conteo exacto y orden por fecha de carga descendente', async () => {
    const { envoltura, seed } = preparar();
    const total = seed.tablas.snapshot.length;
    const { result, rerender } = renderHook(({ pagina }: { pagina: number }) => useSnapshots(filtrosDe([]), { pagina }), {
      wrapper: envoltura,
      initialProps: { pagina: 0 },
    });
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    expect(result.current.data?.total).toBe(total);
    expect(result.current.data?.filas).toHaveLength(50);
    const subidas = result.current.data?.filas.map((s) => s.subido_en) ?? [];
    expect([...subidas].sort().reverse()).toEqual(subidas);
    rerender({ pagina: 2 });
    await waitFor(() => {
      expect(result.current.data?.filas).toHaveLength(total - 100);
    });
  });

  it('useSnapshots filtra por estado y por comisión', async () => {
    const { envoltura, seed } = preparar();
    const rechazados = seed.tablas.snapshot.filter((s) => s.estado === 'rechazado');
    const { result } = renderHook(() => useSnapshots(filtrosDe([]), { estado: 'rechazado' }), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    expect(result.current.data?.total).toBe(rechazados.length);
    expect(result.current.data?.filas.every((s) => s.estado === 'rechazado')).toBe(true);
    expect(rechazados.length).toBeGreaterThan(0);
  });

  it('con menos de 3 caracteres la búsqueda de alumnos no envía ninguna consulta', () => {
    const { envoltura, cliente } = preparar();
    expect(MINIMO_BUSQUEDA).toBe(3);
    const { result, rerender } = renderHook(({ texto }: { texto: string }) => useBuscarAlumnos(texto), {
      wrapper: envoltura,
      initialProps: { texto: 'Fo' },
    });
    expect(result.current.fetchStatus).toBe('idle');
    expect(cliente.consultas).toEqual([]);
    rerender({ texto: '  F  ' });
    expect(cliente.consultas).toEqual([]);
    expect(textoDeBusqueda('  Ana   María ')).toBe('Ana María');
  });

  it('la búsqueda con 3 o más caracteres va al servidor, devuelve el alumno con sus inscripciones y no usa la URL', async () => {
    const { envoltura, cliente } = preparar();
    const { result } = renderHook(() => useBuscarAlumnos('Fontevar'), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    expect(result.current.data?.[0]?.alumno.apellido).toBe('Fontevar');
    expect(result.current.data?.[0]?.inscripciones.length).toBeGreaterThan(0);
    expect(cliente.contar('alumno')).toBe(2);
    expect(window.location.href).not.toContain('Fontevar');
  });

  it('la búsqueda trata los comodines como texto literal', async () => {
    const { envoltura } = preparar();
    const { result } = renderHook(() => useBuscarAlumnos('%%%'), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    expect(result.current.data).toEqual([]);
  });

  it('usePerfilesDelAlcance resuelve nombres y muestra «otra persona» para un usuario que no figura', async () => {
    const { envoltura, base } = preparar();
    const { result } = renderHook(() => usePerfilesDelAlcance(), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.perfiles.length).toBeGreaterThan(0);
    });
    const propio = base.perfilActual().userId;
    expect(result.current.nombre(propio)).not.toBe(NOMBRE_DESCONOCIDO);
    expect(result.current.nombre('00000000-0000-4000-8000-00000000dead')).toBe('otra persona');
    expect(result.current.nombre(null)).toBe('otra persona');
  });

  it('useFrescura marca las comisiones sin datos recientes respecto de la referencia del demo', async () => {
    const { envoltura, seed } = preparar();
    const { result } = renderHook(() => useFrescura(filtrosDe(seed.tablas.comision.map((c) => c.id))), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.listo).toBe(true);
    });
    // Programación I C3 (corte del 30/10), Programación II C2 (13/11) y Programación III C4 (sin cortes).
    expect(result.current.desactualizadas.map((d) => d.nombre)).toEqual([
      'PROG1 · Comisión 3',
      'PROG2 · Comisión 2',
      'PROG3 · Comisión 4',
    ]);
    expect(result.current.desactualizadas.at(-1)?.ultimoCorte).toBeNull();
    expect(result.current.umbralDias).toBe(7);
    expect(result.current.ultimoCorte).toMatch(/^2026-11-20/);
  });
});
