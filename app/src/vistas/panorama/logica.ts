/**
 * Cálculo puro del Panorama: KPI agregados, nivel de las medidas, serie semanal y celdas del mapa de calor.
 * Los indicadores vienen ya calculados por SQL (change 7): acá solo se suman recuentos (nunca se
 * promedian tasas) y se arman las estructuras que dibujan los componentes.
 */

import type { ComisionCompleta } from '../../datos/consultas';
import type { Alerta, IndicadorComision } from '../../datos/tipos';
import type { CeldaCalor, ItemEje } from '../../ui';
import { claveCelda, formatearPorcentaje } from '../../ui';
import { lunesDe, porNombre } from '../_lectura/fechas';

export type MedidaPanorama = 'desercion' | 'entregas';
export type NivelMedida = 'ok' | 'aviso' | 'critica';

export const ETIQUETA_MEDIDA: Record<MedidaPanorama, string> = {
  desercion: 'Deserción',
  entregas: 'Entregas al día',
};

const EPSILON = 1e-9;

export interface UmbralesMedida {
  aviso: number;
  critica: number;
}

export const UMBRALES_DESERCION: UmbralesMedida = { aviso: 0.1, critica: 0.15 };
/** Entregas bajas: por debajo del aviso es atención y por debajo de la crítica es crítico (`entrega_baja_*`). */
export const UMBRALES_ENTREGAS: UmbralesMedida = { aviso: 0.5, critica: 0.25 };
export const UMBRALES_CORRECCION_DIAS: UmbralesMedida = { aviso: 10, critica: 20 };

function numeroDe(valor: unknown, porDefecto: number): number {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : porDefecto;
}

/** Umbrales de deserción del dictado (`desercion_aviso`, `desercion_critica`), con los valores por defecto. */
export function umbralesDesercion(umbrales: Record<string, unknown>): UmbralesMedida {
  return {
    aviso: numeroDe(umbrales.desercion_aviso, UMBRALES_DESERCION.aviso),
    critica: numeroDe(umbrales.desercion_critica, UMBRALES_DESERCION.critica),
  };
}

/** Nivel de una tasa de deserción (fracción 0..1): desde el umbral crítico es crítica, desde el de aviso es aviso. */
export function nivelDesercion(tasa: number | null, umbrales: UmbralesMedida = UMBRALES_DESERCION): NivelMedida | null {
  if (tasa === null) return null;
  if (tasa >= umbrales.critica - EPSILON) return 'critica';
  if (tasa >= umbrales.aviso - EPSILON) return 'aviso';
  return 'ok';
}

/** Nivel de una proporción de entregas al día (fracción 0..1). */
export function nivelEntregas(proporcion: number | null, umbrales: UmbralesMedida = UMBRALES_ENTREGAS): NivelMedida | null {
  if (proporcion === null) return null;
  if (proporcion < umbrales.critica - EPSILON) return 'critica';
  if (proporcion < umbrales.aviso - EPSILON) return 'aviso';
  return 'ok';
}

export function nivelCorreccion(dias: number | null): NivelMedida | null {
  if (dias === null) return null;
  if (dias > UMBRALES_CORRECCION_DIAS.critica) return 'critica';
  if (dias > UMBRALES_CORRECCION_DIAS.aviso) return 'aviso';
  return 'ok';
}

export interface ResumenKpis {
  /** Comisiones que aportan un indicador. */
  conDatos: number;
  matriculados: number;
  activos: number;
  enRiesgo: number;
  inactivos: number;
  bajas: number;
  baseInicial: number;
  desertores: number;
  /** `null` sin base de deserción (no es 0 %). */
  tasaDesercion: number | null;
  entregasEsperadas: number;
  entregasHechas: number;
  /** `null` sin entregas esperadas. */
  entregasAlDia: number | null;
  correccionPendiente: number;
  esperaMaxDias: number | null;
  /** Alguna comisión mide la deserción «desde la primera carga» (se empezó a cargar con el periodo en curso). */
  baseTardia: boolean;
}

