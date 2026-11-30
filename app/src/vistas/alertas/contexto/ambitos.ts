/**
 * Ámbitos (carrera, dictado, comisión): nombres legibles, herencia entre ellos y los que ofrece el selector
 * de alta de una decisión. Todo es puro y se prueba con el catálogo del seed.
 */

import type { Catalogo } from '../../../datos/consultas/catalogo';
import type { Alcance, AmbitoAlerta, Rol } from '../../../datos/tipos';

export interface OpcionAmbito {
  ambito: AmbitoAlerta;
  id: string;
  etiqueta: string;
}

export const claveAmbito = (ambito: AmbitoAlerta, id: string): string => `${ambito}:${id}`;

export function nombreDictado(catalogo: Catalogo, dictadoId: string): string {
  const dictado = catalogo.dictadoPorId.get(dictadoId);
  const materia = dictado === undefined ? undefined : catalogo.materiaPorId.get(dictado.materia_id);
  if (dictado === undefined || materia === undefined) return 'Materia';
  const periodo = catalogo.periodoPorId.get(dictado.periodo_id);
  const campus = catalogo.campusPorId.get(dictado.campus_id);
  const detalle = [periodo?.codigo, campus?.alias].filter((p): p is string => p !== undefined).join(', ');
  return detalle === '' ? materia.codigo : `${materia.codigo} (${detalle})`;
}

/** Nombre legible de un ámbito: `PROG1 · Comisión 1`, `PROG1 (2026-2C, sede-a)` o el nombre de la carrera. */
export function nombreDeAmbito(ambito: AmbitoAlerta, id: string, catalogo: Catalogo): string {
  if (ambito === 'comision') {
    const c = catalogo.completaPorComisionId.get(id);
    return c === undefined ? 'Comisión' : `${c.materia.codigo} · ${c.comision.nombre}`;
  }
  if (ambito === 'dictado') return `${nombreDictado(catalogo, id)} · todas las comisiones`;
  return catalogo.carreraPorId.get(id)?.nombre ?? 'Carrera';
}

/** Nombre con artículo para los textos de explicación: `la comisión PROG1 · Comisión 1`. */
export function ambitoConArticulo(ambito: AmbitoAlerta, id: string, catalogo: Catalogo): string {
  if (ambito === 'carrera') return `la carrera ${nombreDeAmbito(ambito, id, catalogo)}`;
  if (ambito === 'dictado') return `la materia ${nombreDictado(catalogo, id)} (todas sus comisiones)`;
  return `la comisión ${nombreDeAmbito(ambito, id, catalogo)}`;
}

/** Etiqueta con el tipo de ámbito: `Carrera: …`, `Materia: …`, `Comisión: …`. */
export function etiquetaDeAmbito(ambito: AmbitoAlerta, id: string, catalogo: Catalogo): string {
  const nombre = nombreDeAmbito(ambito, id, catalogo);
  if (ambito === 'carrera') return `Carrera: ${nombre}`;
  if (ambito === 'dictado') return `Materia: ${nombreDictado(catalogo, id)}`;
  return `Comisión: ${nombre}`;
}

function carreraDeDictado(catalogo: Catalogo, dictadoId: string): string | undefined {
  const dictado = catalogo.dictadoPorId.get(dictadoId);
  return dictado === undefined ? undefined : catalogo.materiaPorId.get(dictado.materia_id)?.carrera_id;
}

/**
 * Ámbitos relacionados con uno: él mismo, sus ancestros y sus descendientes. La línea de tiempo de un
 * dictado incluye así las entradas de sus comisiones y de su carrera; la de una comisión, las de su dictado
 * y su carrera.
 */
