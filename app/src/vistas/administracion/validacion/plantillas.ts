/**
 * Plantillas de reglas de `contrato/reglas/plantillas/` (change 6), empaquetadas con la aplicación por
 * importación estática. Cargar una plantilla copia su contenido: no queda ningún vínculo posterior.
 */

import prog1 from '../../../../../contrato/reglas/plantillas/prog1-mendoza.json';
import prog2 from '../../../../../contrato/reglas/plantillas/prog2-tupad.json';
import prog3 from '../../../../../contrato/reglas/plantillas/prog3-rivadavia.json';
import prog4 from '../../../../../contrato/reglas/plantillas/prog4-tupad.json';
import type { ActividadCatalogo } from '../../../reglas';

export interface PlantillaDeReglas {
  id: string;
  nombre: string;
  descripcion: string;
  /** Actividades que la plantilla espera encontrar (clave, tipo, nota máxima, aprobación). */
  catalogo_sugerido: ActividadCatalogo[];
  reglas: unknown;
}

export const PLANTILLAS: readonly PlantillaDeReglas[] = [prog1, prog2, prog3, prog4] as unknown as PlantillaDeReglas[];

export function plantillaPorId(id: string): PlantillaDeReglas | undefined {
  return PLANTILLAS.find((p) => p.id === id);
}

/** Copia profunda de las reglas de una plantilla (para guardarlas sin compartir objetos). */
export function copiarReglasDePlantilla(id: string): unknown {
  const plantilla = plantillaPorId(id);
  return plantilla === undefined ? {} : structuredClone(plantilla.reglas);
}
