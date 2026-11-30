import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { crearCacheEnMemoria, crearDemo, crearEnvoltura, espiarCliente, leerSeed } from '../pruebas/ayudas';
import { crearCacheIdb } from './cache-idb';
import { crearClienteDemo } from './cliente-demo';
import type { SeedDemo } from './cliente-demo';
import { useDetalleDictado } from './consultas/detalleDictado';
import { CargaDetalle } from './detalle';
import type { InstantaneaDetalle } from './detalle';
import type { Resultado } from './tipos';

afterEach(() => {
  vi.unstubAllGlobals();
});

function dictadoProg1(seed: SeedDemo): string {
  const materia = seed.tablas.materia.find((m) => m.codigo === 'PROG1');
  const dictado = seed.tablas.dictado.find((d) => d.materia_id === materia?.id);
  if (dictado === undefined) throw new Error('El seed no trae PROG1');
  return dictado.id;
}

/** Seed con `cantidad` resultados en las comisiones del dictado (para la carga de un dictado grande). */
function seedGrande(cantidad: number): { seed: SeedDemo; dictadoId: string } {
  const seed = leerSeed();
  const dictadoId = dictadoProg1(seed);
  const comisiones = seed.tablas.comision.filter((c) => c.dictado_id === dictadoId).map((c) => c.id);
  const inscripciones = seed.tablas.inscripcion.filter((i) => comisiones.includes(i.comision_id));
  const actividades = seed.tablas.actividad.filter((a) => a.dictado_id === dictadoId);
  const base = seed.tablas.resultado.find((r) => comisiones.includes(r.comision_id));
  if (base === undefined) throw new Error('Sin resultados base');
  seed.tablas.resultado = seed.tablas.resultado.filter((r) => !comisiones.includes(r.comision_id));
  const nuevos: Resultado[] = [];
  for (let i = 0; i < cantidad; i += 1) {
    const inscripcion = inscripciones[i % inscripciones.length];
    const actividad = actividades[i % actividades.length];
    if (inscripcion === undefined || actividad === undefined) throw new Error('Sin datos base');
    nuevos.push({ ...base, id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, inscripcion_id: inscripcion.id, comision_id: inscripcion.comision_id, actividad_id: actividad.id });
  }
  seed.tablas.resultado.push(...nuevos);
  return { seed, dictadoId };
}

function carga(
  cliente: ReturnType<typeof espiarCliente>,
  cache: ReturnType<typeof crearCacheEnMemoria>,
  dictadoId: string,
  opciones: ConstructorParameters<typeof CargaDetalle>[4] = { esperaMs: 0 },
): CargaDetalle {
  return new CargaDetalle(cliente, cache, 'usuario-1', dictadoId, opciones);
}