export function ambitosRelacionados(ambito: AmbitoAlerta, id: string, catalogo: Catalogo): Set<string> {
  const claves = new Set<string>([claveAmbito(ambito, id)]);
  const agregarDictado = (dictadoId: string): void => {
    claves.add(claveAmbito('dictado', dictadoId));
    for (const c of catalogo.comisionesDeDictado.get(dictadoId) ?? []) claves.add(claveAmbito('comision', c.id));
  };
  if (ambito === 'comision') {
    const comision = catalogo.comisionPorId.get(id);
    if (comision !== undefined) {
      claves.add(claveAmbito('dictado', comision.dictado_id));
      const carrera = carreraDeDictado(catalogo, comision.dictado_id);
      if (carrera !== undefined) claves.add(claveAmbito('carrera', carrera));
    }
  } else if (ambito === 'dictado') {
    agregarDictado(id);
    const carrera = carreraDeDictado(catalogo, id);
    if (carrera !== undefined) claves.add(claveAmbito('carrera', carrera));
  } else {
    for (const d of catalogo.dictados) {
      if (carreraDeDictado(catalogo, d.id) === id) agregarDictado(d.id);
    }
  }
  return claves;
}

/** Ids que dejan pasar los filtros globales (`useFiltros`): comisiones, dictados y carreras. */
export interface IdsDeFiltros {
  comisionIds: ReadonlySet<string>;
  dictadoIds: ReadonlySet<string>;
  carreraIds: ReadonlySet<string>;
}

/** ¿Cae el ámbito dentro de lo que dejan pasar los filtros globales? */
export function dentroDeFiltros(ambito: AmbitoAlerta, id: string, filtros: IdsDeFiltros): boolean {
  if (ambito === 'comision') return filtros.comisionIds.has(id);
  if (ambito === 'dictado') return filtros.dictadoIds.has(id);
  return filtros.carreraIds.has(id);
}

/**
 * Ámbitos sobre los que puede escribir una persona: los de su alcance y todo lo que cuelga de ellos
 * (el administrador, todo). Es la lista del selector de alta; la política RLS vuelve a verificarlo.
 */
export function ambitosDelAlcance(catalogo: Catalogo, alcances: readonly Alcance[], rol: Rol): OpcionAmbito[] {
  const carreras = new Set<string>();
  const dictados = new Set<string>();
  const comisiones = new Set<string>();
  if (rol === 'admin') {
    for (const c of catalogo.carreras) carreras.add(c.id);
  }
  for (const a of alcances) {
    if (a.tipo === 'carrera') carreras.add(a.ref_id);
    else if (a.tipo === 'dictado') dictados.add(a.ref_id);
    else comisiones.add(a.ref_id);
  }
  for (const d of catalogo.dictados) {
    const carrera = carreraDeDictado(catalogo, d.id);
    if (carrera !== undefined && carreras.has(carrera)) dictados.add(d.id);
  }
  for (const c of catalogo.comisiones) if (dictados.has(c.dictado_id)) comisiones.add(c.id);

  const opciones: OpcionAmbito[] = [];
  for (const carrera of catalogo.carreras) {
    if (carreras.has(carrera.id)) opciones.push({ ambito: 'carrera', id: carrera.id, etiqueta: etiquetaDeAmbito('carrera', carrera.id, catalogo) });
  }
  for (const dictado of catalogo.dictados) {
    if (dictados.has(dictado.id)) opciones.push({ ambito: 'dictado', id: dictado.id, etiqueta: etiquetaDeAmbito('dictado', dictado.id, catalogo) });
  }
  for (const comision of catalogo.comisiones) {
    if (comisiones.has(comision.id)) opciones.push({ ambito: 'comision', id: comision.id, etiqueta: etiquetaDeAmbito('comision', comision.id, catalogo) });
  }
  const porEtiqueta = (a: OpcionAmbito, b: OpcionAmbito): number => a.etiqueta.localeCompare(b.etiqueta, 'es', { numeric: true });
  const orden: Record<AmbitoAlerta, number> = { carrera: 0, dictado: 1, comision: 2 };
  return opciones.sort((a, b) => orden[a.ambito] - orden[b.ambito] || porEtiqueta(a, b));
}

/** Ids de las comisiones que abarca el ámbito (él mismo, las de un dictado o las de una carrera). */
export function comisionesDelAmbito(ambito: AmbitoAlerta, id: string, catalogo: Catalogo): string[] {
  if (ambito === 'comision') return [id];
  return catalogo.comisionesCompletas
    .filter((c) => (ambito === 'dictado' ? c.dictado.id === id : c.carrera.id === id))
    .map((c) => c.comision.id);
}
