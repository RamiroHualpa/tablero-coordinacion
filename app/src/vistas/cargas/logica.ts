/**
 * Cálculo puro de la vista Cargas: resumen legible de cada snapshot, errores de validación sin datos de
 * personas y matriz de cobertura comisión × semana (con las comisiones desactualizadas).
 */

import type { ComisionCompleta, CorteAplicado } from '../../datos/consultas';
import { umbralFrescuraDias } from '../../datos/consultas';
import type { Snapshot } from '../../datos/tipos';
import type { CeldaCalor, ItemEje } from '../../ui';
import { claveCelda, formatearCorte } from '../../ui';
import { diaLocal, diaMes, lunesDe, porNombre, sumarDias } from '../_lectura/fechas';

const DIA_MS = 86_400_000;

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function numeroEn(raiz: unknown, ...ruta: string[]): number | null {
  let actual: unknown = raiz;
  for (const clave of ruta) {
    if (!esObjeto(actual)) return null;
    actual = actual[clave];
  }
  return typeof actual === 'number' && Number.isFinite(actual) ? actual : null;
}

const plural = (n: number, uno: string, varios: string): string => `${String(n)} ${n === 1 ? uno : varios}`;

/** Resumen de lo que cambió con la carga, a partir de `snapshot.resumen` (lectura defensiva: el JSON puede traer menos). */
export function resumenDeCarga(snapshot: Pick<Snapshot, 'resumen' | 'estado'>): string {
  const { resumen } = snapshot;
  const partes: string[] = [];
  const alumnos = numeroEn(resumen, 'alumnos', 'total');
  if (alumnos !== null) {
    const nuevos = numeroEn(resumen, 'alumnos', 'nuevos') ?? 0;
    const bajas = numeroEn(resumen, 'alumnos', 'bajas_nuevas') ?? 0;
    partes.push(`${plural(alumnos, 'alumno', 'alumnos')} (${plural(nuevos, 'nuevo', 'nuevos')}, ${plural(bajas, 'baja', 'bajas')})`);
  }
  const cambiados = numeroEn(resumen, 'resultados', 'cambiados');
  if (cambiados !== null) {
    const nuevos = numeroEn(resumen, 'resultados', 'nuevos') ?? 0;
    partes.push(`${plural(cambiados, 'resultado cambiado', 'resultados cambiados')}, ${plural(nuevos, 'nuevo', 'nuevos')}`);
  }
  const sinClasificar = numeroEn(resumen, 'actividades', 'sin_clasificar');
  if (sinClasificar !== null && sinClasificar > 0) partes.push(plural(sinClasificar, 'actividad sin clasificar', 'actividades sin clasificar'));
  const avisos = esObjeto(resumen) && Array.isArray(resumen.avisos) ? resumen.avisos.length : 0;
  if (avisos > 0) partes.push(plural(avisos, 'aviso', 'avisos'));
  if (partes.length === 0) return snapshot.estado === 'rechazado' ? 'No se aplicó nada' : '—';
  return partes.join(' · ');
}

export interface ErrorDeCarga {
  codigo: string;
  /** Qué significa el código, en palabras llanas. */
  significado: string;
  ruta: string | null;
  /** Detalles escalares (`clave: valor`) y problemas por ruta; nunca valores del documento. */
  detalles: string[];
}

export const SIGNIFICADO_DE_CODIGO: Record<string, string> = {
  FORMA_INVALIDA: 'El documento no cumple la forma del contrato.',
  SNAPSHOT_OBSOLETO: 'El corte es anterior o igual al último aplicado de la comisión.',
  PADRON_REDUCIDO: 'El padrón trae menos de la mitad de los alumnos activos: puede ser un relevamiento parcial.',
  ERROR_INTERNO: 'Falla interna: no se aplicó nada. Reintentar es seguro.',
  FECHA_CORTE_FUTURA: 'La fecha del corte está en el futuro.',
  DICTADO_CERRADO: 'El dictado está cerrado.',
  DICTADO_NO_REGISTRADO: 'El curso no está registrado como dictado.',
  DICTADO_INCONSISTENTE: 'Materia, periodo o carrera no coinciden con el dictado registrado.',
  CAMPUS_NO_REGISTRADO: 'El campus no está registrado.',
  COMISION_NO_REGISTRADA: 'La comisión todavía no está registrada.',
  SIN_ALCANCE: 'La carga incluye comisiones fuera del alcance de quien la subió.',
  SNAPSHOT_DEMASIADO_GRANDE: 'El documento supera el tamaño máximo.',
  CONTRATO_DESCONOCIDO: 'El archivo no es un snapshot de seguimiento.',
  VERSION_NO_SOPORTADA: 'La versión del contrato no está soportada.',
};

function textoEscalar(valor: unknown): string | null {
  if (typeof valor === 'string') return valor;
  if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor);
  return null;
}

/**
 * Errores de validación guardados en `snapshot.errores`. Las rutas y los problemas nunca repiten valores
 * del documento (lo garantiza la base); de todos modos solo se muestran valores escalares.
 */
export function erroresDeCarga(errores: unknown): ErrorDeCarga[] {
  if (!Array.isArray(errores)) return [];
  return errores.flatMap((e): ErrorDeCarga[] => {
    if (!esObjeto(e)) return [];
    const codigo = typeof e.codigo === 'string' ? e.codigo : 'DESCONOCIDO';
    const detalles: string[] = [];
    if (esObjeto(e.detalles)) {
      for (const [clave, valor] of Object.entries(e.detalles)) {
        const texto = textoEscalar(valor);
        if (texto !== null) detalles.push(`${clave.replace(/_/g, ' ')}: ${/fecha|corte/.test(clave) ? formatearCorte(texto) : texto}`);
      }
    } else if (Array.isArray(e.detalles)) {
      for (const item of e.detalles) {
        if (esObjeto(item) && typeof item.problema === 'string') {
          detalles.push(`${typeof item.ruta === 'string' ? item.ruta : 'documento'}: ${item.problema}`);
        }
      }
    }
    return [
      {
        codigo,
        significado: SIGNIFICADO_DE_CODIGO[codigo] ?? 'Error de validación de la carga.',
        ruta: typeof e.ruta === 'string' ? e.ruta : null,
        detalles,
      },
    ];
  });
}

