/**
 * Aplanado de las fuentes: convierte el detalle de cada dictado (y los indicadores) en filas planas con las
 * dimensiones ya calculadas. Las filas NO llevan nombres, apellidos, `moodle_user_id` ni identificadores de
 * alumno: el módulo ni siquiera lee la lista de alumnos del detalle. La clave interna `_k` es un índice
 * numérico de inscripción que solo sirve para contar alumnos distintos.
 */

import type { Catalogo, ComisionCompleta } from '../../../datos/consultas';
import { clasificacionVisible, ultimoEstadoPorInscripcion } from '../../../datos/clasificacion';
import type { Actividad, EstadoAlumno, FilasDetalle, IndicadorComision, Inscripcion, Resultado } from '../../../datos/tipos';
import { normalizarTexto } from '../../../reglas/normalizar';
import { Codificador } from './codificacion';
import { derivarVencimiento, diasDeEntrega, diaDeInstante, mesDeDia, semanaIsoDeDia } from './derivadas';
import { CLAVE_INTERNA, SIN_DATO } from './tipos';
import type { FilaPlana, FuentePlana, IdFuente } from './tipos';

export interface ContextoAplanado {
  catalogo: Catalogo;
  /** «Hoy»: sirve para saber si una actividad ya venció. */
  ahora: Date;
  /** Comisiones que cumplen los filtros globales. */
  comisionIds: ReadonlySet<string>;
}

/** Detalle de un dictado ya cargado (total o parcialmente). */
export interface DetalleAportado {
  dictadoId: string;
  filas: FilasDetalle;
  ultimoCorte: string | null;
}

const TEXTO_ENTREGA: Record<Resultado['entrega'], string> = {
  entregada: 'Entregada',
  borrador: 'Borrador',
  sin_entrega: 'Sin entrega',
  no_aplica: 'No aplica',
};
const TEXTO_CORRECCION: Record<Resultado['correccion'], string> = {
  corregida: 'Corregida',
  pendiente: 'Pendiente',
  no_aplica: 'No aplica',
};
const TEXTO_ACCESO: Record<EstadoAlumno['acceso_materia'], string> = {
  registrado: 'Registrado',
  nunca: 'Nunca',
  sin_dato: 'Sin dato',
};
const TEXTO_MOTIVO_BAJA: Record<NonNullable<Inscripcion['motivo_baja']>, string> = {
  suspendido_en_moodle: 'Suspendido en Moodle',
  ausente_del_snapshot: 'Ausente del corte',
};

const siNo = (valor: boolean): string => (valor ? 'Sí' : 'No');

interface DeComision {
  carrera: string;
  campus: string;
  periodo: string;
  materia: string;
  comision: string;
}

/** Dimensiones de catálogo de una comisión, internadas una sola vez. */
function deComision(c: ComisionCompleta, cod: Codificador): DeComision {
  const texto = (campo: string, valor: string): string => cod.codificar(campo, valor).texto;
  return {
    carrera: texto('carrera', c.carrera.codigo),
    campus: texto('campus', c.campus.alias),
    periodo: texto('periodo', c.periodo.codigo),
    materia: texto('materia', c.materia.codigo),
    comision: texto('comision', `${c.materia.codigo} · ${c.comision.nombre}`),
  };
}

/** Memoria de los datos derivados de una comisión; solo registra categorías de comisiones con filas. */
function memoriaDeComisiones(ctx: ContextoAplanado, cod: Codificador): (id: string) => DeComision | null {
  const memoria = new Map<string, DeComision | null>();
  return (id) => {
    const previo = memoria.get(id);
    if (previo !== undefined) return previo;
    const completa = ctx.catalogo.completaPorComisionId.get(id);
    const valor = completa === undefined || !ctx.comisionIds.has(id) ? null : deComision(completa, cod);
    memoria.set(id, valor);
    return valor;
  };
}

function etiquetaDeEstado(inscripcion: Inscripcion, estado: EstadoAlumno | undefined): string {
  if (inscripcion.estado === 'baja') return 'Baja';
  return clasificacionVisible(estado).texto;
}

interface DeActividad {
  tipo: string;
  actividad: string;
  obligatoria: string;
  semana: string;
  mes: string;
  dia: string;
  vencida: string;
  venceInstante: number | null;
  aprobacionMin: number | null;
  etiquetas: ReadonlySet<string> | null;
  esVencidaAhora: boolean;
}

function deActividad(a: Actividad, materia: string, cod: Codificador, ahora: number): DeActividad {
  const texto = (campo: string, valor: string): string => cod.codificar(campo, valor).texto;
  const v = derivarVencimiento(a.vence);
  const vencida = v.instante === null ? null : v.instante <= ahora;
  return {
    tipo: texto('tipo_actividad', a.tipo),
    actividad: texto('actividad', `${materia} · ${a.titulo}`),
    obligatoria: texto('obligatoria', siNo(a.obligatoria)),
    semana: texto('semana_vencimiento', v.semana ?? SIN_DATO),
    mes: texto('mes_vencimiento', v.mes ?? SIN_DATO),
    dia: texto('vence', v.dia ?? SIN_DATO),
    vencida: texto('vencida', vencida === null ? SIN_DATO : siNo(vencida)),
    venceInstante: v.instante,
    aprobacionMin: a.aprobacion_min,
    etiquetas: a.aprobacion_etiquetas === null ? null : new Set(a.aprobacion_etiquetas.map(normalizarTexto)),
    esVencidaAhora: vencida === true,
  };
}

