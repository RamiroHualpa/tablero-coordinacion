/**
 * Diccionario de tipos de alerta (sección 6 de la arquitectura): título, texto de explicación, indicador de
 * la serie y unidad de medida. Un tipo que el diccionario no conoce cae en un texto genérico que muestra el
 * tipo, el valor y el umbral sin interpretarlos.
 */

import { formatearEntero, formatearPorcentaje } from '../../../ui';
import type { IndicadorComision } from '../../../datos/tipos';
import type { AlertaGestion } from '../datos/tipos';

export type Unidad = 'fraccion' | 'dias' | 'desconocida';

export interface DefinicionTipo {
  titulo: string;
  unidad: Unidad;
  /** Nombre del indicador de la serie (el que originó la alerta). */
  indicador: string;
  /** Valor de la serie para una fila de `indicador_comision`, en la misma unidad que `valor`/`umbral`. */
  serie: (fila: IndicadorComision) => number | null;
  explicar: (a: ContextoExplicacion) => string;
}

export interface ContextoExplicacion {
  ambito: string;
  nivel: 'aviso' | 'critica';
  valor: number | null;
  umbral: number | null;
  detalle: Record<string, unknown>;
}

const FORMATO_DECIMAL = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });

function numeroDe(detalle: Record<string, unknown>, clave: string): number | null {
  const v = detalle[clave];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** El `detalle` de la alerta es un objeto con recuentos; cualquier otra cosa se ignora. */
export function leerDetalle(detalle: unknown): Record<string, unknown> {
  return typeof detalle === 'object' && detalle !== null && !Array.isArray(detalle) ? (detalle as Record<string, unknown>) : {};
}

const mayuscula = (texto: string): string => `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;
const dias = (valor: number): string => `${FORMATO_DECIMAL.format(valor)} ${valor === 1 ? 'día' : 'días'}`;
const nombreUmbral = (nivel: 'aviso' | 'critica'): string => (nivel === 'critica' ? 'umbral crítico' : 'umbral de aviso');

function comparacion(valor: number | null, umbral: number | null, mayor: string, menor: string): string {
  if (valor === null || umbral === null) return '';
  if (valor > umbral) return mayor;
  if (valor < umbral) return menor;
  return 'igual al';
}

/** Valor o umbral con su unidad (proporciones en porcentaje, plazos en días). */
export function formatearMedida(tipo: string, valor: number | null): string {
  if (valor === null) return '—';
  const unidad = DICCIONARIO[tipo]?.unidad ?? 'desconocida';
  if (unidad === 'dias') return dias(valor);
  if (unidad === 'fraccion') return formatearPorcentaje(valor);
  return FORMATO_DECIMAL.format(valor);
}

const DICCIONARIO: Readonly<Record<string, DefinicionTipo | undefined>> = {
  desercion: {
    titulo: 'Deserción',
    unidad: 'fraccion',
    indicador: 'Tasa de deserción',
    serie: (f) => f.tasa_desercion,
    explicar: ({ ambito, nivel, valor, umbral }) =>
      `La tasa de deserción de ${ambito} es ${formatearMedida('desercion', valor)}, ${comparacion(valor, umbral, 'por encima del', 'por debajo del')} ${nombreUmbral(nivel)} de ${formatearMedida('desercion', umbral)}.`,
  },
  sin_datos_frescos: {
    titulo: 'Sin datos recientes',
    unidad: 'dias',
    indicador: 'Antigüedad del último corte',
    serie: (f) => (f.frescura_horas === null ? null : f.frescura_horas / 24),
    explicar: ({ ambito, nivel, valor, umbral, detalle }) =>
      detalle.nunca === true || valor === null
        ? `${mayuscula(ambito)} todavía no cargó datos y ya pasó el plazo de ${formatearMedida('sin_datos_frescos', umbral)} desde el inicio del periodo (${nombreUmbral(nivel)}).`
        : `El último corte de datos de ${ambito} tiene ${formatearMedida('sin_datos_frescos', valor)} de antigüedad, ${comparacion(valor, umbral, 'por encima del', 'por debajo del')} ${nombreUmbral(nivel)} de ${formatearMedida('sin_datos_frescos', umbral)}.`,
  },
  correccion_demorada: {
    titulo: 'Corrección demorada',
    unidad: 'dias',
    indicador: 'Espera máxima de corrección',
    serie: (f) => f.espera_max_dias,
    explicar: ({ ambito, nivel, valor, umbral }) =>
      `En ${ambito}, la entrega más antigua sin corregir espera hace ${formatearMedida('correccion_demorada', valor)}, ${comparacion(valor, umbral, 'por encima del', 'por debajo del')} ${nombreUmbral(nivel)} de ${formatearMedida('correccion_demorada', umbral)}.`,
  },
  entrega_baja: {
    titulo: 'Entregas bajas',
    unidad: 'fraccion',
    indicador: 'Entregas al día',
    serie: (f) => f.entregas_al_dia,
    explicar: ({ ambito, nivel, valor, umbral, detalle }) => {
      const entregaron = numeroDe(detalle, 'entregaron');
      const matriculados = numeroDe(detalle, 'matriculados');
      const vence = numeroDe(detalle, 'dias_para_vencer');
      const cuantos =
        entregaron === null || matriculados === null
          ? `Entregó ${formatearMedida('entrega_baja', valor)} de los matriculados`
          : `Entregaron ${formatearEntero(entregaron)} de ${formatearEntero(matriculados)} matriculados (${formatearMedida('entrega_baja', valor)})`;
      const plazo = vence === null ? 'una actividad que vence pronto' : `una actividad que vence en ${dias(Math.max(0, vence))}`;
      return `En ${ambito}, ${cuantos.charAt(0).toLowerCase()}${cuantos.slice(1)} en ${plazo}, ${comparacion(valor, umbral, 'por encima del', 'por debajo del')} ${nombreUmbral(nivel)} de ${formatearMedida('entrega_baja', umbral)}.`;
    },
  },
  saturacion: {
    titulo: 'Saturación',
    unidad: 'fraccion',
    indicador: 'Proporción de alumnos en riesgo',
    serie: (f) => (f.matriculados > 0 ? f.en_riesgo / f.matriculados : null),
    explicar: ({ ambito, valor, umbral, detalle }) => {
      const enRiesgo = numeroDe(detalle, 'en_riesgo');
      const matriculados = numeroDe(detalle, 'matriculados');
      const cuantos =
        enRiesgo === null || matriculados === null
          ? 'Una proporción muy alta del padrón'
          : `${formatearEntero(enRiesgo)} de ${formatearEntero(matriculados)} alumnos`;
      return `En ${ambito}, ${cuantos} está en riesgo (${formatearMedida('saturacion', valor)}), a o por encima del umbral de ${formatearMedida('saturacion', umbral)}. Suele indicar una actividad sin fecha de entrega o un dato roto.`;
    },
  },
};

export function definicionDeTipo(tipo: string): DefinicionTipo | undefined {
  return DICCIONARIO[tipo];
}

export function tituloDeTipo(tipo: string): string {
  return DICCIONARIO[tipo]?.titulo ?? tipo.replace(/_/g, ' ');
}

export const TIPOS_CONOCIDOS: readonly string[] = Object.keys(DICCIONARIO);

/** Texto de explicación de una alerta; para un tipo desconocido, el tipo tal cual y los valores sin interpretar. */
export function explicarAlerta(alerta: AlertaGestion, nombreAmbito: string): string {
  const definicion = DICCIONARIO[alerta.tipo];
  if (definicion === undefined) {
    return `Alerta de tipo «${alerta.tipo}» en ${nombreAmbito}. Valor: ${formatearMedida(alerta.tipo, alerta.valor)}. Umbral: ${formatearMedida(alerta.tipo, alerta.umbral)}.`;
  }
  return definicion.explicar({
    ambito: nombreAmbito,
    nivel: alerta.nivel,
    valor: alerta.valor,
    umbral: alerta.umbral,
    detalle: leerDetalle(alerta.detalle),
  });
}
