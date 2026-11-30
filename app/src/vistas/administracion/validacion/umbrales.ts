/**
 * Umbrales por dictado, descritos de forma declarativa: de esta lista salen el formulario, las
 * validaciones y los valores por defecto. Las claves y los valores por defecto son los de
 * `umbrales_por_defecto()` (migración 20261203000100); una prueba los compara con la base real.
 * Las claves que no están en la lista se conservan intactas al guardar.
 */

export type TipoUmbral = 'dias' | 'entero' | 'fraccion' | 'tipos';

export interface CampoUmbral {
  clave: string;
  etiqueta: string;
  ayuda: string;
  tipo: TipoUmbral;
  porDefecto: number | string[];
  grupo: string;
}

export const TIPOS_CADENCIA_POSIBLES = ['tp', 'parcial', 'recuperatorio', 'tpi', 'cierre_unidad', 'cuestionario', 'otro'] as const;

export const CAMPOS_UMBRALES: readonly CampoUmbral[] = [
  { grupo: 'Actividad y riesgo', clave: 'dias_activo', etiqueta: 'Días para considerar activo', ayuda: 'Un alumno que abrió la materia dentro de estos días cuenta como activo.', tipo: 'dias', porDefecto: 14 },
  { grupo: 'Actividad y riesgo', clave: 'riesgo_racha', etiqueta: 'Vencidas seguidas sin entregar (riesgo)', ayuda: 'Racha de actividades vencidas seguidas sin entrega desde la que el alumno está en riesgo.', tipo: 'entero', porDefecto: 2 },
  { grupo: 'Actividad y riesgo', clave: 'riesgo_dias_aula', etiqueta: 'Días sin abrir el aula (riesgo)', ayuda: 'Días sin abrir la materia que ponen en riesgo a quien igual entró hace poco al campus.', tipo: 'dias', porDefecto: 7 },
  { grupo: 'Actividad y riesgo', clave: 'campus_reciente_dias', etiqueta: 'Días de acceso reciente al campus', ayuda: 'Un acceso al campus dentro de estos días se considera reciente (el alumno sigue entrando al campus).', tipo: 'dias', porDefecto: 7 },
  { grupo: 'Actividad y riesgo', clave: 'riesgo_dias_pendiente', etiqueta: 'Días con entregas pendientes (riesgo)', ayuda: 'Días sin abrir la materia que ponen en riesgo a quien tiene al menos una actividad vencida sin entregar.', tipo: 'dias', porDefecto: 14 },
  { grupo: 'Inactividad', clave: 'inactivo_dias', etiqueta: 'Días sin abrir para ser inactivo', ayuda: 'Días sin abrir la materia que, junto con no haber entregado las últimas vencidas, vuelven inactivo al alumno.', tipo: 'dias', porDefecto: 21 },
  { grupo: 'Inactividad', clave: 'inactivo_ultimas', etiqueta: 'Últimas actividades sin entregar (inactivo)', ayuda: 'Cantidad de las últimas actividades vencidas que el alumno debe haber dejado sin entregar para ser inactivo.', tipo: 'entero', porDefecto: 2 },
  { grupo: 'Inactividad', clave: 'inactivo_nunca_abrio_dias', etiqueta: 'Días desde el alta sin abrir nunca', ayuda: 'Días desde el inicio del periodo sin haber abierto nunca la materia (alumno inactivo).', tipo: 'dias', porDefecto: 21 },
  { grupo: 'Deserción', clave: 'ventana_matricula_inicial_dias', etiqueta: 'Ventana de matrícula inicial (días)', ayuda: 'Días desde el inicio del periodo hasta los que la matrícula cuenta como base inicial de la deserción.', tipo: 'dias', porDefecto: 21 },
  { grupo: 'Deserción', clave: 'desercion_aviso', etiqueta: 'Deserción: aviso', ayuda: 'Proporción de bajas e inactivos desde la que se avisa (0 a 1).', tipo: 'fraccion', porDefecto: 0.1 },
  { grupo: 'Deserción', clave: 'desercion_critica', etiqueta: 'Deserción: crítica', ayuda: 'Proporción desde la que la alerta es crítica (0 a 1).', tipo: 'fraccion', porDefecto: 0.15 },
  { grupo: 'Frescura y corrección', clave: 'frescura_aviso_dias', etiqueta: 'Frescura de los datos: aviso (días)', ayuda: 'Días sin un corte nuevo que generan un aviso.', tipo: 'dias', porDefecto: 7 },
  { grupo: 'Frescura y corrección', clave: 'frescura_critica_dias', etiqueta: 'Frescura de los datos: crítica (días)', ayuda: 'Días sin un corte nuevo que vuelven crítica la alerta.', tipo: 'dias', porDefecto: 14 },
  { grupo: 'Frescura y corrección', clave: 'correccion_aviso_dias', etiqueta: 'Demora de corrección: aviso (días)', ayuda: 'Días de espera de una entrega sin corregir que generan un aviso.', tipo: 'dias', porDefecto: 10 },
  { grupo: 'Frescura y corrección', clave: 'correccion_critica_dias', etiqueta: 'Demora de corrección: crítica (días)', ayuda: 'Días de espera sin corregir que vuelven crítica la alerta.', tipo: 'dias', porDefecto: 20 },
  { grupo: 'Entregas', clave: 'entrega_baja_pct', etiqueta: 'Entregas bajas: aviso', ayuda: 'Proporción de entregas por debajo de la cual se avisa (0 a 1).', tipo: 'fraccion', porDefecto: 0.5 },
  { grupo: 'Entregas', clave: 'entrega_baja_critica_pct', etiqueta: 'Entregas bajas: crítica', ayuda: 'Proporción por debajo de la cual la alerta es crítica; no puede superar al aviso (0 a 1).', tipo: 'fraccion', porDefecto: 0.25 },
  { grupo: 'Entregas', clave: 'entrega_baja_dias_previos', etiqueta: 'Días antes del vencimiento', ayuda: 'Cuántos días antes del vencimiento se evalúa la proporción de entregas de una actividad.', tipo: 'dias', porDefecto: 3 },
  { grupo: 'Saturación', clave: 'saturacion_pct', etiqueta: 'Saturación de un grupo', ayuda: 'Proporción de alumnos en riesgo sobre matriculados desde la que se avisa de saturación; suele indicar un dato roto (0 a 1).', tipo: 'fraccion', porDefecto: 0.9 },
  { grupo: 'Saturación', clave: 'saturacion_min_alumnos', etiqueta: 'Mínimo de alumnos para saturación', ayuda: 'Cantidad mínima de alumnos para evaluar la saturación.', tipo: 'entero', porDefecto: 8 },
  { grupo: 'Cadencia', clave: 'tipos_cadencia', etiqueta: 'Tipos de actividad de la cadencia', ayuda: 'Tipos de actividad que cuentan como vencidas para la racha y la inactividad.', tipo: 'tipos', porDefecto: ['tp', 'cierre_unidad'] },
];

