/**
 * Resolución de los filtros globales contra el catálogo: valida valores, calcula las comisiones que
 * cumplen y las opciones en cascada. Es una función pura (sin React) para poder probarla sola.
 */

import type { Catalogo, ComisionCompleta } from '../datos/consultas/catalogo';
import { TIPOS_DE_ACTIVIDAD } from '../reglas';
import { CLAVES_MULTIPLES, FILTROS_VACIOS } from './tipos';
import type {
  ClaveFiltro,
  ClaveMultiple,
  FiltroDescartado,
  OpcionesFiltros,
  ValoresFiltros,
} from './tipos';

export const ETIQUETA_TIPO: Record<string, string> = {
  tp: 'Trabajo práctico',
  parcial: 'Parcial',
  recuperatorio: 'Recuperatorio',
  tpi: 'TPI',
  cierre_unidad: 'Cierre de unidad',
  cuestionario: 'Cuestionario',
  otro: 'Otro',
};

export const ETIQUETA_FILTRO: Record<ClaveFiltro, string> = {
  carrera: 'Carrera',
  campus: 'Campus',
  periodo: 'Periodo',
  materia: 'Materia',
  comision: 'Comisión',
  docente: 'Docente',
  tipo: 'Tipo de actividad',
  desde: 'Desde',
  hasta: 'Hasta',
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export interface FiltrosResueltos {
  valores: ValoresFiltros;
  descartados: FiltroDescartado[];
  opciones: OpcionesFiltros;
  comisionIds: Set<string>;
  dictadoIds: Set<string>;
  carreraIds: Set<string>;
  hayFiltros: boolean;
  /** `false` mientras el catálogo no está cargado: no se validan ni se descartan valores. */
  listo: boolean;
}

function coincide(c: ComisionCompleta, clave: ClaveMultiple, valores: readonly string[]): boolean {
  if (valores.length === 0) return true;
  switch (clave) {
    case 'carrera':
      return valores.includes(c.carrera.codigo);
    case 'campus':
      return valores.includes(c.campus.alias);
    case 'periodo':
      return valores.includes(c.periodo.codigo);
    case 'materia':
      return valores.includes(c.materia.codigo);
    case 'comision':
      return valores.includes(c.comision.id);
    case 'docente':
      return c.docentes.some((d) => valores.includes(String(d.moodle_user_id)));
    case 'tipo':
      return true;
  }
}

function cumple(c: ComisionCompleta, valores: ValoresFiltros, salvo?: ClaveMultiple): boolean {
  return CLAVES_MULTIPLES.every((clave) => clave === salvo || coincide(c, clave, valores[clave]));
}

function opcionesDe(completas: readonly ComisionCompleta[], clave: ClaveMultiple): { valor: string; etiqueta: string }[] {
  const mapa = new Map<string, string>();
  if (clave === 'tipo') {
    for (const tipo of TIPOS_DE_ACTIVIDAD) mapa.set(tipo, ETIQUETA_TIPO[tipo] ?? tipo);
  }
  for (const c of completas) {
    switch (clave) {
      case 'carrera':
        mapa.set(c.carrera.codigo, `${c.carrera.codigo} · ${c.carrera.nombre}`);
        break;
      case 'campus':
        mapa.set(c.campus.alias, c.campus.sede);
        break;
      case 'periodo':
        mapa.set(c.periodo.codigo, c.periodo.nombre);
        break;
      case 'materia':
        mapa.set(c.materia.codigo, `${c.materia.codigo} · ${c.materia.nombre}`);
        break;
      case 'comision':
        mapa.set(c.comision.id, `${c.materia.codigo} · ${c.comision.nombre} (${c.campus.sede})`);
        break;
      case 'docente':
        for (const d of c.docentes) mapa.set(String(d.moodle_user_id), d.nombre);
        break;
      case 'tipo':
        break;
    }
  }
  return [...mapa.entries()]
    .map(([valor, etiqueta]) => ({ valor, etiqueta }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es', { numeric: true }));
}

/** Valores válidos del catálogo para cada filtro (para descartar lo que la URL trae de más). */
function validosDe(catalogo: Catalogo): Record<ClaveMultiple, Set<string>> {
  return {
    carrera: new Set(catalogo.carreras.map((c) => c.codigo)),
    campus: new Set(catalogo.campus.map((c) => c.alias)),
    periodo: new Set(catalogo.periodos.map((p) => p.codigo)),
    materia: new Set(catalogo.materias.map((m) => m.codigo)),
    comision: new Set(catalogo.comisiones.map((c) => c.id)),
    docente: new Set(catalogo.docentes.map((d) => String(d.moodle_user_id))),
    tipo: new Set<string>(TIPOS_DE_ACTIVIDAD),
  };
}

/**
 * Resuelve los valores crudos de la URL contra el catálogo y el alcance: ignora los valores que no
 * existen (y los informa en `descartados`), calcula las comisiones que cumplen todos los filtros y las
 * opciones de cada filtro según los demás (en cascada).
 */
export function resolverFiltros(catalogo: Catalogo | undefined, crudos: ValoresFiltros): FiltrosResueltos {
  const descartados: FiltroDescartado[] = [];
  const fechaValida = (valor: string | null, clave: 'desde' | 'hasta'): string | null => {
    if (valor === null) return null;
    if (FECHA.test(valor) && !Number.isNaN(new Date(`${valor}T00:00:00Z`).getTime())) return valor;
    descartados.push({ clave, valor });
    return null;
  };

  if (catalogo === undefined) {
    return {
      valores: { ...crudos },
      descartados: [],
      opciones: { carrera: [], campus: [], periodo: [], materia: [], comision: [], docente: [], tipo: [] },
      comisionIds: new Set(),
      dictadoIds: new Set(),
      carreraIds: new Set(),
      hayFiltros: false,
      listo: false,
    };
  }

  const validos = validosDe(catalogo);
  const valores: ValoresFiltros = { ...FILTROS_VACIOS };
  for (const clave of CLAVES_MULTIPLES) {
    valores[clave] = crudos[clave].filter((v) => {
      const bueno = validos[clave].has(v);
      if (!bueno) descartados.push({ clave, valor: v });
      return bueno;
    });
  }
  valores.desde = fechaValida(crudos.desde, 'desde');
  valores.hasta = fechaValida(crudos.hasta, 'hasta');

  const completas = catalogo.comisionesCompletas;
  const dentro = completas.filter((c) => cumple(c, valores));
  const opciones = Object.fromEntries(
    CLAVES_MULTIPLES.map((clave) => [
      clave,
      opcionesDe(
        completas.filter((c) => cumple(c, valores, clave)),
        clave,
      ),
    ]),
  ) as OpcionesFiltros;

  return {
    valores,
    descartados,
    opciones,
    comisionIds: new Set(dentro.map((c) => c.comision.id)),
    dictadoIds: new Set(dentro.map((c) => c.dictado.id)),
    carreraIds: new Set(dentro.map((c) => c.carrera.id)),
    hayFiltros: CLAVES_MULTIPLES.some((clave) => clave !== 'tipo' && valores[clave].length > 0),
    listo: true,
  };
}
