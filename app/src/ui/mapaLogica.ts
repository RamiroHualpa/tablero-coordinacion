/** Clave de una celda del mapa de calor: `${filaId}|${columnaId}`. */
export function claveCelda(filaId: string, columnaId: string): string {
  return `${filaId}|${columnaId}`;
}

export interface ModificadoresClic {
  sumar: boolean;
}

/** `true` si el clic debe sumar a la selección (Ctrl, Mayús o Cmd). */
export function modificadoresDe(evento: { ctrlKey: boolean; shiftKey: boolean; metaKey: boolean }): ModificadoresClic {
  return { sumar: evento.ctrlKey || evento.shiftKey || evento.metaKey };
}
