/** Nombre del contrato de datos que los snapshots declaran en el campo `contrato`. */
export const NOMBRE_CONTRATO = 'seguimiento.snapshot';

export { calcularHash, canonizar } from './canonico';
export type { CodigoError, ErrorValidacion, ResultadoValidacion } from './errores';
export { ESQUEMAS, VERSIONES_SOPORTADAS } from './esquema';
export type {
  Actividad,
  Alumno,
  Campus,
  Comision,
  Dictado,
  Docente,
  Escala,
  Extensiones,
  Generado,
  Resultado,
  SeguimientoSnapshot,
} from './tipos.generado';
export { validar, validarTexto } from './validador';