/** ¿Aprobó? `null` si no hay corrección o la actividad no tiene criterio de aprobación. */
function aprobo(a: DeActividad, r: Resultado): boolean | null {
  if (r.correccion !== 'corregida') return null;
  if (a.etiquetas !== null) {
    return r.nota_texto === null ? null : a.etiquetas.has(normalizarTexto(r.nota_texto));
  }
  if (a.aprobacionMin === null || r.nota === null) return null;
  return r.nota >= a.aprobacionMin - 1e-9;
}

function cortesDe(detalles: readonly DetalleAportado[]): string[] {
  return [...new Set(detalles.map((d) => d.ultimoCorte).filter((c): c is string => c !== null))].sort();
}

/** Fuente `resultados`: una fila por inscripción y actividad incluida. */
export function aplanarResultados(detalles: readonly DetalleAportado[], ctx: ContextoAplanado): FuentePlana {
  const cod = new Codificador();
  const deCom = memoriaDeComisiones(ctx, cod);
  const filas: FilaPlana[] = [];
  const comisionesConDatos = new Set<string>();
  const ahora = ctx.ahora.getTime();
  let siguienteK = 0;

  for (const detalle of detalles) {
    const { inscripciones, actividades, resultados, estados } = detalle.filas;
    const porInscripcion = new Map(inscripciones.map((i) => [i.id, i]));
    const ultimos = ultimoEstadoPorInscripcion(estados);
    const incluidas = new Map(actividades.filter((a) => a.incluida).map((a) => [a.id, a]));
    const actividadesPlanas = new Map<string, DeActividad>();
    const estadosPlanos = new Map<string, { k: number; estado: string }>();

    for (const r of resultados) {
      const inscripcion = porInscripcion.get(r.inscripcion_id);
      const actividad = incluidas.get(r.actividad_id);
      if (inscripcion === undefined || actividad === undefined) continue;
      const c = deCom(inscripcion.comision_id);
      if (c === null) continue;
      let a = actividadesPlanas.get(actividad.id);
      if (a === undefined) {
        a = deActividad(actividad, c.materia, cod, ahora);
        actividadesPlanas.set(actividad.id, a);
      }
      let e = estadosPlanos.get(inscripcion.id);
      if (e === undefined) {
        e = {
          k: siguienteK++,
          estado: cod.codificar('estado_alumno', etiquetaDeEstado(inscripcion, ultimos.get(inscripcion.id))).texto,
        };
        estadosPlanos.set(inscripcion.id, e);
      }
      comisionesConDatos.add(inscripcion.comision_id);

      const entregada = r.entrega === 'entregada';
      const noVenceAun = r.entrega === 'sin_entrega' && !a.esVencidaAhora && a.venceInstante !== null;
      const dias = r.entrega === 'entregada' ? diasDeEntrega(r.entregada_en, a.venceInstante) : null;
      const apruebo = aprobo(a, r);
      filas.push({
        [CLAVE_INTERNA]: e.k,
        carrera: c.carrera,
        campus: c.campus,
        periodo: c.periodo,
        materia: c.materia,
        comision: c.comision,
        tipo_actividad: a.tipo,
        actividad: a.actividad,
        obligatoria: a.obligatoria,
        semana_vencimiento: a.semana,
        mes_vencimiento: a.mes,
        vence: a.dia,
        vencida: a.vencida,
        estado_alumno: e.estado,
        entrega: cod.codificar('entrega', TEXTO_ENTREGA[r.entrega]).texto,
        correccion: cod.codificar('correccion', TEXTO_CORRECCION[r.correccion]).texto,
        aprobada: cod.codificar('aprobada', apruebo === null ? SIN_DATO : siNo(apruebo)).texto,
        nota: r.nota,
        dias_entrega: dias,
        es_entregada: r.entrega === 'no_aplica' || noVenceAun ? null : entregada ? 1 : 0,
        es_a_tiempo: entregada && dias !== null ? (dias <= 0 ? 1 : 0) : null,
        es_corregida: entregada ? (r.correccion === 'corregida' ? 1 : r.correccion === 'pendiente' ? 0 : null) : null,
        es_aprobada: apruebo === null ? null : apruebo ? 1 : 0,
      });
    }
  }
  return { id: 'resultados', filas, cortes: cortesDe(detalles), comisionesConDatos, categorias: cod.categorias('resultados') };
}

