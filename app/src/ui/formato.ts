/** Formatos de presentación. Zona horaria de visualización: America/Argentina/Mendoza. */

export const ZONA_HORARIA = 'America/Argentina/Mendoza';

const FORMATO_ENTERO = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

export function formatearEntero(valor: number | null | undefined): string {
  return valor === null || valor === undefined || !Number.isFinite(valor) ? '—' : FORMATO_ENTERO.format(valor);
}

/**
 * Porcentaje. Acepta una fracción (0..1) por omisión; con `escala: 'porcentaje'` el valor ya está en 0..100.
 */
export function formatearPorcentaje(
  valor: number | null | undefined,
  opciones: { decimales?: number; escala?: 'fraccion' | 'porcentaje' } = {},
): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  const { decimales = 1, escala = 'fraccion' } = opciones;
  const numero = escala === 'fraccion' ? valor * 100 : valor;
  return `${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: decimales }).format(numero)} %`;
}

function partes(fecha: Date): Record<string, string> {
  const formato = new Intl.DateTimeFormat('es-AR', {
    timeZone: ZONA_HORARIA,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const resultado: Record<string, string> = {};
  for (const parte of formato.formatToParts(fecha)) resultado[parte.type] = parte.value;
  return resultado;
}

function comoFecha(valor: string | Date): Date | null {
  const fecha = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/** `28/11 10:00` en hora de Mendoza; `—` si la fecha no es válida. */
export function formatearCorte(valor: string | Date | null | undefined): string {
  if (valor === null || valor === undefined) return '—';
  const fecha = comoFecha(valor);
  if (fecha === null) return '—';
  const p = partes(fecha);
  return `${p.day ?? ''}/${p.month ?? ''} ${p.hour ?? ''}:${p.minute ?? ''}`;
}

/** `28/11/2026 10:00`. */
export function formatearFechaHora(valor: string | Date | null | undefined): string {
  if (valor === null || valor === undefined) return '—';
  const fecha = comoFecha(valor);
  if (fecha === null) return '—';
  const p = partes(fecha);
  return `${p.day ?? ''}/${p.month ?? ''}/${p.year ?? ''} ${p.hour ?? ''}:${p.minute ?? ''}`;
}

/** Desfase de la zona de visualización respecto de UTC en esa fecha, por ejemplo `UTC-03:00`. */
export function desfaseZona(valor: string | Date = new Date()): string {
  const fecha = comoFecha(valor) ?? new Date();
  const nombre = new Intl.DateTimeFormat('en-US', { timeZone: ZONA_HORARIA, timeZoneName: 'longOffset' })
    .formatToParts(fecha)
    .find((p) => p.type === 'timeZoneName')?.value;
  if (nombre === undefined || nombre === 'GMT') return 'UTC+00:00';
  return nombre.replace('GMT', 'UTC');
}
