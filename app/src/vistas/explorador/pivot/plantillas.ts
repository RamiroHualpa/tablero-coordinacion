/** Plantillas de inicio: configuraciones editables que arman una tabla útil con un clic. */

import { configVacia } from './config';
import type { ConfigPivot } from './config';

export interface Plantilla {
  id: string;
  titulo: string;
  descripcion: string;
  config: () => ConfigPivot;
}

export const PLANTILLAS: readonly Plantilla[] = [
  {
    id: 'entregas-comision-actividad',
    titulo: 'Entregas por comisión y actividad',
    descripcion: 'Porcentaje de entregadas por comisión y tipo de actividad.',
    config: () => ({
      ...configVacia('resultados'),
      filas: ['comision'],
      columnas: ['tipo_actividad'],
      medidas: [{ tipo: 'promedio', campo: 'es_entregada' }],
      color: { activo: true, medida: 0 },
    }),
  },
  {
    id: 'desercion-comision-semana',
    titulo: 'Deserción por comisión y semana',
    descripcion: 'Tasa de deserción de cada comisión semana a semana.',
    config: () => ({
      ...configVacia('indicadores'),
      filas: ['comision'],
      columnas: ['semana'],
      medidas: [{ tipo: 'promedio', campo: 'tasa_desercion' }],
      color: { activo: true, medida: 0 },
    }),
  },
  {
    id: 'aprobados-tipo-materia',
    titulo: 'Aprobados por tipo y materia',
    descripcion: 'Porcentaje de aprobadas por materia y tipo de actividad, sobre lo corregido.',
    config: () => ({
      ...configVacia('resultados'),
      filas: ['materia'],
      columnas: ['tipo_actividad'],
      medidas: [{ tipo: 'promedio', campo: 'es_aprobada' }],
      color: { activo: true, medida: 0 },
    }),
  },
];