export type ValorUmbral = number | string[];

/** Valores del formulario: texto por campo numérico y lista para los tipos. */
export type ValoresFormUmbrales = Record<string, string | string[]>;

/** Pares (aviso, crítica) donde la crítica no puede ser menor que el aviso. */
const PARES_AVISO_CRITICA: readonly (readonly [string, string, string])[] = [
  ['desercion_aviso', 'desercion_critica', 'La crítica debe ser mayor o igual que el aviso'],
  ['frescura_aviso_dias', 'frescura_critica_dias', 'La crítica debe ser mayor o igual que el aviso'],
  ['correccion_aviso_dias', 'correccion_critica_dias', 'La crítica debe ser mayor o igual que el aviso'],
];

export function porDefecto(): Record<string, ValorUmbral> {
  return Object.fromEntries(CAMPOS_UMBRALES.map((c) => [c.clave, Array.isArray(c.porDefecto) ? [...c.porDefecto] : c.porDefecto]));
}

function comoTexto(valor: unknown, campo: CampoUmbral): string | string[] {
  if (campo.tipo === 'tipos') {
    return Array.isArray(valor) ? (valor as unknown[]).filter((v): v is string => typeof v === 'string') : [...(campo.porDefecto as string[])];
  }
  const numero = typeof valor === 'number' ? valor : (campo.porDefecto as number);
  return String(numero);
}

/** Valores efectivos (los del dictado sobre los por defecto) como texto de formulario. */
export function formDesdeUmbrales(umbrales: Record<string, unknown>): ValoresFormUmbrales {
  return Object.fromEntries(CAMPOS_UMBRALES.map((c) => [c.clave, comoTexto(umbrales[c.clave], c)]));
}

