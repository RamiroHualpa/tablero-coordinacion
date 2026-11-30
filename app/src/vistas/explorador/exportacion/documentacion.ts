/**
 * Textos que acompañan a una exportación: el alcance de quien exporta en palabras, los filtros aplicados y
 * las notas sobre datos parciales. Solo cuentan comisiones dentro de lo que la persona ya ve (no revelan
 * nada de lo que queda fuera de su alcance) y nunca nombran alumnos ni docentes.
 */

import type { Catalogo } from '../../../datos/consultas';
import type { Rol } from '../../../datos/tipos';
import { formatearFechaHora } from '../../../ui';
import { campoDe } from '../fuentes/campos';
import { ETIQUETA_FUENTE } from '../fuentes/tipos';
import { PERIODO_ACTUAL, etiquetaDeMedida, textoExcluidos } from '../pivot/config';
import type { ConfigPivot, FiltrosGlobalesGuardados } from '../pivot/config';

export const TEXTO_ROL: Record<Rol, string> = {
  admin: 'Administración',
  coordinacion_carrera: 'Coordinación de carrera',
  coordinacion_materia: 'Coordinación de materia',
  tutor: 'Tutoría',
  lectura: 'Solo lectura',
};

/**
 * Alcance en palabras: una línea por dictado con las comisiones incluidas sobre las que la persona puede ver,
 * por ejemplo «Comisiones de PROG1 2026-2C: 3 de 12».
 */
export function describirAlcance(catalogo: Catalogo, comisionIds: ReadonlySet<string>): string[] {
  const lineas: { clave: string; materia: string; periodo: string; campus: string; incluidas: number; visibles: number }[] = [];
  for (const dictado of catalogo.dictados) {
    const materia = catalogo.materiaPorId.get(dictado.materia_id);
    const periodo = catalogo.periodoPorId.get(dictado.periodo_id);
    const campus = catalogo.campusPorId.get(dictado.campus_id);
    const comisiones = catalogo.comisionesDeDictado.get(dictado.id) ?? [];
    const incluidas = comisiones.filter((c) => comisionIds.has(c.id)).length;
    if (materia === undefined || periodo === undefined || incluidas === 0) continue;
    lineas.push({
      clave: dictado.id,
      materia: materia.codigo,
      periodo: periodo.codigo,
      campus: campus?.alias ?? '',
      incluidas,
      visibles: comisiones.length,
    });
  }
  const repetidos = new Set<string>();
  const vistos = new Set<string>();
  for (const l of lineas) {
    const clave = `${l.materia} ${l.periodo}`;
    if (vistos.has(clave)) repetidos.add(clave);
    vistos.add(clave);
  }
  return lineas
    .map((l) => {
      const sede = repetidos.has(`${l.materia} ${l.periodo}`) && l.campus !== '' ? ` (${l.campus})` : '';
      return `Comisiones de ${l.materia} ${l.periodo}${sede}: ${String(l.incluidas)} de ${String(l.visibles)}`;
    })
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
}

const ETIQUETA_GLOBAL: Record<string, string> = {
  carrera: 'Carrera',
  campus: 'Campus',
  periodo: 'Periodo',
  materia: 'Materia',
  tipo: 'Tipo de actividad',
};

/** Filtros globales con valores legibles; el filtro de docente no nombra a nadie. */
export function lineasDeGlobales(
  globales: FiltrosGlobalesGuardados & { comision?: readonly string[]; docente?: readonly string[] },
  catalogo: Catalogo | undefined,
  vigente: string | null,
): [string, string][] {
  const lineas: [string, string][] = [];
  for (const clave of ['carrera', 'campus', 'periodo', 'materia', 'tipo'] as const) {
    const valores = globales[clave];
    if (valores.length === 0) continue;
    const texto = valores.map((v) => (v === PERIODO_ACTUAL ? `periodo vigente${vigente === null ? '' : ` (${vigente})`}` : v)).join(', ');
    lineas.push([ETIQUETA_GLOBAL[clave] ?? clave, texto]);
  }
  if (globales.comision !== undefined && globales.comision.length > 0) {
    const nombres = globales.comision.map((id) => {
      const c = catalogo?.completaPorComisionId.get(id);
      return c === undefined ? 'comisión elegida' : `${c.materia.codigo} · ${c.comision.nombre}`;
    });
    lineas.push(['Comisión', nombres.join(', ')]);
  }
  if (globales.docente !== undefined && globales.docente.length > 0) {
    lineas.push(['Docente', `filtro por ${String(globales.docente.length)} docente(s) (no se exportan nombres)`]);
  }
  if (globales.desde !== null) lineas.push(['Desde', globales.desde]);
  if (globales.hasta !== null) lineas.push(['Hasta', globales.hasta]);
  return lineas;
}

function textoDeFiltro(f: ConfigPivot['filtros'][number], config: ConfigPivot, vigente: string | null): string {
  const nombre = campoDe(config.fuente, f.campo)?.etiqueta ?? f.campo;
  if (f.tipo === 'valores') {
    const valores = f.valores.map((v) => (v === PERIODO_ACTUAL ? `periodo vigente${vigente === null ? '' : ` (${vigente})`}` : v));
    return `${nombre}: ${valores.join(', ')}`;
  }
  const desde = f.desde === null ? '' : `desde ${String(f.desde)}`;
  const hasta = f.hasta === null ? '' : `hasta ${String(f.hasta)}`;
  return `${nombre}: ${[desde, hasta].filter((x) => x !== '').join(' ')}`;
}