/** Suma los recuentos de los indicadores y calcula las tasas sobre las sumas (nunca promedia tasas). */
export function resumirIndicadores(filas: readonly IndicadorComision[]): ResumenKpis {
  const r: ResumenKpis = {
    conDatos: filas.length,
    matriculados: 0,
    activos: 0,
    enRiesgo: 0,
    inactivos: 0,
    bajas: 0,
    baseInicial: 0,
    desertores: 0,
    tasaDesercion: null,
    entregasEsperadas: 0,
    entregasHechas: 0,
    entregasAlDia: null,
    correccionPendiente: 0,
    esperaMaxDias: null,
    baseTardia: false,
  };
  for (const f of filas) {
    r.matriculados += f.matriculados;
    r.activos += f.activos;
    r.enRiesgo += f.en_riesgo;
    r.inactivos += f.inactivos;
    r.bajas += f.bajas;
    if (f.base_inicial !== null && f.base_inicial > 0 && f.desertores !== null) {
      r.baseInicial += f.base_inicial;
      r.desertores += f.desertores;
    }
    if (f.entregas_esperadas !== null && f.entregas_esperadas > 0 && f.entregas_hechas !== null) {
      r.entregasEsperadas += f.entregas_esperadas;
      r.entregasHechas += f.entregas_hechas;
    }
    if (f.base_tardia === true) r.baseTardia = true;
    r.correccionPendiente += f.correccion_pendiente ?? 0;
    if (f.espera_max_dias !== null) r.esperaMaxDias = Math.max(r.esperaMaxDias ?? 0, f.espera_max_dias);
  }
  r.tasaDesercion = r.baseInicial > 0 ? r.desertores / r.baseInicial : null;
  r.entregasAlDia = r.entregasEsperadas > 0 ? r.entregasHechas / r.entregasEsperadas : null;
  return r;
}

export interface PuntoSemanal {
  /** Lunes de la semana (`AAAA-MM-DD`). */
  semana: string;
  /** Porcentaje 0..100 con un decimal; `null` sin datos esa semana. */
  valor: number | null;
  /** Comisiones que aportan a la semana. */
  comisiones: number;
}

function porcentajeDe(resumen: ResumenKpis, medida: MedidaPanorama): number | null {
  const fraccion = medida === 'desercion' ? resumen.tasaDesercion : resumen.entregasAlDia;
  return fraccion === null ? null : Math.round(fraccion * 1000) / 10;
}

/**
 * Serie semanal de la medida: para cada semana, el último indicador de cada comisión hasta esa semana
 * (si una comisión no cargó esa semana, se arrastra el anterior), sumando recuentos.
 */
export function serieSemanal(serie: readonly IndicadorComision[], medida: MedidaPanorama): PuntoSemanal[] {
  if (serie.length === 0) return [];
  const semanas = [...new Set(serie.map((f) => lunesDe(f.fecha)))].sort();
  const porComision = new Map<string, IndicadorComision[]>();
  for (const f of [...serie].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0))) {
    const lista = porComision.get(f.comision_id) ?? [];
    lista.push(f);
    porComision.set(f.comision_id, lista);
  }
  return semanas.map((semana) => {
    const vigentes: IndicadorComision[] = [];
    for (const filas of porComision.values()) {
      let ultima: IndicadorComision | undefined;
      for (const f of filas) {
        if (lunesDe(f.fecha) <= semana) ultima = f;
      }
      if (ultima !== undefined) vigentes.push(ultima);
    }
    return { semana, valor: porcentajeDe(resumirIndicadores(vigentes), medida), comisiones: vigentes.length };
  });
}

export interface MapaPanorama {
  filas: ItemEje[];
  columnas: ItemEje[];
  celdas: Record<string, CeldaCalor>;
  /** `claveCelda(filaId, columnaId)` → id de la comisión de esa celda. */
  comisionDeCelda: Map<string, string>;
  /** Id de la fila (dictado) y de la columna (nombre) de cada comisión, para resaltar la selección. */
  posicionDeComision: Map<string, { fila: string; columna: string }>;
}

function etiquetaDeFila(c: ComisionCompleta, repetida: boolean): string {
  const base = `${c.materia.codigo} · ${c.materia.nombre}`;
  return repetida ? `${base} (${c.periodo.codigo}, ${c.campus.alias})` : base;
}

