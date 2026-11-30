/**
 * Sugeridor de claves de actividad a partir del título. Nunca se aplica solo: la vista lo muestra como
 * sugerencia y el usuario la acepta. Todo lo que no coincide con un patrón queda sin sugerencia.
 */

/** Título sin acentos, en minúsculas y con todo lo que no es letra o número reemplazado por un espacio. */
export function normalizarTitulo(titulo: string): string {
  return titulo
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Forma que debe cumplir toda clave de actividad. */
export const PATRON_CLAVE = /^[a-z][a-z0-9_]*$/;

const PATRON_INTEGRADOR = /\b(?:tpi|tp integrador|trabajo (?:practico )?integrador)\b/;
const PATRON_RECUPERATORIO = /\b(?:recuperatorio|recup)\b/;
const PATRON_UNIDAD = /\b(?:u|unidad)\s*(\d+)\b/;
const PATRON_TP = /\b(?:tp|trabajo practico)\b/;
const PATRON_TP_NUMERO = /\b(?:tp|trabajo practico)\s+(?:n\s+)?(\d+)\b/;
const PATRON_PARCIAL_DETRAS = /\bparcial\s+(?:n\s+)?(\d+)\b/;
const PATRON_PARCIAL_DELANTE = /\b(\d+)\s*(?:er|ro|do|to|vo|mo)?\s+parcial\b/;
const PATRON_P = /\bp\s*(\d+)\b/;

function numeroDeParcial(normalizado: string): string | null {
  return (
    PATRON_PARCIAL_DETRAS.exec(normalizado)?.[1] ??
    PATRON_PARCIAL_DELANTE.exec(normalizado)?.[1] ??
    PATRON_P.exec(normalizado)?.[1] ??
    null
  );
}

/**
 * Clave sugerida para un título, o `null` si ningún patrón coincide:
 * `tpi` (integrador), `rec_p<n>` (recuperatorio del parcial n), `tp_u<n>` (TP con unidad), `tp_<n>`,
 * `p<n>` (parcial n).
 */
export function sugerirClave(titulo: string): string | null {
  const normalizado = normalizarTitulo(titulo);
  if (normalizado === '') return null;
  if (PATRON_INTEGRADOR.test(normalizado)) return 'tpi';
  if (PATRON_RECUPERATORIO.test(normalizado)) {
    const numero = numeroDeParcial(normalizado);
    return numero === null ? null : `rec_p${numero}`;
  }
  if (PATRON_TP.test(normalizado)) {
    const unidad = PATRON_UNIDAD.exec(normalizado)?.[1];
    if (unidad !== undefined) return `tp_u${unidad}`;
    const numero = PATRON_TP_NUMERO.exec(normalizado)?.[1];
    return numero === undefined ? null : `tp_${numero}`;
  }
  const parcial = numeroDeParcial(normalizado);
  return parcial === null ? null : `p${parcial}`;
}
