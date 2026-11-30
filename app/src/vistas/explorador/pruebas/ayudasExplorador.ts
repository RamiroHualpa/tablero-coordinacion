/**
 * Ayudas de prueba del Explorador (no se importan desde la aplicación): catálogo y fuentes planas armadas
 * directamente desde el seed demo, sin React, para comprobar el aplanado contra los datos de origen.
 */

import type { Catalogo } from '../../../datos/consultas';
import { construirCatalogo } from '../../../datos/consultas';
import type { SeedDemo } from '../../../datos/cliente-demo';
import type { FilasDetalle } from '../../../datos/tipos';
import { leerSeed } from '../../../pruebas/ayudas';
import { aplanarAlumnos, aplanarIndicadores, aplanarResultados } from '../fuentes/aplanar';
import type { ContextoAplanado, DetalleAportado } from '../fuentes/aplanar';
import type { FuentePlana, IdFuente } from '../fuentes/tipos';

export function catalogoDelSeed(seed: SeedDemo): Catalogo {
  const t = seed.tablas;
  return construirCatalogo({
    carreras: t.carrera,
    campus: t.campus,
    periodos: t.periodo,
    materias: t.materia,
    dictados: t.dictado,
    comisiones: t.comision,
    docentes: t.docente_comision,
  });
}

/** Detalle de un dictado tal como lo entrega `useDetalleDictado` cuando termina de cargar. */
export function detalleDelSeed(seed: SeedDemo, dictadoId: string): DetalleAportado {
  const t = seed.tablas;
  const comisiones = new Set(t.comision.filter((c) => c.dictado_id === dictadoId).map((c) => c.id));
  const inscripciones = t.inscripcion.filter((i) => comisiones.has(i.comision_id));
  const idsInscripcion = new Set(inscripciones.map((i) => i.id));
  const alumnos = new Set(inscripciones.map((i) => i.alumno_id));
  const filas: FilasDetalle = {
    alumnos: t.alumno.filter((a) => alumnos.has(a.id)),
    inscripciones,
    actividades: t.actividad.filter((a) => a.dictado_id === dictadoId),
    resultados: t.resultado.filter((r) => comisiones.has(r.comision_id)),
    estados: t.estado_alumno.filter((e) => idsInscripcion.has(e.inscripcion_id)),
  };
  const cortes = t.snapshot.filter((s) => s.dictado_id === dictadoId && s.estado === 'aplicado').map((s) => s.fecha_corte).sort();
  return { dictadoId, filas, ultimoCorte: cortes[cortes.length - 1] ?? null };
}

export interface EntornoDeFuente {
  seed: SeedDemo;
  catalogo: Catalogo;
  contexto: ContextoAplanado;
  detalles: DetalleAportado[];
}

export function entornoDeFuente(seed: SeedDemo = leerSeed()): EntornoDeFuente {
  const catalogo = catalogoDelSeed(seed);
  const contexto: ContextoAplanado = {
    catalogo,
    ahora: new Date(seed.meta.referencia),
    comisionIds: new Set(catalogo.comisiones.map((c) => c.id)),
  };
  return { seed, catalogo, contexto, detalles: catalogo.dictados.map((d) => detalleDelSeed(seed, d.id)) };
}

export function fuenteDelSeed(id: IdFuente, entorno: EntornoDeFuente = entornoDeFuente()): FuentePlana {
  if (id === 'resultados') return aplanarResultados(entorno.detalles, entorno.contexto);
  if (id === 'alumnos') return aplanarAlumnos(entorno.detalles, entorno.contexto);
  return aplanarIndicadores(entorno.seed.tablas.indicador_comision, entorno.contexto);
}

/** Entorno de fuentes tal como lo vería una persona con ese perfil (lo que devuelve la RLS del cliente demo). */
export async function entornoParaPerfil(perfil: string): Promise<EntornoDeFuente> {
  const { crearDemo } = await import('../../../pruebas/ayudas');
  const { leerTodo } = await import('../../../datos/paginar');
  const { cliente, seed } = crearDemo(perfil);
  const leer = async <T extends { id: string }>(consulta: () => import('../../../datos/cliente').Consulta<T>): Promise<T[]> => leerTodo(consulta);
  const catalogo = construirCatalogo({
    carreras: await leer(() => cliente.from('carrera').select('*')),
    campus: await leer(() => cliente.from('campus').select('*')),
    periodos: await leer(() => cliente.from('periodo').select('*')),
    materias: await leer(() => cliente.from('materia').select('*')),
    dictados: await leer(() => cliente.from('dictado').select('*')),
    comisiones: await leer(() => cliente.from('comision').select('*')),
    docentes: await leer(() => cliente.from('docente_comision').select('*')),
  });
  const detalles: DetalleAportado[] = [];
  for (const dictado of catalogo.dictados) {
    const ids = (catalogo.comisionesDeDictado.get(dictado.id) ?? []).map((c) => c.id);
    if (ids.length === 0) continue;
    const inscripciones = await leer(() => cliente.from('inscripcion').select('*').in('comision_id', ids));
    const resultados = await leer(() => cliente.from('resultado').select('*').in('comision_id', ids));
    const estados = await leer(() => cliente.from('estado_alumno').select('*').in('comision_id', ids));
    const actividades = await leer(() => cliente.from('actividad').select('*').eq('dictado_id', dictado.id));
    const snapshots = await leer(() => cliente.from('snapshot').select('*').eq('dictado_id', dictado.id).eq('estado', 'aplicado'));
    const cortes = snapshots.map((s) => s.fecha_corte).sort();
    detalles.push({
      dictadoId: dictado.id,
      filas: { alumnos: [], inscripciones, actividades, resultados, estados },
      ultimoCorte: cortes[cortes.length - 1] ?? null,
    });
  }
  const contexto: ContextoAplanado = {
    catalogo,
    ahora: new Date(seed.meta.referencia),
    comisionIds: new Set(catalogo.comisiones.map((c) => c.id)),
  };
  return { seed, catalogo, contexto, detalles };
}