/**
 * Mapa materia × comisión de la medida elegida. Las filas son dictados (una materia en dos periodos o
 * sedes ocupa dos filas) y las columnas, los nombres de comisión. Una comisión sin indicador queda con
 * `valor: null` («sin datos»), nunca en 0 %.
 */
export function construirMapa(
  comisiones: readonly ComisionCompleta[],
  ultimos: ReadonlyMap<string, IndicadorComision>,
  medida: MedidaPanorama,
): MapaPanorama {
  const dictadosDeMateria = new Map<string, Set<string>>();
  for (const c of comisiones) {
    const dictados = dictadosDeMateria.get(c.materia.id) ?? new Set<string>();
    dictados.add(c.dictado.id);
    dictadosDeMateria.set(c.materia.id, dictados);
  }
  const ordenadas = [...comisiones].sort(
    (a, b) =>
      porNombre(a.materia.codigo, b.materia.codigo) ||
      porNombre(a.periodo.codigo, b.periodo.codigo) ||
      porNombre(a.campus.alias, b.campus.alias) ||
      porNombre(a.comision.nombre, b.comision.nombre),
  );
  const filas = new Map<string, ItemEje>();
  const columnas = new Map<string, ItemEje>();
  const celdas: Record<string, CeldaCalor> = {};
  const comisionDeCelda = new Map<string, string>();
  const posicionDeComision = new Map<string, { fila: string; columna: string }>();

  for (const c of ordenadas) {
    const filaId = c.dictado.id;
    const columnaId = c.comision.nombre;
    if (!filas.has(filaId)) {
      filas.set(filaId, { id: filaId, etiqueta: etiquetaDeFila(c, (dictadosDeMateria.get(c.materia.id)?.size ?? 0) > 1) });
    }
    if (!columnas.has(columnaId)) columnas.set(columnaId, { id: columnaId, etiqueta: columnaId });
    const clave = claveCelda(filaId, columnaId);
    comisionDeCelda.set(clave, c.comision.id);
    posicionDeComision.set(c.comision.id, { fila: filaId, columna: columnaId });

    const indicador = ultimos.get(c.comision.id);
    const fraccion =
      indicador === undefined ? null : medida === 'desercion' ? indicador.tasa_desercion : indicador.entregas_al_dia;
    if (fraccion === null) {
      celdas[clave] = { valor: null };
      continue;
    }
    const nivel =
      medida === 'desercion' ? nivelDesercion(fraccion, umbralesDesercion(c.dictado.umbrales)) : nivelEntregas(fraccion);
    celdas[clave] = {
      valor: fraccion * 100,
      texto: formatearPorcentaje(fraccion),
      ...(nivel === null ? {} : { nivel }),
    };
  }
  return {
    filas: [...filas.values()],
    columnas: [...columnas.values()].sort((a, b) => porNombre(a.etiqueta, b.etiqueta)),
    celdas,
    comisionDeCelda,
    posicionDeComision,
  };
}

/** Texto del tipo de alerta. */
export function etiquetaTipoAlerta(tipo: string): string {
  switch (tipo) {
    case 'desercion':
      return 'Deserción';
    case 'sin_datos_frescos':
      return 'Sin datos recientes';
    case 'correccion_demorada':
      return 'Corrección demorada';
    case 'entrega_baja':
      return 'Entregas bajas';
    case 'saturacion':
      return 'Saturación';
    default:
      return tipo.replace(/_/g, ' ');
  }
}

/** Valor o umbral de una alerta con su unidad: proporciones en porcentaje y plazos en días. */
export function textoMedidaAlerta(tipo: string, valor: number | null): string {
  if (valor === null) return '—';
  if (tipo === 'sin_datos_frescos' || tipo === 'correccion_demorada') {
    const dias = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(valor);
    return `${dias} ${valor === 1 ? 'día' : 'días'}`;
  }
  return formatearPorcentaje(valor);
}

/** Alertas de las comisiones seleccionadas: solo las del ámbito comisión de esas comisiones. */
export function alertasDeSeleccion(alertas: readonly Alerta[], comisiones: readonly string[]): Alerta[] {
  if (comisiones.length === 0) return [...alertas];
  return alertas.filter((a) => a.ambito === 'comision' && comisiones.includes(a.ambito_id));
}
