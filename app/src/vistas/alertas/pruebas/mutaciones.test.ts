import { describe, expect, it } from 'vitest';

import type { ClienteDatos } from '../../../datos/cliente';
import { crearClienteDemo } from '../../../datos/cliente-demo';
import { leerSeed } from '../../../pruebas/ayudas';
import { mensajeDeCodigo } from '../datos/estados';
import { agregarEntrada, gestionarAlerta, gestionarLote, validarTexto } from '../datos/mutaciones';
import '../datos/rpcDemo';

type Seed = ReturnType<typeof leerSeed>;

function demo(perfil: string, alterar?: (s: Seed) => void) {
  const seed = leerSeed();
  alterar?.(seed);
  return { cliente: crearClienteDemo(seed, perfil), seed };
}

const abierta = (seed: Seed) => {
  const a = seed.tablas.alerta.find((x) => x.estado === 'abierta' && x.ambito === 'comision' && x.responsable_id === null);
  if (a === undefined) throw new Error('falta una alerta abierta');
  return a;
};

describe('gestionarAlerta: traducción de los códigos de dominio', () => {
  it('devuelve ok y la alerta queda cambiada', async () => {
    const { cliente, seed } = demo('coordinacion');
    const a = abierta(seed);
    expect(await gestionarAlerta(cliente, a.id, { estado: 'en_revision' })).toEqual({ ok: true });
    expect((await cliente.from('alerta').select('*').eq('id', a.id)).data?.[0]?.estado).toBe('en_revision');
  });

  const casos: [string, string, (seed: Seed) => { id: string; cambios: Record<string, unknown> }][] = [
    ['SIN_PERMISO', 'tutor', (s) => ({ id: abierta(s).id, cambios: { estado: 'en_revision' } })],
    ['ALERTA_NO_ENCONTRADA', 'coordinacion', () => ({ id: 'no-existe', cambios: { estado: 'en_revision' } })],
    ['CAMBIO_VACIO', 'coordinacion', (s) => ({ id: abierta(s).id, cambios: {} })],
    ['ESTADO_INVALIDO', 'coordinacion', (s) => ({ id: abierta(s).id, cambios: { estado: 'archivada' } })],
    ['RESPONSABLE_INVALIDO', 'coordinacion', (s) => ({ id: abierta(s).id, cambios: { responsable_id: '00000000-0000-4000-8000-000000000000' } })],
    ['NOTAS_INVALIDAS', 'coordinacion', (s) => ({ id: abierta(s).id, cambios: { notas: 3 } })],
    ['TRANSICION_INVALIDA', 'coordinacion', (s) => ({ id: abierta(s).id, cambios: { estado: 'abierta' } })],
  ];
  it.each(casos)('%s', async (codigo, perfil, armar) => {
    const { cliente, seed } = demo(perfil);
    const { id, cambios } = armar(seed);
    const r = await gestionarAlerta(cliente, id, cambios);
    expect(r).toEqual({ ok: false, codigo, mensaje: mensajeDeCodigo(codigo), alertaId: id });
    expect(r.ok ? '' : r.mensaje).not.toMatch(/No se pudo aplicar el cambio \(/);
  });

  it('ALERTA_VIGENTE_DUPLICADA al reabrir una descartada con otra viva de su misma clave', async () => {
    let descartada = '';
    const { cliente } = demo('coordinacion', (s) => {
      const viva = abierta(s);
      descartada = 'descartada-duplicada';
      s.tablas.alerta.push({ ...viva, id: descartada, estado: 'descartada', cerrada_en: '2026-11-01T10:00:00.000Z' });
    });
    const r = await gestionarAlerta(cliente, descartada, { estado: 'abierta' });
    expect(r).toMatchObject({ ok: false, codigo: 'ALERTA_VIGENTE_DUPLICADA' });
  });

  it('un lote que falla informa la primera alerta que lo impidió y no cambia ninguna', async () => {
    const { cliente, seed } = demo('coordinacion');
    const a = abierta(seed);
    const resuelta = seed.tablas.alerta.find((x) => x.estado === 'resuelta');
    if (resuelta === undefined) throw new Error('falta una resuelta');
    const r = await gestionarLote(cliente, [a.id, resuelta.id], { estado: 'en_revision' });
    expect(r).toEqual({ ok: false, codigo: 'TRANSICION_INVALIDA', mensaje: mensajeDeCodigo('TRANSICION_INVALIDA'), alertaId: resuelta.id });
    expect((await cliente.from('alerta').select('*').eq('id', a.id)).data?.[0]?.estado).toBe('abierta');
  });

  it('el lote vacío y el de más de 200 se rechazan sin llamar a la base', async () => {
    const { cliente } = demo('coordinacion');
    expect(await gestionarLote(cliente, [], { estado: 'resuelta' })).toMatchObject({ ok: false, codigo: 'LOTE_VACIO' });
    const demasiadas = Array.from({ length: 201 }, (_, i) => `id-${String(i)}`);
    expect(await gestionarLote(cliente, demasiadas, { estado: 'resuelta' })).toMatchObject({ ok: false, codigo: 'LOTE_DEMASIADO_GRANDE' });
  });

  it('una falla de red se informa como tal', async () => {
    const roto = {
      rpc: () => Promise.resolve({ data: null, error: { message: 'sin conexión', code: null, esRed: true }, count: null }),
    } as unknown as ClienteDatos;
    const r = await gestionarAlerta(roto, 'x', { estado: 'resuelta' });
    expect(r).toMatchObject({ ok: false, codigo: 'ERROR_DE_RED' });
    expect(r.ok ? '' : r.mensaje).toContain('sin conexión');
  });
});

describe('agregarEntrada', () => {
  const base = { ambito: 'comision' as const, ambitoId: 'c1', autorId: 'u1', fecha: '2026-11-21' };

  it('valida el texto antes de llamar a la base', async () => {
    const roto = {
      from: () => {
        throw new Error('no debería llamarse');
      },
    } as unknown as ClienteDatos;
    expect(await agregarEntrada(roto, { ...base, texto: '   ' })).toMatchObject({ ok: false, codigo: 'TEXTO_INVALIDO' });
    expect(await agregarEntrada(roto, { ...base, texto: 'x'.repeat(2001) })).toMatchObject({ ok: false, codigo: 'TEXTO_INVALIDO' });
    expect(validarTexto('x'.repeat(2000))).toBeNull();
    expect(validarTexto('')).toBe('El texto es obligatorio.');
  });

  it('inserta una fila humana con autor y fecha, recortando el texto', async () => {
    let fila: Record<string, unknown> = {};
    const cliente = {
      from: () => ({
        insert: (valores: Record<string, unknown>) => {
          fila = valores;
          return Promise.resolve({ data: null, error: null, count: null });
        },
      }),
    } as unknown as ClienteDatos;
    expect(await agregarEntrada(cliente, { ...base, texto: '  decisión  ', alertaId: 'a1' })).toEqual({ ok: true });
    expect(fila).toEqual({ ambito: 'comision', ambito_id: 'c1', fecha: '2026-11-21', texto: 'decisión', autor_id: 'u1', alerta_id: 'a1', automatica: false });
  });

  it('traduce el rechazo de RLS a un mensaje de permiso', async () => {
    const cliente = {
      from: () => ({ insert: () => Promise.resolve({ data: null, error: { message: 'new row violates row-level security policy', code: '42501', esRed: false }, count: null }) }),
    } as unknown as ClienteDatos;
    expect(await agregarEntrada(cliente, { ...base, texto: 'hola' })).toMatchObject({ ok: false, codigo: 'SIN_PERMISO' });
  });
});
