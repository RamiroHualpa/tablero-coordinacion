/**
 * Cálculo de un escenario de planificación sobre un dictado preparado: habilitados «hoy» con el evaluador
 * de reglas (change 6), proyección a la fecha candidata, tabla «cuántos TP pedir» y comparación de fechas.
 * Todo lo que devuelve son agregados por comisión y total.
 */

import { evaluarVarios } from '../../../reglas';
import type { ActividadCatalogo, Reglas } from '../../../reglas';
import { exigenciaVigente } from './vigente';
import { agregarPorComision } from './proyeccion';
import { estimarTasas } from './tasas';
import type { Estimacion, ModeloDeTasas } from './tasas';
import type {
  CambioEntreFechas,
  CeldaTabla,
  DictadoPreparado,
  Escenario,
  EstadoProyeccion,
  Exigencia,
  FilaComision,
  FilaTablaN,
  Proyectado,
  ResultadoDictado,
  ResultadoFecha,
  TotalEscenario,
  TpDeFecha,
} from './tipos';

const fraccion = (n: number, base: number): number | null => (base > 0 ? n / base : null);

const comoTp = (a: DictadoPreparado['actividades'][number]): TpDeFecha => ({ clave: a.clave, titulo: a.titulo, vence: a.vence, dia: a.dia });

/** Índices de las actividades que cuentan a una fecha: TP que vencen hasta ella (o las claves pedidas). */
export function alcanceDeFecha(prep: DictadoPreparado, exigencia: Exigencia, fecha: string): number[] {
  const indices: number[] = [];
  prep.actividades.forEach((a, i) => {
    if (a.dia === null || a.dia > fecha) return;
    if (exigencia.tipo === 'claves' ? exigencia.claves.includes(a.clave) : a.tipo === 'tp') indices.push(i);
  });
  return indices;
}

/**
 * Quién cumple la exigencia hoy, con `evaluarVarios` sobre una condición virtual. Las actividades que
 * vencen después de la fecha se pasan con `incluida = false` y el evaluador las poda solo.
 */
export function evaluarExigencia(
  prep: DictadoPreparado,
  exigencia: Exigencia,
  fecha: string,
  criterio: Escenario['criterio'],
): boolean[] {
  const todos = prep.alumnos.map(() => true);
  const enAlcance = new Set(alcanceDeFecha(prep, exigencia, fecha).map((i) => prep.actividades[i]?.clave));
  let reglas: Reglas;
  if (exigencia.tipo === 'cantidad') {
    if (exigencia.n <= 0) return todos;
    reglas = {
      version: 1,
      condiciones: [{ id: 'exigencia', nombre: 'Exigencia del escenario', si: { cantidad_aprobadas: { tipo: 'tp', min: exigencia.n } } }],
    };
  } else {
    const claves = exigencia.claves.filter((k) => prep.actividades.some((a) => a.clave === k));
    if (claves.length === 0) return todos;
    reglas = {
      version: 1,
      condiciones: [{ id: 'exigencia', nombre: 'Exigencia del escenario', si: { todas: claves.map((k) => ({ aprobada: k })) } }],
    };
  }
  const catalogo: ActividadCatalogo[] = prep.catalogo.map((c) => {
    const delPlan = prep.actividades.find((a) => a.clave === c.clave);
    const afectada = exigencia.tipo === 'claves' ? exigencia.claves.includes(c.clave) : c.tipo === 'tp';
    return afectada && delPlan !== undefined && !enAlcance.has(c.clave) ? { ...c, incluida: false } : c;
  });
  const entradas = criterio === 'aprobado_o_entregado' ? prep.entradasPendientesComoAprobadas() : prep.alumnos.map((a) => a.entrada);
  return evaluarVarios(reglas, catalogo, entradas, { tolerante: true }).map((e) => e.condiciones.exigencia?.cumple === true);
}

function proyectado(central: number, minimo: number, maximo: number): Proyectado {
  return { central, min: Math.min(central, minimo, maximo), max: Math.max(central, minimo, maximo) };
}

function aFraccion(p: Proyectado | null, base: number): FilaComision['proyectadoFraccion'] {
  if (p === null || base <= 0) return null;
  return { central: p.central / base, min: p.min / base, max: p.max / base };
}

