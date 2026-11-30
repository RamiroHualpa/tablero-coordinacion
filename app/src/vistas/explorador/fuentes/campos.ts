/** Lista de campos de cada fuente, con su tipo y su rol (dimensión o medida). */

import type { CampoDeFuente, IdFuente } from './tipos';

export const ORDEN_ESTADO_ALUMNO = ['Activo', 'En riesgo', 'Inactivo', 'Baja', 'Sin clasificar', 'Sin dato de acceso'] as const;
export const ORDEN_ENTREGA = ['Entregada', 'Borrador', 'Sin entrega', 'No aplica'] as const;
export const ORDEN_CORRECCION = ['Corregida', 'Pendiente', 'No aplica'] as const;
export const ORDEN_TIPO_ACTIVIDAD = ['tp', 'parcial', 'recuperatorio', 'tpi', 'cierre_unidad', 'cuestionario', 'otro'] as const;
export const ORDEN_ACCESO = ['Registrado', 'Nunca', 'Sin dato'] as const;

const dim = (id: string, etiqueta: string, extra: Partial<CampoDeFuente> = {}): CampoDeFuente => ({
  id,
  etiqueta,
  tipo: 'texto',
  rol: 'dimension',
  ...extra,
});
const med = (id: string, etiqueta: string, extra: Partial<CampoDeFuente> = {}): CampoDeFuente => ({
  id,
  etiqueta,
  tipo: 'numero',
  rol: 'medida',
  ...extra,
});

const DE_CATALOGO: readonly CampoDeFuente[] = [
  dim('carrera', 'Carrera'),
  dim('campus', 'Campus'),
  dim('periodo', 'Periodo'),
  dim('materia', 'Materia'),
  dim('comision', 'Comisión'),
];

export const CAMPOS_RESULTADOS: readonly CampoDeFuente[] = [
  ...DE_CATALOGO,
  dim('tipo_actividad', 'Tipo de actividad', { orden: ORDEN_TIPO_ACTIVIDAD }),
  dim('actividad', 'Actividad'),
  dim('obligatoria', 'Obligatoria'),
  dim('semana_vencimiento', 'Semana de vencimiento', { temporal: true, descripcion: 'Semana ISO 8601 (lunes a domingo, hora de Mendoza).' }),
  dim('mes_vencimiento', 'Mes de vencimiento', { temporal: true }),
  dim('vence', 'Fecha de vencimiento', { tipo: 'fecha', temporal: true }),
  dim('vencida', 'Vencida'),
  dim('estado_alumno', 'Estado del alumno', { orden: ORDEN_ESTADO_ALUMNO }),
  dim('entrega', 'Entrega', { orden: ORDEN_ENTREGA }),
  dim('correccion', 'Corrección', { orden: ORDEN_CORRECCION }),
  dim('aprobada', 'Aprobada', { orden: ['Sí', 'No'], descripcion: 'Solo con corrección y criterio de aprobación de la actividad.' }),
  med('nota', 'Nota'),
  med('dias_entrega', 'Días de entrega', { descripcion: 'Entrega menos vencimiento, en días; negativo si entregó antes.' }),
  med('es_entregada', 'Entregada (1 = sí)', { fraccion: true, etiquetaTasa: '% entregadas', entero: true }),
  med('es_a_tiempo', 'A tiempo (1 = sí)', { fraccion: true, etiquetaTasa: '% a tiempo', entero: true }),
  med('es_corregida', 'Corregida (1 = sí)', { fraccion: true, etiquetaTasa: '% corregidas', entero: true }),
  med('es_aprobada', 'Aprobada (1 = sí)', { fraccion: true, etiquetaTasa: '% aprobadas', entero: true }),
];

