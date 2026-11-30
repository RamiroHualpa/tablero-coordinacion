import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';

import { useCliente } from '../cliente';
import { leerTodo } from '../paginar';
import type {
  Campus,
  Carrera,
  Comision,
  Dictado,
  DocenteComision,
  Materia,
  Periodo,
} from '../tipos';
import { clavesConsulta } from './claves';

/** Una comisión con todo su contexto resuelto (dictado, materia, carrera, periodo, campus, docentes). */
export interface ComisionCompleta {
  comision: Comision;
  dictado: Dictado;
  materia: Materia;
  carrera: Carrera;
  periodo: Periodo;
  campus: Campus;
  docentes: DocenteComision[];
}

export interface Catalogo {
  carreras: Carrera[];
  campus: Campus[];
  periodos: Periodo[];
  materias: Materia[];
  dictados: Dictado[];
  comisiones: Comision[];
  docentes: DocenteComision[];
  carreraPorId: ReadonlyMap<string, Carrera>;
  campusPorId: ReadonlyMap<string, Campus>;
  periodoPorId: ReadonlyMap<string, Periodo>;
  materiaPorId: ReadonlyMap<string, Materia>;
  dictadoPorId: ReadonlyMap<string, Dictado>;
  comisionPorId: ReadonlyMap<string, Comision>;
  /** Comisiones del alcance con su contexto; es la base de los filtros globales. */
  comisionesCompletas: ComisionCompleta[];
  completaPorComisionId: ReadonlyMap<string, ComisionCompleta>;
  /** Comisiones de cada dictado, ordenadas por nombre. */
  comisionesDeDictado: ReadonlyMap<string, Comision[]>;
}

export interface FilasCatalogo {
  carreras: Carrera[];
  campus: Campus[];
  periodos: Periodo[];
  materias: Materia[];
  dictados: Dictado[];
  comisiones: Comision[];
  docentes: DocenteComision[];
}

const porNombre = (a: { nombre: string }, b: { nombre: string }): number =>
  a.nombre.localeCompare(b.nombre, 'es', { numeric: true });

/** Arma los índices del catálogo (función pura; la usan el hook y las pruebas). */
export function construirCatalogo(filas: FilasCatalogo): Catalogo {
  const indexar = <T extends { id: string }>(lista: readonly T[]): Map<string, T> =>
    new Map(lista.map((f) => [f.id, f]));
  const carreraPorId = indexar(filas.carreras);
  const campusPorId = indexar(filas.campus);
  const periodoPorId = indexar(filas.periodos);
  const materiaPorId = indexar(filas.materias);
  const dictadoPorId = indexar(filas.dictados);
  const comisionPorId = indexar(filas.comisiones);

  const docentesPorComision = new Map<string, DocenteComision[]>();
  for (const d of filas.docentes) {
    const lista = docentesPorComision.get(d.comision_id) ?? [];
    lista.push(d);
    docentesPorComision.set(d.comision_id, lista);
  }

  const comisionesDeDictado = new Map<string, Comision[]>();
  const completas: ComisionCompleta[] = [];
  for (const comision of [...filas.comisiones].sort(porNombre)) {
    const lista = comisionesDeDictado.get(comision.dictado_id) ?? [];
    lista.push(comision);
    comisionesDeDictado.set(comision.dictado_id, lista);

    const dictado = dictadoPorId.get(comision.dictado_id);
    const materia = dictado === undefined ? undefined : materiaPorId.get(dictado.materia_id);
    const carrera = materia === undefined ? undefined : carreraPorId.get(materia.carrera_id);
    const periodo = dictado === undefined ? undefined : periodoPorId.get(dictado.periodo_id);
    const campus = dictado === undefined ? undefined : campusPorId.get(dictado.campus_id);
    if (
      dictado === undefined ||
      materia === undefined ||
      carrera === undefined ||
      periodo === undefined ||
      campus === undefined
    ) {
      continue;
    }
    completas.push({
      comision,
      dictado,
      materia,
      carrera,
      periodo,
      campus,
      docentes: docentesPorComision.get(comision.id) ?? [],
    });
  }

  return {
    ...filas,
    carreraPorId,
    campusPorId,
    periodoPorId,
    materiaPorId,
    dictadoPorId,
    comisionPorId,
    comisionesCompletas: completas,
    completaPorComisionId: new Map(completas.map((c) => [c.comision.id, c])),
    comisionesDeDictado,
  };
}

/**
 * Catálogo dentro del alcance del usuario: carreras, campus, periodos, materias, dictados, comisiones
 * y docentes, con índices por id y `comisionesCompletas`. Se pide una vez y se reutiliza (los filtros
 * y las vistas lo leen de la caché de TanStack Query).
 */
export function useCatalogo(): UseQueryResult<Catalogo> {
  const cliente = useCliente();
  return useQuery({
    queryKey: clavesConsulta.catalogo(),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [carreras, campus, periodos, materias, dictados, comisiones, docentes] = await Promise.all([
        leerTodo(() => cliente.from('carrera').select('*')),
        leerTodo(() => cliente.from('campus').select('*')),
        leerTodo(() => cliente.from('periodo').select('*')),
        leerTodo(() => cliente.from('materia').select('*')),
        leerTodo(() => cliente.from('dictado').select('*')),
        leerTodo(() => cliente.from('comision').select('*')),
        leerTodo(() => cliente.from('docente_comision').select('*')),
      ]);
      return construirCatalogo({ carreras, campus, periodos, materias, dictados, comisiones, docentes });
    },
  });
}