interface Corridas {
  central: ReturnType<typeof agregarPorComision>;
  peor: ReturnType<typeof agregarPorComision> | null;
  mejor: ReturnType<typeof agregarPorComision> | null;
}

function correr(
  prep: DictadoPreparado,
  indices: readonly number[],
  escenario: Escenario,
  modelos: { central: ModeloDeTasas | null; peor: ModeloDeTasas | null; mejor: ModeloDeTasas | null },
): Corridas {
  const soloActivos = escenario.base === 'activos';
  const comun = { indices, criterio: escenario.criterio, soloActivos };
  return {
    central: agregarPorComision(prep, { ...comun, modelo: modelos.central }),
    peor: modelos.central !== null && modelos.peor !== null ? agregarPorComision(prep, { ...comun, modelo: modelos.peor }) : null,
    mejor: modelos.central !== null && modelos.mejor !== null ? agregarPorComision(prep, { ...comun, modelo: modelos.mejor }) : null,
  };
}

/** Valor esperado de la corrida en la fila `c` y la columna `n`, o `null` si no hay proyección. */
function leer(corrida: Corridas['central'] | null, c: number, n: number): number | null {
  const fila = corrida?.proyectado?.[c];
  return fila === undefined ? null : (fila[n] ?? 0);
}

function celda(corridas: Corridas, comisiones: readonly number[], n: number, base: number, hoy: number): CeldaTabla {
  const suma = (corrida: Corridas['central'] | null): number | null => {
    let total = 0;
    for (const c of comisiones) {
      const v = leer(corrida, c, n);
      if (v === null) return null;
      total += v;
    }
    return total;
  };
  const central = suma(corridas.central);
  const peor = suma(corridas.peor) ?? central;
  const mejor = suma(corridas.mejor) ?? central;
  const p = central === null ? null : proyectado(central, peor ?? central, mejor ?? central);
  return {
    hoy: fraccion(hoy, base),
    proyectado: p === null ? null : fraccion(p.central, base),
    min: p === null ? null : fraccion(p.min, base),
    max: p === null ? null : fraccion(p.max, base),
  };
}

/** Exigencia efectiva del escenario para un dictado (N y claves existentes). */
export function exigenciaEfectiva(prep: DictadoPreparado, escenario: Escenario): Exigencia {
  if (escenario.exigencia !== null) return escenario.exigencia;
  const vigente = exigenciaVigente(prep.reglas, prep.catalogo);
  if (vigente !== null) return { tipo: 'cantidad', n: vigente.n };
  return { tipo: 'cantidad', n: prep.actividades.filter((a) => a.tipo === 'tp').length };
}

