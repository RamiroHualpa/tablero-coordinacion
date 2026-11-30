import type { ErrorObject } from 'ajv';

/** Forma de un validador standalone de ajv (solo tipos: no carga ajv en tiempo de ejecución). */
export interface ValidadorGenerado {
  (datos: unknown): boolean;
  errors?: ErrorObject[] | null;
}
