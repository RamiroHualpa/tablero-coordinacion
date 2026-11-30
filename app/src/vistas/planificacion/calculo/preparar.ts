/**
 * Preparación de un dictado para el cálculo: indexa los resultados por alumno y actividad, evalúa con
 * `evaluarVarios` (change 6) si cada actividad cuenta como aprobada y por qué no, y arma las entradas
 * del evaluador. Se hace una vez por dictado y se reutiliza para todas las fechas y exigencias.
 */

import { catalogoDeReglas } from '../../../datos/evaluarCondiciones';
import { ultimoEstadoPorInscripcion } from '../../../datos/clasificacion';
import type { Actividad, Resultado as FilaResultado } from '../../../datos/tipos';
import { evaluarVarios } from '../../../reglas';
import type { Entrada, Reglas, Resultado } from '../../../reglas';
import { diaLocal } from '../../_lectura/fechas';
import type {
  ActividadPlan,
  AlumnoPlan,
  ComisionPlan,
  DictadoPreparado,
  EntradaDictado,
  EstadoActividad,
  SegmentoAlumno,
} from './tipos';

const DIA_MS = 86_400_000;

const MOTIVO_A_ESTADO: Record<string, EstadoActividad> = {
  pendiente_de_correccion: 'pendiente',
  sin_nota: 'pendiente',
  nota_insuficiente: 'desaprobada',
  borrador: 'borrador',
  sin_entrega: 'sin_entrega',
  sin_criterio: 'sin_criterio',
  condicion_no_cumplida: 'sin_criterio',
};

function aResultado(fila: FilaResultado): Resultado {
  return { entrega: fila.entrega, correccion: fila.correccion, nota: fila.nota, nota_texto: fila.nota_texto };
}

/** Resultado de una entrega pendiente de corrección tratado como aprobado (criterio «entregado»). */
function comoAprobado(r: Resultado, actividad: ActividadPlan['catalogo']): Resultado {
  const etiquetas = actividad.aprobacion_etiquetas;
  if (etiquetas !== null && etiquetas.length > 0) {
    return { entrega: 'entregada', correccion: 'corregida', nota: null, nota_texto: etiquetas[0] ?? null };
  }
  const nota = actividad.aprobacion_min ?? actividad.nota_max ?? 0;
  return { ...r, correccion: 'corregida', nota, nota_texto: null };
}

function segmentoDe(clasificacion: string | null | undefined): SegmentoAlumno {
  return clasificacion === 'activo' || clasificacion === 'en_riesgo' || clasificacion === 'inactivo' ? clasificacion : 'otro';
}

function actividadesDelPlan(actividades: readonly Actividad[]): ActividadPlan[] {
  const catalogo = new Map(catalogoDeReglas(actividades).map((c) => [c.clave, c]));
  const lista: ActividadPlan[] = [];
  for (const a of actividades) {
    if (a.clave === null || !a.incluida) continue;
    const cat = catalogo.get(a.clave);
    if (cat === undefined) continue;
    lista.push({
      clave: a.clave,
      titulo: a.titulo,
      tipo: a.tipo,
      vence: a.vence,
      dia: a.vence === null ? null : diaLocal(a.vence),
      catalogo: cat,
    });
  }
  return lista.sort((x, y) => {
    if (x.vence === y.vence) return x.clave.localeCompare(y.clave);
    if (x.vence === null) return 1;
    if (y.vence === null) return -1;
    return x.vence < y.vence ? -1 : 1;
  });
}

