/**
 * Estimación de las tasas de ritmo (`a_tiempo`, `tardia`, `aprobacion`) por comisión y estado del
 * alumno, con respaldo a la comisión y al dictado cuando un segmento tiene pocas observaciones.
 * Las tasas son frecuencias observadas en los TP vencidos dentro de la ventana de ritmo.
 */

import { lunesDe, sumarDias } from '../../_lectura/fechas';
import { MINIMO_DE_OBSERVACIONES } from './tipos';
import type { DictadoPreparado, FilaSupuesto, RitmoManual, SegmentoAlumno, Supuestos, Tasa, Tasas, Ventana } from './tipos';

interface Acumulado {
  /** Pares (alumno, TP) observados y los entregados a tiempo. */
  nA: number;
  sA: number;
  /** Pares que no llegaron a tiempo y los que igual se entregaron después. */
  nT: number;
  sT: number;
  /** Entregas corregidas y las aprobadas. */
  nP: number;
  sP: number;
}

const nuevo = (): Acumulado => ({ nA: 0, sA: 0, nT: 0, sT: 0, nP: 0, sP: 0 });

function sumar(destino: Acumulado, e: { aTiempo: boolean | null; estado: string }): void {
  destino.nA += 1;
  if (e.aTiempo === true) destino.sA += 1;
  else {
    destino.nT += 1;
    if (e.aTiempo === false) destino.sT += 1;
  }
  if (e.estado === 'aprobada') {
    destino.nP += 1;
    destino.sP += 1;
  } else if (e.estado === 'desaprobada') destino.nP += 1;
}

/** Función que, dado un `Acumulado`, devuelve éxitos y observaciones de una tasa. */
type Selector = (a: Acumulado) => readonly [number, number];
const A_TIEMPO: Selector = (a) => [a.sA, a.nA];
const TARDIA: Selector = (a) => [a.sT, a.nT];
const APROBACION: Selector = (a) => [a.sP, a.nP];

function resolver(selector: Selector, seg: Acumulado | undefined, com: Acumulado | undefined, dic: Acumulado): Tasa {
  for (const [nivel, acumulado] of [
    ['segmento', seg],
    ['comision', com],
  ] as const) {
    if (acumulado === undefined) continue;
    const [exitos, n] = selector(acumulado);
    if (n >= MINIMO_DE_OBSERVACIONES) return { valor: exitos / n, fuente: nivel, observaciones: n };
  }
  const [exitos, n] = selector(dic);
  return n > 0 ? { valor: exitos / n, fuente: 'dictado', observaciones: n } : { valor: null, fuente: 'sin_datos', observaciones: 0 };
}

/** Tasas que se aplican a una comisión y un segmento de alumnos. */
export interface ModeloDeTasas {
  para: (comision: number, segmento: SegmentoAlumno) => Tasas;
  dictado: Tasas;
}

function modeloDesde(prep: DictadoPreparado, indices: readonly number[]): ModeloDeTasas {
  const porSegmento = new Map<string, Acumulado>();
  const porComision = new Map<number, Acumulado>();
  const dictado = nuevo();
  for (const alumno of prep.alumnos) {
    const claveSeg = `${String(alumno.comision)}|${alumno.segmento}`;
    const seg = porSegmento.get(claveSeg) ?? nuevo();
    const com = porComision.get(alumno.comision) ?? nuevo();
    for (const i of indices) {
      const obs = { aTiempo: alumno.aTiempo[i] ?? null, estado: alumno.estados[i] ?? 'sin_entrega' };
      sumar(seg, obs);
      sumar(com, obs);
      sumar(dictado, obs);
    }
    porSegmento.set(claveSeg, seg);
    porComision.set(alumno.comision, com);
  }
  const cache = new Map<string, Tasas>();
  const tasasDe = (seg: Acumulado | undefined, com: Acumulado | undefined): Tasas => ({
    aTiempo: resolver(A_TIEMPO, seg, com, dictado),
    tardia: resolver(TARDIA, seg, com, dictado),
    aprobacion: resolver(APROBACION, seg, com, dictado),
  });
  return {
    dictado: tasasDe(undefined, undefined),
    para: (comision, segmento) => {
      const clave = `${String(comision)}|${segmento}`;
      let tasas = cache.get(clave);
      if (tasas === undefined) {
        tasas = tasasDe(porSegmento.get(clave), porComision.get(comision));
        cache.set(clave, tasas);
      }
      return tasas;
    },
  };
}

function modeloManual(manual: RitmoManual): ModeloDeTasas {
  const fija = (valor: number): Tasa => ({ valor, fuente: 'manual', observaciones: 0 });
  const tasas: Tasas = { aTiempo: fija(manual.aTiempo), tardia: fija(manual.tardia), aprobacion: fija(manual.aprobacion) };
  return { dictado: tasas, para: () => tasas };
}

export interface Estimacion {
  supuestos: Supuestos;
  central: ModeloDeTasas | null;
  /** Modelos con la peor y la mejor semana de la ventana (`null` si no hay rango). */
  peor: ModeloDeTasas | null;
  mejor: ModeloDeTasas | null;
}

