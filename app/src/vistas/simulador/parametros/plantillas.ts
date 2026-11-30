/**
 * Plantillas de reglas del change 6 (`contrato/reglas/plantillas/*.json`), empaquetadas con la aplicación.
 * Sirven de base de simulación cuando el dictado todavía no tiene reglas.
 */

export interface PlantillaDeReglas {
  id: string;
  nombre: string;
  descripcion: string;
  reglas: unknown;
}

const modulos = import.meta.glob<PlantillaDeReglas>('../../../../../contrato/reglas/plantillas/*.json', { eager: true, import: 'default' });

export const PLANTILLAS: readonly PlantillaDeReglas[] = Object.values(modulos)
  .map((p) => ({ id: p.id, nombre: p.nombre, descripcion: p.descripcion, reglas: p.reglas }))
  .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
