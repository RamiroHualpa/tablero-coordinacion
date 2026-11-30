/**
 * Dimensiones y medidas derivadas de fechas. Zona horaria America/Argentina/Mendoza: UTC-3 fijo, porque
 * Argentina no tiene horario de verano (igual que `vistas/_lectura/fechas`).
 */

const HORA_MS = 3_600_000;
const DIA_MS = 86_400_000;
const DESFASE_MS = 3 * HORA_MS;

const FORMATO_DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Día de calendario (`AAAA-MM-DD`) en Mendoza de un instante ISO; `null` si la fecha no es válida. */
export function diaDeInstante(iso: string | null): string | null {
  if (iso === null) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t - DESFASE_MS).toISOString().slice(0, 10);
}

/** Mes (`AAAA-MM`) de un día `AAAA-MM-DD`. */
export function mesDeDia(dia: string): string {
  return dia.slice(0, 7);
}

/**
 * Semana ISO 8601 (`AAAA-Www`, de lunes a domingo) de un día `AAAA-MM-DD`. El año es el de la semana, no
 * el del día: el 1/1/2027 pertenece a la semana 53 de 2026.
 */
export function semanaIsoDeDia(dia: string): string | null {
  if (!FORMATO_DIA.test(dia)) return null;
  const fecha = new Date(`${dia}T00:00:00Z`);
  if (Number.isNaN(fecha.getTime())) return null;
  const diaDeSemana = (fecha.getUTCDay() + 6) % 7; // lunes = 0
  const jueves = new Date(fecha.getTime() + (3 - diaDeSemana) * DIA_MS);
  const primerJueves = new Date(Date.UTC(jueves.getUTCFullYear(), 0, 4));
  const desfase = (primerJueves.getUTCDay() + 6) % 7;
  const semana = 1 + Math.round(((jueves.getTime() - primerJueves.getTime()) / DIA_MS - 3 + desfase) / 7);
  return `${String(jueves.getUTCFullYear())}-W${String(semana).padStart(2, '0')}`;
}

/** Lo que se necesita de la fecha de vencimiento de una actividad (se calcula una vez por actividad). */
export interface DerivadasDeVencimiento {
  dia: string | null;
  semana: string | null;
  mes: string | null;
  /** Instante en milisegundos, para comparar sin volver a interpretar el texto. */
  instante: number | null;
}

export function derivarVencimiento(vence: string | null): DerivadasDeVencimiento {
  const dia = diaDeInstante(vence);
  const instante = vence === null ? null : Date.parse(vence);
  return {
    dia,
    semana: dia === null ? null : semanaIsoDeDia(dia),
    mes: dia === null ? null : mesDeDia(dia),
    instante: instante === null || Number.isNaN(instante) ? null : instante,
  };
}

/** Días entre el vencimiento y la entrega (negativo si entregó antes), con dos decimales. */
export function diasDeEntrega(entregadaEn: string | null, venceInstante: number | null): number | null {
  if (entregadaEn === null || venceInstante === null) return null;
  const t = Date.parse(entregadaEn);
  if (Number.isNaN(t)) return null;
  return Math.round(((t - venceInstante) / DIA_MS) * 100) / 100;
}
