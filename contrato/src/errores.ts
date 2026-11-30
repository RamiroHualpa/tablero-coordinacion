/** Códigos de error estables (catálogo completo y descripciones en `contrato/codigos.json`). */
export type CodigoError =
  | 'VERSION_NO_SOPORTADA'
  | 'JSON_INVALIDO'
  | 'ESQUEMA'
  | 'ACTIVIDAD_DUPLICADA'
  | 'COMISION_DUPLICADA'
  | 'ALUMNO_DUPLICADO'
  | 'DOCENTE_DUPLICADO'
  | 'RESULTADO_DUPLICADO'
  | 'RESULTADO_ACTIVIDAD_INEXISTENTE'
  | 'MATRIZ_INCOMPLETA'
  | 'RESULTADO_INCOHERENTE'
  | 'NOTA_FUERA_DE_RANGO'
  | 'ESCALA_INCOHERENTE'
  | 'FECHA_INVALIDA'
  | 'FECHA_POSTERIOR_AL_CORTE'
  | 'ACCESO_INCOHERENTE'
  | 'NUMERO_NO_SOPORTADO'
  | 'TEXTO_NO_NORMALIZADO'
  | 'HASH_NO_COINCIDE'
  | 'SNAPSHOT_DEMASIADO_GRANDE'
  | 'EXTENSIONES_DEMASIADO_GRANDES';

/** Un error de validación: código estable, ruta (JSON Pointer, vacía para la raíz) y mensaje. */
export interface ErrorValidacion {
  codigo: CodigoError;
  ruta: string;
  mensaje: string;
  /** Solo en errores `ESQUEMA`: palabra clave del esquema que se incumplió. */
  keyword?: string;
}

export interface ResultadoValidacion {
  valido: boolean;
  errores: ErrorValidacion[];
}

/** JSON Pointer (RFC 6901) de una lista de claves e índices; vacío para la raíz. */
export function puntero(partes: readonly (string | number)[]): string {
  return partes
    .map((parte) => '/' + String(parte).replaceAll('~', '~0').replaceAll('/', '~1'))
    .join('');
}

export function resultado(errores: ErrorValidacion[]): ResultadoValidacion {
  return { valido: errores.length === 0, errores };
}