export interface ComisionDesactualizada {
  comisionId: string;
  nombre: string;
  ultimoCorte: string | null;
}

export interface CoberturaCargas {
  filas: ItemEje[];
  columnas: ItemEje[];
  celdas: Record<string, CeldaCalor>;
  desactualizadas: ComisionDesactualizada[];
  /** Mayor cantidad de cortes de una celda (para la escala de color). */
  maximo: number;
}

/** Semana (lunes) de un instante, en el día de calendario de Mendoza. */
export function semanaDe(instanteIso: string): string {
  return lunesDe(diaLocal(instanteIso));
}

/** Rango de fechas `AAAA-MM-DD` que cubren las semanas elegidas (de lunes a domingo). */
export function rangoDeSemanas(semanas: readonly string[]): { desde: string; hasta: string } | null {
  if (semanas.length === 0) return null;
  const ordenadas = [...semanas].sort();
  const primera = ordenadas[0];
  const ultima = ordenadas[ordenadas.length - 1];
  if (primera === undefined || ultima === undefined) return null;
  return { desde: primera, hasta: sumarDias(ultima, 6) };
}

/**
 * Matriz comisión × semana: cuántos snapshots aplicados hubo en cada semana (el corte cuenta en la
 * semana de su día local). Las semanas fuera del periodo (o posteriores al cierre de la comisión) quedan
 * sin celda. Una comisión activa sin corte dentro de su umbral de frescura figura como desactualizada.
 */
export function construirCobertura(entrada: {
  comisiones: readonly ComisionCompleta[];
  cortes: readonly CorteAplicado[];
  ahora: Date;
  maxSemanas?: number;
}): CoberturaCargas {
  const { ahora, maxSemanas = 16 } = entrada;
  const ids = new Set(entrada.comisiones.map((c) => c.comision.id));
  const cuentaPorSemana = new Map<string, number>();
  const ultimoCorte = new Map<string, string>();
  let primeraSemana: string | null = null;
  for (const corte of entrada.cortes) {
    if (!ids.has(corte.comision_id)) continue;
    const semana = semanaDe(corte.fecha_corte);
    const clave = claveCelda(corte.comision_id, semana);
    cuentaPorSemana.set(clave, (cuentaPorSemana.get(clave) ?? 0) + 1);
    const previo = ultimoCorte.get(corte.comision_id);
    if (previo === undefined || corte.fecha_corte > previo) ultimoCorte.set(corte.comision_id, corte.fecha_corte);
    if (primeraSemana === null || semana < primeraSemana) primeraSemana = semana;
  }
  const semanaActual = semanaDe(ahora.toISOString());
  const desde = primeraSemana ?? semanaActual;
  const semanas: string[] = [];
  for (let s = desde; s <= semanaActual; s = sumarDias(s, 7)) semanas.push(s);
  const visibles = semanas.slice(-maxSemanas);

  const ordenadas = [...entrada.comisiones].sort(
    (a, b) => porNombre(a.materia.codigo, b.materia.codigo) || porNombre(a.comision.nombre, b.comision.nombre),
  );
  const filas: ItemEje[] = [];
  const celdas: Record<string, CeldaCalor> = {};
  const desactualizadas: ComisionDesactualizada[] = [];
  let maximo = 1;
  for (const c of ordenadas) {
    const id = c.comision.id;
    const corte = ultimoCorte.get(id) ?? null;
    const umbral = umbralFrescuraDias(c.dictado.umbrales);
    const vencida = c.comision.estado === 'activa' && (corte === null || ahora.getTime() - new Date(corte).getTime() > umbral * DIA_MS);
    const nombre = `${c.materia.codigo} · ${c.comision.nombre}`;
    if (vencida) desactualizadas.push({ comisionId: id, nombre, ultimoCorte: corte });
    filas.push({
      id,
      etiqueta: vencida ? `${nombre} — desactualizada (último corte ${corte === null ? 'ninguno' : formatearCorte(corte)})` : nombre,
    });
    const semanaInicio = lunesDe(c.periodo.inicio);
    const semanaFin = lunesDe(c.periodo.fin);
    const ultimaSemanaConCorte = corte === null ? null : semanaDe(corte);
    for (const semana of visibles) {
      if (semana < semanaInicio || semana > semanaFin) continue;
      if (c.comision.estado === 'cerrada' && (ultimaSemanaConCorte === null || semana > ultimaSemanaConCorte)) continue;
      const cantidad = cuentaPorSemana.get(claveCelda(id, semana)) ?? 0;
      maximo = Math.max(maximo, cantidad);
      celdas[claveCelda(id, semana)] =
        cantidad > 0 ? { valor: cantidad, texto: String(cantidad), nivel: 'ok' } : { valor: 0, texto: '0', nivel: 'aviso' };
    }
  }
  desactualizadas.sort((a, b) => porNombre(a.nombre, b.nombre));
  return {
    filas,
    columnas: visibles.map((s) => ({ id: s, etiqueta: `Sem. ${diaMes(s)}` })),
    celdas,
    desactualizadas,
    maximo,
  };
}
