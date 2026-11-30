/**
 * Fechas del contrato: existencia real en el calendario y comparación con tolerancia.
 *
 * No usa `Date` a propósito: la misma aritmética entera se escribe igual en Python y así los dos
 * validadores deciden lo mismo hasta en los bordes (año 1 a 9999, sin segundos intercalares).
 */

export interface Instante {
  /** Segundos desde 1970-01-01T00:00:00Z. */
  segundos: number;
  micros: number;
}

export const TOLERANCIA_SEGUNDOS = 300;

const FECHA =
  /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.([0-9]{1,6}))?(?:Z|([+-])([0-9]{2}):([0-9]{2}))$/;
const DIAS_POR_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function esBisiesto(anio: number): boolean {
  return anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
}

function diasDelMes(anio: number, mes: number): number {
  if (mes < 1 || mes > 12) return 0;
  return (DIAS_POR_MES[mes - 1] ?? 0) + (mes === 2 && esBisiesto(anio) ? 1 : 0);
}

/** Días desde 1970-01-01 de una fecha del calendario gregoriano (algoritmo de Hinnant). */
function diasDesdeEpoca(anio: number, mes: number, dia: number): number {
  const a = mes <= 2 ? anio - 1 : anio;
  const era = Math.floor(a / 400);
  const anioDeEra = a - era * 400;
  const diaDelAnio = Math.floor((153 * (mes + (mes > 2 ? -3 : 9)) + 2) / 5) + dia - 1;
  const diaDeEra =
    anioDeEra * 365 + Math.floor(anioDeEra / 4) - Math.floor(anioDeEra / 100) + diaDelAnio;
  return era * 146097 + diaDeEra - 719468;
}

/** Instante UTC de una fecha del contrato, o `null` si no existe en el calendario. */
export function parsearFecha(texto: string): Instante | null {
  const coincidencia = FECHA.exec(texto);
  if (coincidencia === null) return null;
  const [anio = 0, mes = 0, dia = 0, hora = 0, minuto = 0, segundo = 0] = coincidencia
    .slice(1, 7)
    .map(Number);
  const fraccion = coincidencia[7] ?? '';
  const signo = coincidencia[8];
  if (anio < 1 || dia < 1 || dia > diasDelMes(anio, mes) || hora > 23 || minuto > 59 || segundo > 59) {
    return null;
  }
  let desfase = 0;
  if (signo !== undefined) {
    const horasDesfase = Number(coincidencia[9]);
    const minutosDesfase = Number(coincidencia[10]);
    if (horasDesfase > 23 || minutosDesfase > 59) return null;
    desfase = (horasDesfase * 3600 + minutosDesfase * 60) * (signo === '+' ? 1 : -1);
  }
  const segundos =
    diasDesdeEpoca(anio, mes, dia) * 86400 + hora * 3600 + minuto * 60 + segundo - desfase;
  return { segundos, micros: fraccion === '' ? 0 : Number(fraccion.padEnd(6, '0')) };
}

/** Verdadero si `instante` supera a `referencia` en más de 300 segundos. */
export function excede(instante: Instante, referencia: Instante): boolean {
  const diferencia =
    (instante.segundos - referencia.segundos) * 1_000_000 + (instante.micros - referencia.micros);
  return diferencia > TOLERANCIA_SEGUNDOS * 1_000_000;
}