/** Arma el dictado listo para calcular. */
export function prepararDictado(entrada: EntradaDictado): DictadoPreparado {
  const { filas, ahora, umbralFrescuraDias } = entrada;
  const actividades = actividadesDelPlan(filas.actividades);
  const catalogoCompleto = catalogoDeReglas(filas.actividades);
  const idPorClave = new Map(filas.actividades.filter((a) => a.clave !== null).map((a) => [a.id, a.clave ?? '']));
  const estadoDe = ultimoEstadoPorInscripcion(filas.estados);

  // Comisiones y su último corte (el mayor `fecha_corte` de sus alumnos).
  const indice = new Map(entrada.comisiones.map((c, i) => [c.id, i]));
  const cortes = new Map<string, string>();
  for (const e of estadoDe.values()) {
    const previo = cortes.get(e.comision_id);
    if (previo === undefined || e.fecha_corte > previo) cortes.set(e.comision_id, e.fecha_corte);
  }
  const comisiones: ComisionPlan[] = entrada.comisiones.map((c) => {
    const corte = cortes.get(c.id) ?? null;
    const vieja = corte !== null && ahora.getTime() - new Date(corte).getTime() > umbralFrescuraDias * DIA_MS;
    return { id: c.id, nombre: c.nombre, ultimoCorte: corte, excluida: corte === null ? 'sin_datos' : vieja ? 'desactualizada' : null };
  });
  let corte: string | null = null;
  for (const c of comisiones) if (c.ultimoCorte !== null && (corte === null || c.ultimoCorte > corte)) corte = c.ultimoCorte;

  // Resultados por inscripción y clave.
  const porInscripcion = new Map<string, Map<string, FilaResultado>>();
  for (const r of filas.resultados) {
    const clave = idPorClave.get(r.actividad_id);
    if (clave === undefined) continue;
    let mapa = porInscripcion.get(r.inscripcion_id);
    if (mapa === undefined) {
      mapa = new Map();
      porInscripcion.set(r.inscripcion_id, mapa);
    }
    mapa.set(clave, r);
  }

  const inscripciones = filas.inscripciones.filter((i) => i.estado === 'activa' && indice.has(i.comision_id));
  const entradas: Entrada[] = [];
  const brutas: Map<string, FilaResultado>[] = [];
  for (const insc of inscripciones) {
    const mapa = porInscripcion.get(insc.id) ?? new Map<string, FilaResultado>();
    brutas.push(mapa);
    const e: Record<string, Resultado | undefined> = {};
    for (const [clave, fila] of mapa) e[clave] = aResultado(fila);
    entradas.push(e);
  }

  // ¿Cada actividad cuenta como aprobada? Una condición `aprobada` por actividad, con el evaluador.
  const estados: EstadoActividad[][] = entradas.map(() => actividades.map((): EstadoActividad => 'sin_entrega'));
  if (actividades.length > 0 && entradas.length > 0) {
    const reglas: Reglas = {
      version: 1,
      condiciones: actividades.map((a, i) => ({ id: `a${String(i)}`, nombre: a.clave, si: { aprobada: a.clave } })),
    };
    const evaluaciones = evaluarVarios(reglas, catalogoCompleto, entradas, { tolerante: true });
    evaluaciones.forEach((ev, alumno) => {
      actividades.forEach((_a, i) => {
        const c = ev.condiciones[`a${String(i)}`];
        const fila = estados[alumno];
        if (c === undefined || fila === undefined) return;
        fila[i] = c.cumple ? 'aprobada' : (MOTIVO_A_ESTADO[c.faltan[0]?.motivo ?? 'sin_entrega'] ?? 'sin_entrega');
      });
    });
  }

  let sinClasificar = 0;
  const alumnos: AlumnoPlan[] = inscripciones.map((insc, i) => {
    const estado = estadoDe.get(insc.id);
    const segmento = segmentoDe(estado?.clasificacion);
    if (estado?.clasificacion === null || estado === undefined) sinClasificar += 1;
    const mapa = brutas[i] ?? new Map<string, FilaResultado>();
    return {
      comision: indice.get(insc.comision_id) ?? 0,
      segmento,
      enActivos: segmento === 'activo' || segmento === 'en_riesgo',
      entrada: entradas[i] ?? {},
      estados: estados[i] ?? [],
      aTiempo: actividades.map((a) => {
        const fila = mapa.get(a.clave);
        if (fila?.entrega !== 'entregada') return null;
        if (fila.entregada_en === null || a.vence === null) return true;
        return fila.entregada_en <= a.vence;
      }),
    };
  });

  let cacheB: Entrada[] | null = null;
  const catalogoPorClave = new Map(actividades.map((a) => [a.clave, a.catalogo]));
  const entradasB = (): readonly Entrada[] => {
    cacheB ??= entradas.map((e) => {
      const copia: Record<string, Resultado | undefined> = { ...e };
      for (const [clave, r] of Object.entries(e)) {
        const cat = catalogoPorClave.get(clave);
        if (r !== undefined && cat !== undefined && r.entrega === 'entregada' && r.correccion === 'pendiente') {
          copia[clave] = comoAprobado(r, cat);
        }
      }
      return copia;
    });
    return cacheB;
  };

  return {
    dictadoId: entrada.dictado.id,
    reglas: entrada.dictado.reglas,
    comisiones,
    actividades,
    catalogo: catalogoCompleto,
    alumnos,
    corte,
    corteDia: corte === null ? null : diaLocal(corte),
    hayTp: actividades.some((a) => a.tipo === 'tp'),
    entradasPendientesComoAprobadas: entradasB,
    alumnosFuera: { sinClasificar },
  };
}