const DIAS_DE_VENTANA: Record<'4s' | '2s', number> = { '4s': 28, '2s': 14 };
const NOMBRE_VENTANA: Record<Ventana, string> = {
  '4s': 'las últimas 4 semanas',
  '2s': 'las últimas 2 semanas',
  todo: 'todo el periodo',
  manual: 'valores manuales',
};

function puntaje(m: ModeloDeTasas): number {
  const { aTiempo, aprobacion } = m.dictado;
  return (aTiempo.valor ?? 0) * (aprobacion.valor ?? 0);
}

/**
 * Estima las tasas del dictado. `todo` y las ventanas en semanas usan los TP vencidos hasta el corte;
 * si la ventana no tiene vencimientos se usa «todo el periodo», y si tampoco hay, no hay proyección.
 */
export function estimarTasas(prep: DictadoPreparado, ventana: Ventana, manual: RitmoManual): Estimacion {
  const filasVacias: FilaSupuesto[] = [];
  const base = (extra: Partial<Supuestos>, tasas: Tasas): Supuestos => ({
    ventanaPedida: ventana,
    ventanaUsada: 'ninguna',
    aviso: null,
    actividadesVentana: 0,
    semanas: 0,
    hayRango: false,
    dictado: tasas,
    filas: filasVacias,
    ...extra,
  });

  if (ventana === 'manual') {
    const modelo = modeloManual(manual);
    return {
      supuestos: base({ ventanaUsada: 'manual', filas: filasDeSupuestos(prep, modelo) }, modelo.dictado),
      central: modelo,
      peor: null,
      mejor: null,
    };
  }

  const sinDatos = (aviso: string): Estimacion => {
    const vacia: Tasa = { valor: null, fuente: 'sin_datos', observaciones: 0 };
    return { supuestos: base({ aviso }, { aTiempo: vacia, tardia: vacia, aprobacion: vacia }), central: null, peor: null, mejor: null };
  };
  if (prep.corte === null || prep.corteDia === null) return sinDatos('El dictado no tiene datos: no se puede estimar el ritmo.');

  const corteMs = new Date(prep.corte).getTime();
  const vencidos = prep.actividades
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => a.tipo === 'tp' && a.vence !== null && a.dia !== null && new Date(a.vence).getTime() <= corteMs);

  const dentro = (dias: number): typeof vencidos => {
    const desde = sumarDias(prep.corteDia ?? '', -dias);
    return vencidos.filter(({ a }) => (a.dia ?? '') > desde);
  };
  let usada: Ventana = ventana;
  let elegidos = ventana === 'todo' ? vencidos : dentro(DIAS_DE_VENTANA[ventana]);
  let aviso: string | null = null;
  if (elegidos.length === 0 && ventana !== 'todo') {
    elegidos = vencidos;
    usada = 'todo';
    aviso =
      vencidos.length > 0
        ? `No venció ningún TP en ${NOMBRE_VENTANA[ventana]}: se usa todo el periodo.`
        : null;
  }
  if (elegidos.length === 0) return sinDatos('Todavía no venció ningún TP: no hay ritmo observado. Se muestra solo el estado de hoy.');

  const indices = elegidos.map(({ i }) => i);
  const central = modeloDesde(prep, indices);

  // Peor y mejor semana: una semana es el lunes del vencimiento de cada TP.
  const semanas = new Map<string, number[]>();
  for (const { a, i } of elegidos) {
    const lunes = lunesDe(a.dia ?? '');
    semanas.set(lunes, [...(semanas.get(lunes) ?? []), i]);
  }
  let peor: ModeloDeTasas | null = null;
  let mejor: ModeloDeTasas | null = null;
  if (semanas.size >= 2) {
    for (const idx of semanas.values()) {
      const m = modeloDesde(prep, idx);
      // Una semana sin correcciones usa la aprobación del conjunto para no sesgar el puntaje.
      const m2: ModeloDeTasas =
        m.dictado.aprobacion.valor === null ? { ...m, dictado: { ...m.dictado, aprobacion: central.dictado.aprobacion } } : m;
      if (peor === null || puntaje(m2) < puntaje(peor)) peor = m2;
      if (mejor === null || puntaje(m2) > puntaje(mejor)) mejor = m2;
    }
  }

  return {
    supuestos: base(
      {
        ventanaUsada: usada,
        aviso,
        actividadesVentana: elegidos.length,
        semanas: semanas.size,
        hayRango: peor !== null && mejor !== null,
        filas: filasDeSupuestos(prep, central),
      },
      central.dictado,
    ),
    central,
    peor,
    mejor,
  };
}

function filasDeSupuestos(prep: DictadoPreparado, modelo: ModeloDeTasas): FilaSupuesto[] {
  const conteo = new Map<string, number>();
  for (const a of prep.alumnos) {
    const clave = `${String(a.comision)}|${a.segmento}`;
    conteo.set(clave, (conteo.get(clave) ?? 0) + 1);
  }
  const orden: SegmentoAlumno[] = ['activo', 'en_riesgo', 'inactivo', 'otro'];
  const filas: FilaSupuesto[] = [];
  prep.comisiones.forEach((c, i) => {
    for (const segmento of orden) {
      const alumnos = conteo.get(`${String(i)}|${segmento}`);
      if (alumnos === undefined) continue;
      filas.push({ comisionId: c.id, comision: c.nombre, segmento, alumnos, tasas: modelo.para(i, segmento) });
    }
  });
  return filas;
}