describe('detalle de un dictado', () => {
  it('un dictado de 15 000 resultados se pide en 15 páginas y publica la primera enseguida', async () => {
    const { seed, dictadoId } = seedGrande(15_000);
    const cliente = espiarCliente(crearClienteDemo(seed));
    const c = carga(cliente, crearCacheEnMemoria(), dictadoId);
    const vistas: InstantaneaDetalle[] = [];
    c.suscribir(() => {
      vistas.push(c.obtener());
    });
    c.iniciar();
    await c.esperar();
    expect(c.obtener().estado).toBe('completo');
    expect(c.obtener().filas.resultados).toHaveLength(15_000);
    expect(cliente.contar('resultado')).toBe(15);
    // El resumen se puede dibujar con la primera página: llegó antes de terminar y con el avance informado.
    const primera = vistas.find((v) => v.filas.resultados.length === 1000);
    expect(primera?.estado).toBe('cargando');
    expect(primera?.progreso).toMatchObject({ recibidas: 1000, total: 15_000 });
    expect(primera?.progreso.fraccion).toBeCloseTo(1000 / 15_000);
    const fracciones = vistas.map((v) => v.progreso.fraccion ?? 0);
    expect([...fracciones].sort((a, b) => a - b)).toEqual(fracciones);
    // Sin duplicados.
    expect(new Set(c.obtener().filas.resultados.map((r) => r.id)).size).toBe(15_000);
  }, 60_000);

  it('si una página falla tras los reintentos conserva lo recibido y reintentar pide solo lo que falta', async () => {
    const { seed, dictadoId } = seedGrande(4500);
    let rota = true;
    const cliente = espiarCliente(crearClienteDemo(seed), (info) =>
      info.tabla === 'resultado' && !info.head && info.numero >= 3 && info.numero <= 5 && rota
        ? { message: 'Failed to fetch', code: null, esRed: true }
        : null,
    );
    const c = carga(cliente, crearCacheEnMemoria(), dictadoId, { esperaMs: 0, reintentos: 2 });
    c.iniciar();
    await c.esperar();
    const parcial = c.obtener();
    expect(parcial.estado).toBe('incompleto');
    expect(parcial.error?.esRed).toBe(true);
    expect(parcial.filas.resultados).toHaveLength(2000);
    const antes = cliente.contar('resultado');
    expect(antes).toBe(5); // 2 páginas buenas + la tercera con sus 3 intentos

    rota = false;
    c.reintentar();
    await c.esperar();
    expect(c.obtener().estado).toBe('completo');
    expect(c.obtener().filas.resultados).toHaveLength(4500);
    // Solo se pidieron las 3 páginas que faltaban (2500 filas más una página final no vacía).
    expect(cliente.contar('resultado') - antes).toBe(3);
    expect(new Set(c.obtener().filas.resultados.map((r) => r.id)).size).toBe(4500);
    // Las actividades y las inscripciones no se volvieron a leer.
    expect(cliente.contar('inscripcion')).toBe(1);
    expect(cliente.contar('actividad')).toBe(1);
  }, 60_000);

  it('un error de permiso no se reintenta', async () => {
    const { seed, dictadoId } = seedGrande(1500);
    const cliente = espiarCliente(crearClienteDemo(seed), (info) =>
      info.tabla === 'resultado' && !info.head ? { message: 'permiso denegado', code: '42501', esRed: false } : null,
    );
    const c = carga(cliente, crearCacheEnMemoria(), dictadoId, { esperaMs: 0, reintentos: 5 });
    c.iniciar();
    await c.esperar();
    expect(c.obtener().estado).toBe('incompleto');
    expect(cliente.contar('resultado')).toBe(1);
  });

  it('la segunda visita con el mismo último corte sale de la caché sin pedir resultado a la red', async () => {
    const { cliente: base, seed } = crearDemo('admin');
    const dictadoId = dictadoProg1(seed);
    const cache = crearCacheEnMemoria();
    const primera = espiarCliente(base);
    const c1 = carga(primera, cache, dictadoId);
    c1.iniciar();
    await c1.esperar();
    expect(c1.obtener().estado).toBe('completo');
    expect(c1.obtener().desdeCache).toBe(false);
    expect(cache.escrituras).toBe(1);
    expect(primera.contar('resultado')).toBeGreaterThan(0);

    const segunda = espiarCliente(base);
    const c2 = carga(segunda, cache, dictadoId);
    c2.iniciar();
    await c2.esperar();
    expect(c2.obtener().estado).toBe('completo');
    expect(c2.obtener().desdeCache).toBe(true);
    expect(c2.obtener().filas.resultados).toHaveLength(c1.obtener().filas.resultados.length);
    expect(segunda.contar('resultado')).toBe(0);
    expect(segunda.consultas.filter((q) => q.tabla === 'resultado')).toEqual([]);
    // Solo se consultó el corte vigente.
    expect(segunda.consultas.map((q) => q.tabla)).toEqual(['snapshot']);
  });

  it('con una ingesta nueva (otro último corte) la entrada vieja se descarta y se recarga', async () => {
    const original = leerSeed();
    const dictadoId = dictadoProg1(original);
    const cache = crearCacheEnMemoria();
    const c1 = carga(espiarCliente(crearClienteDemo(original)), cache, dictadoId);
    c1.iniciar();
    await c1.esperar();

    const nuevo = leerSeed();
    const ultimo = nuevo.tablas.snapshot.filter((s) => s.dictado_id === dictadoId && s.estado === 'aplicado').at(-1);
    if (ultimo === undefined) throw new Error('Sin snapshots');
    nuevo.tablas.snapshot.push({ ...ultimo, id: '99999999-0000-4000-8000-000000000001', fecha_corte: '2030-01-01T00:00:00.000Z', hash: 'f'.repeat(64) });
    const cliente2 = espiarCliente(crearClienteDemo(nuevo));
    const c2 = carga(cliente2, cache, dictadoId);
    c2.iniciar();
    await c2.esperar();
    expect(c2.obtener().desdeCache).toBe(false);
    expect(c2.obtener().ultimoCorte).toBe('2030-01-01T00:00:00.000Z');
    expect(cliente2.contar('resultado')).toBeGreaterThan(0);
    // La entrada vieja se reemplazó: queda una sola por usuario, dictado y comisiones.
    expect(cache.entradas.size).toBe(1);
  });

  it('con IndexedDB bloqueado (ventana privada) la carga funciona sin mostrar error', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('SecurityError: acceso denegado');
      },
    });
    const cache = crearCacheIdb('bloqueado-');
    expect(await cache.disponible()).toBe(false);
    await expect(cache.leer('u', 'd', 'c', 'todas')).resolves.toBeNull();
    await expect(cache.guardar('u', 'd', 'c', 'todas', { alumnos: [], inscripciones: [], actividades: [], resultados: [], estados: [] })).resolves.toBeUndefined();
    await expect(cache.purgarUsuario('u')).resolves.toBeUndefined();

    const { cliente, seed } = crearDemo('admin');
    const c = new CargaDetalle(cliente, cache, 'u', dictadoProg1(seed), { esperaMs: 0 });
    c.iniciar();
    await c.esperar();
    expect(c.obtener().estado).toBe('completo');
    expect(c.obtener().error).toBeNull();
  });

  it('carga solo las comisiones pedidas cuando el filtro ya fija una', async () => {
    const { cliente, seed } = crearDemo('admin');
    const dictadoId = dictadoProg1(seed);
    const comision = seed.tablas.comision.find((c) => c.dictado_id === dictadoId);
    if (comision === undefined) throw new Error('Sin comisión');
    const c = new CargaDetalle(cliente, crearCacheEnMemoria(), 'u', dictadoId, { esperaMs: 0, comisiones: [comision.id] });
    c.iniciar();
    await c.esperar();
    const filas = c.obtener().filas;
    expect(filas.inscripciones.length).toBeGreaterThan(0);
    expect(new Set(filas.inscripciones.map((i) => i.comision_id))).toEqual(new Set([comision.id]));
    expect(new Set(filas.resultados.map((r) => r.comision_id))).toEqual(new Set([comision.id]));
    expect(filas.estados.length).toBe(filas.inscripciones.length);
  });

  it('un dictado sin cortes carga lo que hay (actividades) y queda completo', async () => {
    const seed = leerSeed();
    const dictadoId = dictadoProg1(seed);
    seed.tablas.snapshot = seed.tablas.snapshot.filter((s) => s.dictado_id !== dictadoId);
    seed.tablas.inscripcion = seed.tablas.inscripcion.filter((i) => seed.tablas.comision.find((c) => c.id === i.comision_id)?.dictado_id !== dictadoId);
    seed.tablas.resultado = seed.tablas.resultado.filter((r) => seed.tablas.comision.find((c) => c.id === r.comision_id)?.dictado_id !== dictadoId);
    const c = carga(espiarCliente(crearClienteDemo(seed)), crearCacheEnMemoria(), dictadoId);
    c.iniciar();
    await c.esperar();
    expect(c.obtener()).toMatchObject({ estado: 'completo', ultimoCorte: null });
    expect(c.obtener().filas.actividades.length).toBeGreaterThan(0);
    expect(c.obtener().filas.resultados).toEqual([]);
  });

  it('el hook useDetalleDictado expone el estado, las filas y reintentar', async () => {
    const { cliente, entorno, seed } = crearDemo('admin');
    const dictadoId = dictadoProg1(seed);
    const usuarioId = cliente.perfilActual().userId;
    const envoltura = crearEnvoltura({ cliente, entorno, cache: crearCacheEnMemoria(), usuarioId });
    const { result } = renderHook(() => useDetalleDictado(dictadoId), { wrapper: envoltura });
    await waitFor(() => {
      expect(result.current.estado).toBe('completo');
    });
    expect(result.current.filas.alumnos.length).toBeGreaterThan(0);
    expect(result.current.progreso.fraccion).toBe(1);
    expect(typeof result.current.reintentar).toBe('function');
  });

  it('el hook no pide nada sin dictado', () => {
    const { cliente, entorno } = crearDemo('admin');
    const espiado = espiarCliente(cliente);
    const envoltura = crearEnvoltura({ cliente: espiado, entorno, usuarioId: 'u' });
    const { result } = renderHook(() => useDetalleDictado(null), { wrapper: envoltura });
    expect(result.current.estado).toBe('inactivo');
    expect(espiado.consultas).toEqual([]);
  });
});