export interface DatosDocumentacion {
  config: ConfigPivot;
  nombreVista: string;
  catalogo: Catalogo | undefined;
  globales: FiltrosGlobalesGuardados & { comision?: readonly string[]; docente?: readonly string[] };
  seleccion: Readonly<Record<string, readonly string[]>>;
  /** Comisiones que cumplen los filtros globales. */
  comisionIds: ReadonlySet<string>;
  /** Comisiones que aportaron filas a la fuente. */
  comisionesConDatos: ReadonlySet<string>;
  /** Último corte de cada dictado o comisión incluido (ISO). */
  cortes: readonly string[];
  desactualizadas: readonly { nombre: string; ultimoCorte: string | null }[];
  /** Los datos pueden estar incompletos (algún dictado quedó con la carga a medias). */
  cargaIncompleta: boolean;
  /** Valores descartados por nulos en cada medida. */
  excluidos: readonly { medida: string; campo: string; cantidad: number }[];
  rol: Rol;
  ahora: Date;
  vigente: string | null;
}

/** Hoja «Filtros»: fuente, filtros globales y de la tabla, selección aplicada, medidas y cortes. */
export function lineasDeFiltros(d: DatosDocumentacion): [string, string][] {
  const { config } = d;
  const lineas: [string, string][] = [
    ['Vista', d.nombreVista],
    ['Fuente', ETIQUETA_FUENTE[config.fuente]],
    ['Filas', config.filas.map((id) => campoDe(config.fuente, id)?.etiqueta ?? id).join(', ') || '—'],
    ['Columnas', config.columnas.map((id) => campoDe(config.fuente, id)?.etiqueta ?? id).join(', ') || '—'],
    ['Medidas', config.medidas.map((m) => etiquetaDeMedida(m, config.fuente)).join('; ')],
    ['', ''],
    ['Filtros globales', ''],
  ];
  const globales = lineasDeGlobales(d.globales, d.catalogo, d.vigente);
  lineas.push(...(globales.length === 0 ? ([['(ninguno)', '']] as [string, string][]) : globales));
  lineas.push(['', ''], ['Filtros de la tabla', '']);
  lineas.push(...(config.filtros.length === 0 ? ([['(ninguno)', '']] as [string, string][]) : config.filtros.map((f): [string, string] => [textoDeFiltro(f, config, d.vigente), ''])));
  lineas.push(['', ''], ['Selección aplicada', '']);
  const seleccion = Object.entries(d.seleccion).filter(([, v]) => v.length > 0);
  lineas.push(...(seleccion.length === 0 ? ([['(ninguna)', '']] as [string, string][]) : seleccion.map(([dim, v]): [string, string] => [campoDe(config.fuente, dim)?.etiqueta ?? dim, v.join(', ')])));
  lineas.push(['', ''], ['Exportado el', formatearFechaHora(d.ahora)]);
  lineas.push(['Cortes de datos incluidos', d.cortes.length === 0 ? '—' : d.cortes.map((c) => formatearFechaHora(c)).join('; ')]);
  return lineas;
}

/** Hoja «Notas»: alcance, comisiones sin datos o desactualizadas, valores descartados y avisos. */
export function lineasDeNotas(d: DatosDocumentacion): [string, string][] {
  const lineas: [string, string][] = [['Alcance de quien exporta', TEXTO_ROL[d.rol]]];
  if (d.catalogo !== undefined) {
    const alcance = describirAlcance(d.catalogo, d.comisionIds);
    lineas.push(...(alcance.length === 0 ? ([['(sin comisiones)', '']] as [string, string][]) : alcance.map((a): [string, string] => [a, ''])));
    const sinDatos = [...d.comisionIds]
      .filter((id) => !d.comisionesConDatos.has(id))
      .map((id) => d.catalogo?.completaPorComisionId.get(id))
      .flatMap((c) => (c === undefined ? [] : [`${c.materia.codigo} · ${c.comision.nombre}`]))
      .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    if (sinDatos.length > 0) lineas.push(['Comisiones sin datos en esta fuente (excluidas)', sinDatos.join('; ')]);
  }
  if (d.desactualizadas.length > 0) {
    lineas.push([
      'Comisiones con datos desactualizados (incluidas)',
      d.desactualizadas.map((x) => `${x.nombre} (último corte: ${x.ultimoCorte === null ? 'sin datos' : formatearFechaHora(x.ultimoCorte)})`).join('; '),
    ]);
  }
  for (const e of d.excluidos) {
    if (e.cantidad > 0) lineas.push([`Filas descartadas por nulos · ${e.medida}`, `${textoExcluidos(e.cantidad, e.campo)} del cálculo`]);
  }
  if (d.cargaIncompleta) lineas.push(['Aviso', 'La carga de algún dictado quedó incompleta: los números pueden estar incompletos.']);
  lineas.push(['Datos personales', 'Esta tabla no contiene nombres ni identificadores de alumnos o docentes.']);
  return lineas;
}

/** Pie de la imagen del gráfico: filtros activos y fecha del corte. */
export function pieDeGrafico(d: Pick<DatosDocumentacion, 'config' | 'globales' | 'seleccion' | 'cortes' | 'catalogo' | 'vigente'>): string[] {
  const filtros = [
    ...lineasDeGlobales(d.globales, d.catalogo, d.vigente).map(([a, b]) => `${a}: ${b}`),
    ...d.config.filtros.map((f) => textoDeFiltro(f, d.config, d.vigente)),
    ...Object.entries(d.seleccion)
      .filter(([, v]) => v.length > 0)
      .map(([dim, v]) => `${campoDe(d.config.fuente, dim)?.etiqueta ?? dim}: ${v.join(', ')}`),
  ];
  const ultimo = [...d.cortes].sort().pop();
  return [
    `Filtros: ${filtros.length === 0 ? 'ninguno' : filtros.join(' · ')}`,
    `Datos al ${ultimo === undefined ? 'sin corte registrado' : formatearFechaHora(ultimo)}`,
  ];
}