export const CAMPOS_ALUMNOS: readonly CampoDeFuente[] = [
  ...DE_CATALOGO,
  dim('estado_alumno', 'Estado del alumno', { orden: ORDEN_ESTADO_ALUMNO }),
  dim('acceso_materia', 'Acceso a la materia', { orden: ORDEN_ACCESO }),
  dim('acceso_campus', 'Acceso al campus', { orden: ORDEN_ACCESO }),
  dim('activo_en_moodle', 'Activo en Moodle'),
  dim('motivo_baja', 'Motivo de baja'),
  dim('mes_primera_vez', 'Mes en que se lo vio por primera vez', { temporal: true }),
  med('entregadas', 'Entregadas', { entero: true }),
  med('vencidas_sin_entregar', 'Vencidas sin entregar', { entero: true }),
  med('dias_sin_abrir', 'Días sin abrir la materia', { entero: true }),
  med('es_baja', 'Baja (1 = sí)', { fraccion: true, etiquetaTasa: '% de bajas', entero: true }),
  med('es_en_riesgo', 'En riesgo (1 = sí)', { fraccion: true, etiquetaTasa: '% en riesgo', entero: true }),
];

export const CAMPOS_INDICADORES: readonly CampoDeFuente[] = [
  ...DE_CATALOGO,
  dim('fecha', 'Fecha del indicador', { tipo: 'fecha', temporal: true }),
  dim('semana', 'Semana', { temporal: true }),
  dim('mes', 'Mes', { temporal: true }),
  med('matriculados', 'Matriculados', { entero: true }),
  med('activos', 'Activos', { entero: true }),
  med('en_riesgo', 'En riesgo', { entero: true }),
  med('inactivos', 'Inactivos', { entero: true }),
  med('bajas', 'Bajas', { entero: true }),
  med('sin_dato_acceso', 'Sin dato de acceso', { entero: true }),
  med('desertores', 'Desertores', { entero: true }),
  med('tasa_desercion', 'Tasa de deserción', { fraccion: true, etiquetaTasa: 'Tasa de deserción' }),
  med('entregas_esperadas', 'Entregas esperadas', { entero: true }),
  med('entregas_hechas', 'Entregas hechas', { entero: true }),
  med('entregas_al_dia', 'Entregas al día', { fraccion: true, etiquetaTasa: 'Entregas al día' }),
  med('correccion_pendiente', 'Corrección pendiente', { entero: true }),
  med('espera_max_dias', 'Espera máxima (días)', { entero: true }),
  med('frescura_horas', 'Frescura (horas)'),
];

const POR_FUENTE: Record<IdFuente, readonly CampoDeFuente[]> = {
  resultados: CAMPOS_RESULTADOS,
  alumnos: CAMPOS_ALUMNOS,
  indicadores: CAMPOS_INDICADORES,
};

/** Campos de una fuente. */
export function camposDe(fuente: IdFuente): readonly CampoDeFuente[] {
  return POR_FUENTE[fuente];
}

/** Campo de una fuente por id, o `undefined` si no existe (por ejemplo, uno que ya se retiró). */
export function campoDe(fuente: IdFuente, id: string): CampoDeFuente | undefined {
  return POR_FUENTE[fuente].find((c) => c.id === id);
}

/** Dimensiones de una fuente. */
export function dimensionesDe(fuente: IdFuente): CampoDeFuente[] {
  return POR_FUENTE[fuente].filter((c) => c.rol === 'dimension');
}

/** Medidas numéricas de una fuente. */
export function medidasDe(fuente: IdFuente): CampoDeFuente[] {
  return POR_FUENTE[fuente].filter((c) => c.rol === 'medida');
}

/** Ordena las categorías de un campo: primero las del orden fijo, después alfabético natural y «(sin dato)» al final. */
export function ordenDeCategorias(campo: CampoDeFuente, categorias: readonly string[]): string[] {
  const fijo = campo.orden;
  const copia = [...categorias];
  const rango = (c: string): number => {
    if (fijo === undefined) return 0;
    const i = fijo.indexOf(c);
    return i === -1 ? fijo.length : i;
  };
  return copia.sort((a, b) => {
    const sinDatoA = a === '(sin dato)' ? 1 : 0;
    const sinDatoB = b === '(sin dato)' ? 1 : 0;
    if (sinDatoA !== sinDatoB) return sinDatoA - sinDatoB;
    const d = rango(a) - rango(b);
    return d !== 0 ? d : a.localeCompare(b, 'es', { numeric: true });
  });
}
