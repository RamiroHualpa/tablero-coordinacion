/**
 * Proyección por distribución (sin simulación aleatoria): para cada alumno, cada TP pendiente tiene una
 * probabilidad de terminar contando; la cantidad final de TP que cuentan sigue una distribución
 * Poisson-binomial (programación dinámica). De ese mismo vector sale la probabilidad de alcanzar cada
 * exigencia N, de modo que la tabla «cuántos TP pedir» no cuesta más que un escenario.
 *
 * Las probabilidades individuales viven solo dentro de estas funciones; lo que sale son sumas por
 * comisión (valores esperados), nunca un valor por alumno.
 */

import type { Criterio, DictadoPreparado, EstadoActividad } from './tipos';
import type { ModeloDeTasas } from './tasas';

/** Distribución de la cantidad de éxitos de pruebas de Bernoulli independientes con probabilidades `ps`. */
export function distribucionPoissonBinomial(ps: readonly number[]): number[] {
  const d = new Array<number>(ps.length + 1).fill(0);
  d[0] = 1;
  let largo = 0;
  for (const p of ps) {
    largo += 1;
    for (let j = largo; j >= 1; j -= 1) d[j] = (d[j] ?? 0) * (1 - p) + (d[j - 1] ?? 0) * p;
    d[0] = (d.at(0) ?? 0) * (1 - p);
  }
  return d;
}

/**
 * `P(k + éxitos >= N)` para N de 0 a `maximo`, dados `k` TP que ya cuentan y las probabilidades de los
 * pendientes.
 */
export function colasDeAlumno(k: number, ps: readonly number[], maximo: number): number[] {
  const d = distribucionPoissonBinomial(ps);
  // sufijos[j] = P(éxitos >= j)
  const sufijos = new Array<number>(d.length + 1).fill(0);
  for (let j = d.length - 1; j >= 0; j -= 1) sufijos[j] = (sufijos[j + 1] ?? 0) + (d[j] ?? 0);
  const colas = new Array<number>(maximo + 1);
  for (let n = 0; n <= maximo; n += 1) {
    const faltan = n - k;
    colas[n] = faltan <= 0 ? 1 : faltan >= sufijos.length ? 0 : Math.min(1, sufijos[faltan] ?? 0);
  }
  return colas;
}

/** ¿Cuenta hoy la actividad según el criterio? */
export function cuentaHoy(estado: EstadoActividad, criterio: Criterio): boolean {
  return estado === 'aprobada' || (criterio === 'aprobado_o_entregado' && estado === 'pendiente');
}

export interface SumasPorComision {
  /** `hoy[c][n]`: alumnos de la base que ya tienen al menos `n` TP contados. */
  hoy: number[][];
  /** `proyectado[c][n]`: valor esperado de alumnos con al menos `n` TP contados a la fecha (o `null`). */
  proyectado: number[][] | null;
  /** Entregas sin corregir dentro del alcance, por comisión. */
  sinCorregir: number[];
}

export interface OpcionesAgregado {
  /** Índices (en `prep.actividades`) de las actividades que cuentan. */
  indices: readonly number[];
  criterio: Criterio;
  soloActivos: boolean;
  /** `null` = sin proyección (solo «hoy»). */
  modelo: ModeloDeTasas | null;
}

/**
 * Agrega por comisión, para N de 0 a la cantidad de actividades del alcance: alumnos que ya cumplen y
 * valor esperado de alumnos que cumplirán.
 */
export function agregarPorComision(prep: DictadoPreparado, opciones: OpcionesAgregado): SumasPorComision {
  const { indices, criterio, soloActivos, modelo } = opciones;
  const maximo = indices.length;
  const cantidad = prep.comisiones.length;
  const nuevaMatriz = (): number[][] => Array.from({ length: cantidad }, () => new Array<number>(maximo + 1).fill(0));
  const hoy = nuevaMatriz();
  const proyectado = modelo === null ? null : nuevaMatriz();
  const sinCorregir = new Array<number>(cantidad).fill(0);
  const corteMs = prep.corte === null ? Number.NEGATIVE_INFINITY : new Date(prep.corte).getTime();
  const vencimientos = indices.map((i) => {
    const vence = prep.actividades[i]?.vence ?? null;
    return vence === null ? Number.POSITIVE_INFINITY : new Date(vence).getTime();
  });

  for (const alumno of prep.alumnos) {
    if (soloActivos && !alumno.enActivos) continue;
    let k = 0;
    const ps: number[] = [];
    const tasas = modelo?.para(alumno.comision, alumno.segmento);
    const aTiempo = tasas?.aTiempo.valor ?? 0;
    const tardia = tasas?.tardia.valor ?? 0;
    const aprobacion = tasas?.aprobacion.valor ?? 0;
    indices.forEach((indice, posicion) => {
      const estado = alumno.estados[indice] ?? 'sin_entrega';
      if (estado === 'pendiente') {
        const fila = sinCorregir[alumno.comision];
        if (fila !== undefined) sinCorregir[alumno.comision] = fila + 1;
      }
      if (cuentaHoy(estado, criterio)) {
        k += 1;
        return;
      }
      if (modelo === null) return;
      if (estado === 'pendiente') {
        ps.push(aprobacion);
      } else if (estado === 'borrador' || estado === 'sin_entrega') {
        const vencida = (vencimientos[posicion] ?? Number.POSITIVE_INFINITY) <= corteMs;
        ps.push((vencida ? tardia : aTiempo) * aprobacion);
      }
      // desaprobada y sin criterio: no pueden pasar a contar.
    });
    const filaHoy = hoy[alumno.comision];
    if (filaHoy !== undefined) for (let n = 0; n <= Math.min(k, maximo); n += 1) filaHoy[n] = (filaHoy[n] ?? 0) + 1;
    const filaProy = proyectado?.[alumno.comision];
    if (filaProy !== undefined) {
      const colas = colasDeAlumno(k, ps, maximo);
      for (let n = 0; n <= maximo; n += 1) filaProy[n] = (filaProy[n] ?? 0) + (colas[n] ?? 0);
    }
  }
  return { hoy, proyectado, sinCorregir };
}