/** Formulario con todos los valores por defecto. */
export function formPorDefecto(): ValoresFormUmbrales {
  return formDesdeUmbrales({});
}

/** Claves del documento que la lista no conoce (se conservan al guardar). */
export function clavesDesconocidas(umbrales: Record<string, unknown>): string[] {
  const conocidas = new Set(CAMPOS_UMBRALES.map((c) => c.clave));
  return Object.keys(umbrales).filter((k) => !conocidas.has(k));
}

function numeroDe(texto: string | string[] | undefined): number {
  return typeof texto === 'string' && texto.trim() !== '' ? Number(texto.replace(',', '.')) : Number.NaN;
}

/** Un mensaje por clave con problemas (vacío si el formulario es válido). */
export function validarFormUmbrales(valores: ValoresFormUmbrales): Record<string, string> {
  const errores: Record<string, string> = {};
  for (const campo of CAMPOS_UMBRALES) {
    const valor = valores[campo.clave];
    if (campo.tipo === 'tipos') {
      if (!Array.isArray(valor) || valor.length === 0) errores[campo.clave] = 'Elegí al menos un tipo de actividad';
      continue;
    }
    const n = numeroDe(valor);
    if (!Number.isFinite(n)) errores[campo.clave] = 'Ingresá un número';
    else if (campo.tipo === 'fraccion') {
      if (n < 0 || n > 1) errores[campo.clave] = 'Debe estar entre 0 y 1';
    } else if (!Number.isInteger(n) || n < 1) errores[campo.clave] = 'Debe ser un entero positivo';
  }
  for (const [aviso, critica, mensaje] of PARES_AVISO_CRITICA) {
    if (errores[aviso] !== undefined || errores[critica] !== undefined) continue;
    if (numeroDe(valores[critica]) < numeroDe(valores[aviso])) errores[critica] = mensaje;
  }
  if (errores.entrega_baja_pct === undefined && errores.entrega_baja_critica_pct === undefined) {
    if (numeroDe(valores.entrega_baja_critica_pct) > numeroDe(valores.entrega_baja_pct)) {
      errores.entrega_baja_critica_pct = 'La crítica no puede superar al aviso: es la proporción más baja';
    }
  }
  return errores;
}

/**
 * Documento de `umbrales` a guardar: conserva las claves desconocidas, mantiene las que el dictado ya
 * tenía, agrega las que el usuario tocó y las que difieren del valor por defecto. Con el formulario en
 * los valores por defecto y nada tocado, queda solo lo desconocido.
 */
export function umbralesDesdeForm(
  valores: ValoresFormUmbrales,
  actuales: Record<string, unknown>,
  tocadas: ReadonlySet<string>,
): Record<string, unknown> {
  const resultado: Record<string, unknown> = {};
  for (const clave of clavesDesconocidas(actuales)) resultado[clave] = actuales[clave];
  for (const campo of CAMPOS_UMBRALES) {
    const valor = valores[campo.clave];
    const convertido: ValorUmbral = campo.tipo === 'tipos' ? (Array.isArray(valor) ? valor : []) : numeroDe(valor);
    const defecto = campo.porDefecto;
    const igualAlDefecto = JSON.stringify(convertido) === JSON.stringify(defecto);
    if (campo.clave in actuales || tocadas.has(campo.clave) || !igualAlDefecto) resultado[campo.clave] = convertido;
  }
  return resultado;
}

/** Texto del cambio para la bitácora: «Umbrales: desercion_critica 0.15 → 0.2». */
export function resumenDeCambioUmbrales(antes: Record<string, unknown>, despues: Record<string, unknown>): string {
  const efectivosAntes = { ...porDefecto(), ...antes };
  const efectivosDespues = { ...porDefecto(), ...despues };
  const cambios: string[] = [];
  for (const clave of new Set([...Object.keys(efectivosAntes), ...Object.keys(efectivosDespues)])) {
    const a = JSON.stringify(efectivosAntes[clave]);
    const d = JSON.stringify(efectivosDespues[clave]);
    if (a !== d) cambios.push(`${clave} ${a} → ${d}`);
  }
  if (cambios.length === 0) return 'Umbrales: guardados sin cambios de valor';
  const texto = `Umbrales: ${cambios.slice(0, 4).join('; ')}`;
  return cambios.length > 4 ? `${texto} y ${String(cambios.length - 4)} más` : texto;
}