function calcularFecha(
  prep: DictadoPreparado,
  estimacion: Estimacion,
  escenario: Escenario,
  fecha: string,
  exigencia: Exigencia,
): ResultadoFecha {
  const tps = prep.actividades.filter((a) => a.tipo === 'tp' && a.dia !== null && a.dia <= fecha);
  const clavesPedidas = exigencia.tipo === 'claves' ? exigencia.claves : [];
  const clavesDesconocidas = clavesPedidas.filter((k) => !prep.actividades.some((a) => a.clave === k));
  const clavesFueraDeFecha = clavesPedidas.filter((k) => {
    const a = prep.actividades.find((x) => x.clave === k);
    return a !== undefined && (a.dia === null || a.dia > fecha);
  });

  let estado: EstadoProyeccion = 'ok';
  if (prep.corteDia === null) estado = 'sin_datos';
  else if (fecha < prep.corteDia) estado = 'fecha_anterior_al_corte';
  else if (estimacion.central === null) estado = 'sin_vencimientos';
  else if (estimacion.supuestos.dictado.aTiempo.valor === null || estimacion.supuestos.dictado.aprobacion.valor === null) estado = 'sin_tasas';
  const modelos = estado === 'ok' ? estimacion : { central: null, peor: null, mejor: null };

  // Tabla «cuántos TP pedir»: alcance de todos los TP que vencen hasta la fecha.
  const indicesTp = alcanceDeFecha(prep, { tipo: 'cantidad', n: 0 }, fecha);
  const corridasTabla = correr(prep, indicesTp, escenario, modelos);
  const disponibles = indicesTp.length;

  // Escenario: por cantidad es una columna de la tabla; por claves tiene su propio alcance.
  const indicesEsc = exigencia.tipo === 'claves' ? alcanceDeFecha(prep, exigencia, fecha) : indicesTp;
  const corridasEsc = exigencia.tipo === 'claves' ? correr(prep, indicesEsc, escenario, modelos) : corridasTabla;
  const nEsc = exigencia.tipo === 'claves' ? indicesEsc.length : Math.max(0, exigencia.n);
  const supera = exigencia.tipo === 'cantidad' && nEsc > disponibles;

  const cumple = evaluarExigencia(prep, exigencia, fecha, escenario.criterio);
  const estricto = escenario.criterio === 'aprobado_o_entregado' ? evaluarExigencia(prep, exigencia, fecha, 'aprobado') : cumple;

  const soloActivos = escenario.base === 'activos';
  const enBase = prep.alumnos.map((a) => !soloActivos || a.enActivos);
  const n = prep.comisiones.length;
  const base = new Array<number>(n).fill(0);
  const fuera = new Array<number>(n).fill(0);
  const hoy = new Array<number>(n).fill(0);
  const hoyEstricto = new Array<number>(n).fill(0);
  prep.alumnos.forEach((a, i) => {
    if (enBase[i] !== true) {
      fuera[a.comision] = (fuera[a.comision] ?? 0) + 1;
      return;
    }
    base[a.comision] = (base[a.comision] ?? 0) + 1;
    if (cumple[i] === true) hoy[a.comision] = (hoy[a.comision] ?? 0) + 1;
    if (estricto[i] === true) hoyEstricto[a.comision] = (hoyEstricto[a.comision] ?? 0) + 1;
  });

  const filas: FilaComision[] = prep.comisiones.map((c, i) => {
    const b = base[i] ?? 0;
    const central = leer(corridasEsc.central, i, nEsc);
    const p =
      central === null
        ? null
        : proyectado(central, leer(corridasEsc.peor, i, nEsc) ?? central, leer(corridasEsc.mejor, i, nEsc) ?? central);
    return {
      comisionId: c.id,
      nombre: c.nombre,
      base: b,
      fuera: fuera[i] ?? 0,
      hoy: hoy[i] ?? 0,
      hoyFraccion: fraccion(hoy[i] ?? 0, b),
      proyectado: p,
      proyectadoFraccion: aFraccion(p, b),
      dependeDePendientes: (hoyEstricto[i] ?? 0) < (hoy[i] ?? 0),
      sinCorregir: corridasEsc.central.sinCorregir[i] ?? 0,
      excluida: c.excluida,
      ultimoCorte: c.ultimoCorte,
    };
  });

  const incluidas = prep.comisiones.map((c, i) => ({ c, i })).filter(({ c }) => c.excluida === null).map(({ i }) => i);
  const sumar = (f: (c: number) => number | null): number | null => {
    let total = 0;
    for (const i of incluidas) {
      const v = f(i);
      if (v === null) return null;
      total += v;
    }
    return total;
  };
  const baseTotal = incluidas.reduce((s, i) => s + (base[i] ?? 0), 0);
  const hoyTotal = incluidas.reduce((s, i) => s + (hoy[i] ?? 0), 0);
  const centralTotal = sumar((i) => leer(corridasEsc.central, i, nEsc));
  const pTotal =
    centralTotal === null
      ? null
      : proyectado(
          centralTotal,
          sumar((i) => leer(corridasEsc.peor, i, nEsc) ?? leer(corridasEsc.central, i, nEsc)) ?? centralTotal,
          sumar((i) => leer(corridasEsc.mejor, i, nEsc) ?? leer(corridasEsc.central, i, nEsc)) ?? centralTotal,
        );
  const total: TotalEscenario = {
    comisiones: incluidas.length,
    comisionesExcluidas: prep.comisiones.length - incluidas.length,
    base: baseTotal,
    hoy: hoyTotal,
    hoyFraccion: fraccion(hoyTotal, baseTotal),
    proyectado: pTotal,
    proyectadoFraccion: aFraccion(pTotal, baseTotal),
  };

  // Tabla N × comisión.
  const filasTabla: FilaTablaN[] = [];
  for (let k = 0; k <= disponibles; k += 1) {
    const porComision: Record<string, CeldaTabla> = {};
    prep.comisiones.forEach((c, i) => {
      porComision[c.id] = celda(corridasTabla, [i], k, base[i] ?? 0, corridasTabla.central.hoy[i]?.[k] ?? 0);
    });
    const hoyK = incluidas.reduce((s, i) => s + (corridasTabla.central.hoy[i]?.[k] ?? 0), 0);
    filasTabla.push({ n: k, porComision, total: celda(corridasTabla, incluidas, k, baseTotal, hoyK) });
  }

  return {
    fecha,
    estado,
    tpDisponibles: tps.map(comoTp),
    clavesFueraDeFecha,
    clavesDesconocidas,
    exigenciaN: nEsc,
    exigenciaSuperaDisponibles: supera,
    filas,
    total,
    tabla: { disponibles, filas: filasTabla },
  };
}

