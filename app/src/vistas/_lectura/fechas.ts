/** Fechas de calendario (`AAAA-MM-DD`) para las vistas de lectura. Aritmética en UTC, sin horario de verano. */

const DIA_MS = 86_400_000;

/** Lunes de la semana de una fecha `AAAA-MM-DD`. */
export function lunesDe(fecha: string): string {
  const d = new Date(`${fecha.slice(0, 10)}T00:00:00Z`);
  const dia = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - dia * DIA_MS).toISOString().slice(0, 10);
}

/** Suma días a una fecha `AAAA-MM-DD`. */
export function sumarDias(fecha: string, dias: number): string {
  return new Date(new Date(`${fecha.slice(0, 10)}T00:00:00Z`).getTime() + dias * DIA_MS).toISOString().slice(0, 10);
}

/** Día de calendario en Mendoza (UTC-3 fijo, Argentina no tiene horario de verano) de un instante ISO. */
export function diaLocal(iso: string): string {
  return new Date(new Date(iso).getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

/** `16/11` a partir de `2026-11-16`. */
export function diaMes(fecha: string): string {
  return `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
}

export const porNombre = (a: string, b: string): number => a.localeCompare(b, 'es', { numeric: true });
