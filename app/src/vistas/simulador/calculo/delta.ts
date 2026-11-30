/**
 * Delta entre las reglas vigentes y las simuladas: se evalúa el detalle del dictado con el mismo
 * evaluador (`evaluarVarios`, change 6) y se agrega por comisión. Solo agregados: sin nombres ni ids de
 * alumnos.
 */

import { evaluarVarios } from '../../../reglas';
import type { ActividadCatalogo, Entrada, Evaluacion } from '../../../reglas';
import type { DictadoPreparado } from '../../planificacion/calculo';

export interface FilaDelta {
  comisionId: string;
  nombre: string;
  /** Matriculados de la comisión. */
  base: number;
  vigente: number;
  simulada: number;
  delta: number;
  /** Porcentajes en 0..100 (`null` sin matriculados). */
  pctVigente: number | null;
  pctSimulada: number | null;
  /** Diferencia en puntos porcentuales. */
  puntos: number | null;
}

export interface DeltaCondicion {
  id: string;
  nombre: string;
  filas: FilaDelta[];
  total: FilaDelta;
  /** Alumnos cuyo resultado en esta condición cambia (en cualquier sentido). */
  cambian: number;
}

export const SIN_ESTADO = 'Sin estado';

export interface MatrizEstados {
  /** Estados vigentes y simulados, en el orden en que aparecen en las reglas. */
  estados: string[];
  /** `celdas[vigente][simulado]` = cantidad de alumnos. */
  celdas: Record<string, Record<string, number>>;
  /** Alumnos que cambian de estado. */
  cambian: number;
}

export interface DeltaCompleto {
  condiciones: DeltaCondicion[];
  estadoFinal: { total: MatrizEstados; porComision: Record<string, MatrizEstados> } | null;
  /** `true` si ninguna condición ni estado cambia. */
  sinDiferencias: boolean;
}

interface Resumen {
  cumple: Map<string, number[]>;
  porAlumno: Map<string, boolean[]>;
  estados: (string | null)[];
}

function resumir(evaluaciones: readonly Evaluacion[], comision: readonly number[], comisiones: number): Resumen {
  const cumple = new Map<string, number[]>();
  const porAlumno = new Map<string, boolean[]>();
  const estados: (string | null)[] = [];
  evaluaciones.forEach((ev, i) => {
    const c = comision[i] ?? 0;
    for (const [id, r] of Object.entries(ev.condiciones)) {
      const fila = cumple.get(id) ?? new Array<number>(comisiones).fill(0);
      if (r.cumple) fila[c] = (fila[c] ?? 0) + 1;
      cumple.set(id, fila);
      const personas = porAlumno.get(id) ?? [];
      personas[i] = r.cumple;
      porAlumno.set(id, personas);
    }
    estados.push(ev.estado_final === null ? null : (ev.estado_final.etiqueta ?? SIN_ESTADO));
  });
  return { cumple, porAlumno, estados };
}

function fila(comisionId: string, nombre: string, base: number, vigente: number, simulada: number): FilaDelta {
  return {
    comisionId,
    nombre,
    base,
    vigente,
    simulada,
    delta: simulada - vigente,
    pctVigente: base > 0 ? (vigente / base) * 100 : null,
    pctSimulada: base > 0 ? (simulada / base) * 100 : null,
    puntos: base > 0 ? ((simulada - vigente) / base) * 100 : null,
  };
}

function matrizVacia(estados: readonly string[]): MatrizEstados {
  const celdas: Record<string, Record<string, number>> = {};
  for (const de of estados) celdas[de] = Object.fromEntries(estados.map((a) => [a, 0]));
  return { estados: [...estados], celdas, cambian: 0 };
}

/**
 * Evalúa los alumnos con las dos versiones de las reglas y devuelve el delta por condición, comisión y
 * total, y la matriz de transición de `estado_final`.
 */
export function calcularDelta(
  prep: DictadoPreparado,
  vigentes: { reglas: unknown; catalogo: readonly ActividadCatalogo[] },
  simuladas: { reglas: unknown; catalogo: readonly ActividadCatalogo[] },
): DeltaCompleto {
  const entradas: Entrada[] = prep.alumnos.map((a) => a.entrada);
  const comision = prep.alumnos.map((a) => a.comision);
  const n = prep.comisiones.length;
  const a = resumir(evaluarVarios(vigentes.reglas, vigentes.catalogo, entradas, { tolerante: true }), comision, n);
  const b = resumir(evaluarVarios(simuladas.reglas, simuladas.catalogo, entradas, { tolerante: true }), comision, n);
  const base = new Array<number>(n).fill(0);
  for (const c of comision) base[c] = (base[c] ?? 0) + 1;
  const baseTotal = base.reduce((s, x) => s + x, 0);

  const nombres = new Map<string, string>();
  const nombreDe = (reglas: unknown): void => {
    const lista = (reglas as { condiciones?: { id?: unknown; nombre?: unknown }[] }).condiciones ?? [];
    for (const c of lista) if (typeof c.id === 'string') nombres.set(c.id, typeof c.nombre === 'string' ? c.nombre : c.id);
  };
  nombreDe(vigentes.reglas);

  const condiciones: DeltaCondicion[] = [...a.cumple.keys()].map((id) => {
    const antes = a.cumple.get(id) ?? [];
    const despues = b.cumple.get(id) ?? new Array<number>(n).fill(0);
    const filas = prep.comisiones.map((c, i) => fila(c.id, c.nombre, base[i] ?? 0, antes[i] ?? 0, despues[i] ?? 0));
    const total = fila('total', 'Total', baseTotal, antes.reduce((s, x) => s + x, 0), despues.reduce((s, x) => s + x, 0));
    const antesPersonas = a.porAlumno.get(id) ?? [];
    const despuesPersonas = b.porAlumno.get(id) ?? [];
    const cambian = antesPersonas.reduce((s, v, i) => s + (v !== (despuesPersonas[i] ?? false) ? 1 : 0), 0);
    return { id, nombre: nombres.get(id) ?? id, filas, total, cambian };
  });

  let estadoFinal: DeltaCompleto['estadoFinal'] = null;
  if (a.estados.some((e) => e !== null) || b.estados.some((e) => e !== null)) {
    const orden: string[] = [];
    const ver = (e: string | null): void => {
      if (e !== null && !orden.includes(e)) orden.push(e);
    };
    a.estados.forEach(ver);
    b.estados.forEach(ver);
    const total = matrizVacia(orden);
    const porComision: Record<string, MatrizEstados> = {};
    for (const c of prep.comisiones) porComision[c.id] = matrizVacia(orden);
    a.estados.forEach((antes, i) => {
      const despues = b.estados[i] ?? null;
      if (antes === null || despues === null) return;
      const c = prep.comisiones[comision[i] ?? 0];
      const matrices = [total, c === undefined ? undefined : porComision[c.id]];
      for (const m of matrices) {
        if (m === undefined) continue;
        const f = m.celdas[antes];
        if (f !== undefined) f[despues] = (f[despues] ?? 0) + 1;
        if (antes !== despues) m.cambian += 1;
      }
    });
    estadoFinal = { total, porComision };
  }

  const sinDiferencias = condiciones.every((c) => c.cambian === 0) && (estadoFinal === null || estadoFinal.total.cambian === 0);
  return { condiciones, estadoFinal, sinDiferencias };
}