/** Calcula el escenario completo (todas las fechas) de un dictado. */
export function calcularDictado(prep: DictadoPreparado, escenario: Escenario): ResultadoDictado {
  const vigente = exigenciaVigente(prep.reglas, prep.catalogo);
  if (!prep.hayTp) {
    return {
      dictadoId: prep.dictadoId,
      sinClasificar: true,
      corte: prep.corte,
      base: escenario.base,
      alumnosFueraDeBase: 0,
      alumnosSinClasificar: prep.alumnosFuera.sinClasificar,
      fechas: [],
      supuestos: null,
      vigente,
    };
  }
  const exigencia = exigenciaEfectiva(prep, escenario);
  const estimacion = estimarTasas(prep, escenario.ventana, escenario.manual);
  const fechas = escenario.fechas.map((f) => calcularFecha(prep, estimacion, escenario, f, exigencia));
  const fuera = escenario.base === 'activos' ? prep.alumnos.filter((a) => !a.enActivos).length : 0;
  return {
    dictadoId: prep.dictadoId,
    sinClasificar: false,
    corte: prep.corte,
    base: escenario.base,
    alumnosFueraDeBase: fuera,
    alumnosSinClasificar: prep.alumnosFuera.sinClasificar,
    fechas,
    supuestos: estimacion.supuestos,
    vigente,
  };
}

/** Qué TP suma o quita cada fecha respecto de la anterior de la lista (la primera no tiene cambio). */
export function cambiosEntreFechas(resultado: readonly ResultadoFecha[]): CambioEntreFechas[] {
  return resultado.map((actual, i) => {
    const anterior = resultado[i - 1];
    if (anterior === undefined) return { fecha: actual.fecha, suma: [], quita: [] };
    const antes = new Set(anterior.tpDisponibles.map((t) => t.clave));
    const ahora = new Set(actual.tpDisponibles.map((t) => t.clave));
    return {
      fecha: actual.fecha,
      suma: actual.tpDisponibles.filter((t) => !antes.has(t.clave)),
      quita: anterior.tpDisponibles.filter((t) => !ahora.has(t.clave)),
    };
  });
}

/** Diferencia en puntos porcentuales de cada fecha contra la primera, por comisión (`null` si falta algún dato). */
export function diferenciasContraLaPrimera(
  resultado: readonly ResultadoFecha[],
  comisionId: string,
): { puntos: (number | null)[]; medida: 'proyectado' | 'hoy' } {
  const fila = (r: ResultadoFecha) => (comisionId === 'total' ? r.total : r.filas.find((f) => f.comisionId === comisionId));
  // Se compara la proyección si todas las fechas la tienen; si no, el estado de hoy.
  const conProyeccion = resultado.every((r) => fila(r)?.proyectadoFraccion != null);
  const medida = conProyeccion ? 'proyectado' : 'hoy';
  const valor = (r: ResultadoFecha): number | null => (conProyeccion ? (fila(r)?.proyectadoFraccion?.central ?? null) : (fila(r)?.hoyFraccion ?? null));
  const primera = resultado[0];
  const referencia = primera === undefined ? null : valor(primera);
  return {
    medida,
    puntos: resultado.map((r) => {
      const v = valor(r);
      return v === null || referencia === null ? null : (v - referencia) * 100;
    }),
  };
}