/** Fuente `alumnos`: una fila por inscripción con su estado actual. */
export function aplanarAlumnos(detalles: readonly DetalleAportado[], ctx: ContextoAplanado): FuentePlana {
  const cod = new Codificador();
  const deCom = memoriaDeComisiones(ctx, cod);
  const filas: FilaPlana[] = [];
  const comisionesConDatos = new Set<string>();
  let siguienteK = 0;

  for (const detalle of detalles) {
    const ultimos = ultimoEstadoPorInscripcion(detalle.filas.estados);
    for (const inscripcion of detalle.filas.inscripciones) {
      const c = deCom(inscripcion.comision_id);
      if (c === null) continue;
      comisionesConDatos.add(inscripcion.comision_id);
      const estado = ultimos.get(inscripcion.id);
      const etiqueta = etiquetaDeEstado(inscripcion, estado);
      const primera = diaDeInstante(inscripcion.primera_vez_visto);
      const texto = (campo: string, valor: string): string => cod.codificar(campo, valor).texto;
      filas.push({
        [CLAVE_INTERNA]: siguienteK++,
        carrera: c.carrera,
        campus: c.campus,
        periodo: c.periodo,
        materia: c.materia,
        comision: c.comision,
        estado_alumno: texto('estado_alumno', etiqueta),
        acceso_materia: texto('acceso_materia', estado === undefined ? SIN_DATO : TEXTO_ACCESO[estado.acceso_materia]),
        acceso_campus: texto('acceso_campus', estado === undefined ? SIN_DATO : TEXTO_ACCESO[estado.acceso_campus]),
        activo_en_moodle: texto('activo_en_moodle', estado === undefined ? SIN_DATO : siNo(estado.activo_en_moodle)),
        motivo_baja: texto('motivo_baja', inscripcion.motivo_baja === null ? 'Sin baja' : TEXTO_MOTIVO_BAJA[inscripcion.motivo_baja]),
        mes_primera_vez: texto('mes_primera_vez', primera === null ? SIN_DATO : mesDeDia(primera)),
        entregadas: estado?.entregadas ?? null,
        vencidas_sin_entregar: estado?.vencidas_sin_entregar ?? null,
        dias_sin_abrir: estado?.dias_sin_abrir ?? null,
        es_baja: inscripcion.estado === 'baja' ? 1 : 0,
        es_en_riesgo: etiqueta === 'En riesgo' ? 1 : 0,
      });
    }
  }
  return { id: 'alumnos', filas, cortes: cortesDe(detalles), comisionesConDatos, categorias: cod.categorias('alumnos') };
}

/** Fuente `indicadores`: una fila por comisión y fecha. */
export function aplanarIndicadores(serie: readonly IndicadorComision[], ctx: ContextoAplanado): FuentePlana {
  const cod = new Codificador();
  const deCom = memoriaDeComisiones(ctx, cod);
  const filas: FilaPlana[] = [];
  const comisionesConDatos = new Set<string>();
  const ultimoCortePorComision = new Map<string, string>();
  const indiceDeComision = new Map<string, number>();

  for (const i of serie) {
    const c = deCom(i.comision_id);
    if (c === null) continue;
    comisionesConDatos.add(i.comision_id);
    if (i.fecha_corte !== null) {
      const previo = ultimoCortePorComision.get(i.comision_id);
      if (previo === undefined || i.fecha_corte > previo) ultimoCortePorComision.set(i.comision_id, i.fecha_corte);
    }
    let k = indiceDeComision.get(i.comision_id);
    if (k === undefined) {
      k = indiceDeComision.size;
      indiceDeComision.set(i.comision_id, k);
    }
    const texto = (campo: string, valor: string): string => cod.codificar(campo, valor).texto;
    filas.push({
      [CLAVE_INTERNA]: k,
      carrera: c.carrera,
      campus: c.campus,
      periodo: c.periodo,
      materia: c.materia,
      comision: c.comision,
      fecha: texto('fecha', i.fecha),
      semana: texto('semana', semanaIsoDeDia(i.fecha) ?? SIN_DATO),
      mes: texto('mes', mesDeDia(i.fecha)),
      matriculados: i.matriculados,
      activos: i.activos,
      en_riesgo: i.en_riesgo,
      inactivos: i.inactivos,
      bajas: i.bajas,
      sin_dato_acceso: i.sin_dato_acceso,
      desertores: i.desertores,
      tasa_desercion: i.tasa_desercion,
      entregas_esperadas: i.entregas_esperadas,
      entregas_hechas: i.entregas_hechas,
      entregas_al_dia: i.entregas_al_dia,
      correccion_pendiente: i.correccion_pendiente,
      espera_max_dias: i.espera_max_dias,
      frescura_horas: i.frescura_horas,
    });
  }
  return {
    id: 'indicadores',
    filas,
    cortes: [...new Set(ultimoCortePorComision.values())].sort(),
    comisionesConDatos,
    categorias: cod.categorias('indicadores'),
  };
}

export type { IdFuente };
