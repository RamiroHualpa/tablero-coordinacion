/**
 * Escenario de planificación y su serialización a la URL:
 * `#/planificacion?m=PROG1&f=2026-12-05,2026-12-12&n=5&c=entregado&b=activos&v=2s`.
 *
 * Las claves son propias de la vista (`m`, `f`, `n`, `k`, `c`, `b`, `v`, `t`) y no colisionan con los
 * filtros globales. Los valores por omisión no se escriben.
 */

import { codificarLista, codificarValor, decodificarLista, decodificarValor } from '../../../filtros/serializar';
import type { ParametrosCrudos } from '../../../filtros/serializar';
import { sumarDias } from '../../_lectura/fechas';
import { MAXIMO_DE_FECHAS } from './tipos';
import type { Criterio, Escenario, Exigencia, RitmoManual, Ventana } from './tipos';

export const CLAVES_ESCENARIO = ['m', 'f', 'n', 'k', 'c', 'b', 'v', 't'] as const;

export const RITMO_MANUAL_POR_DEFECTO: RitmoManual = { aTiempo: 0.7, tardia: 0.3, aprobacion: 0.8 };
const CRITERIOS: Record<string, Criterio> = { aprobado: 'aprobado', entregado: 'aprobado_o_entregado' };
const VENTANAS: readonly Ventana[] = ['4s', '2s', 'todo', 'manual'];

export function esFechaValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(texto)) return false;
  const d = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

/** Fecha candidata por omisión: dos semanas después de «hoy». */
export function fechaPorOmision(hoy: string): string {
  return sumarDias(hoy, 14);
}

export function escenarioPorOmision(hoy: string): Escenario {
  return {
    materia: null,
    fechas: [fechaPorOmision(hoy)],
    exigencia: null,
    criterio: 'aprobado',
    base: 'matriculados',
    ventana: '4s',
    manual: { ...RITMO_MANUAL_POR_DEFECTO },
  };
}

function leerPorcentajes(texto: string | undefined): RitmoManual | null {
  if (texto === undefined) return null;
  const partes = decodificarValor(texto).split(',').map((p) => Number(p));
  if (partes.length !== 3 || partes.some((p) => !Number.isFinite(p) || p < 0 || p > 100)) return null;
  const [a, t, p] = partes as [number, number, number];
  return { aTiempo: a / 100, tardia: t / 100, aprobacion: p / 100 };
}

/** Lee el escenario de los parámetros de la URL (valores inválidos se ignoran y caen al valor por omisión). */
export function leerEscenario(parametros: ParametrosCrudos, hoy: string): Escenario {
  const base = escenarioPorOmision(hoy);
  const m = parametros.get('m');
  const fechas = decodificarLista(parametros.get('f')).filter(esFechaValida).slice(0, MAXIMO_DE_FECHAS);
  const claves = decodificarLista(parametros.get('k'));
  const n = Number(decodificarValor(parametros.get('n') ?? ''));
  let exigencia: Exigencia | null = null;
  if (claves.length > 0) exigencia = { tipo: 'claves', claves };
  else if (parametros.has('n') && Number.isInteger(n) && n >= 0 && n <= 99) exigencia = { tipo: 'cantidad', n };
  const c = decodificarValor(parametros.get('c') ?? '');
  const b = decodificarValor(parametros.get('b') ?? '');
  const v = decodificarValor(parametros.get('v') ?? '');
  const manual = leerPorcentajes(parametros.get('t'));
  return {
    materia: m === undefined || m === '' ? null : decodificarValor(m),
    fechas: fechas.length > 0 ? fechas : base.fechas,
    exigencia,
    criterio: CRITERIOS[c] ?? 'aprobado',
    base: b === 'activos' ? 'activos' : 'matriculados',
    ventana: (VENTANAS as readonly string[]).includes(v) ? (v as Ventana) : '4s',
    manual: manual ?? base.manual,
  };
}

const pct = (x: number): string => String(Math.round(x * 100));

/** Parámetros de la URL para un escenario (sin los valores por omisión). */
export function escribirEscenario(e: Escenario, actuales: ParametrosCrudos = new Map()): ParametrosCrudos {
  const resultado = new Map(actuales);
  for (const clave of CLAVES_ESCENARIO) resultado.delete(clave);
  if (e.materia !== null) resultado.set('m', codificarValor(e.materia));
  resultado.set('f', codificarLista(e.fechas));
  if (e.exigencia?.tipo === 'cantidad') resultado.set('n', String(e.exigencia.n));
  if (e.exigencia?.tipo === 'claves' && e.exigencia.claves.length > 0) resultado.set('k', codificarLista(e.exigencia.claves));
  if (e.criterio === 'aprobado_o_entregado') resultado.set('c', 'entregado');
  if (e.base === 'activos') resultado.set('b', 'activos');
  if (e.ventana !== '4s') resultado.set('v', e.ventana);
  if (e.ventana === 'manual') resultado.set('t', `${pct(e.manual.aTiempo)},${pct(e.manual.tardia)},${pct(e.manual.aprobacion)}`);
  return resultado;
}
