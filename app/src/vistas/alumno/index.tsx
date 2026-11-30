import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';

/** Vista Alumno: búsqueda con mínimo de 3 caracteres y ficha por dictado. */
const definicion: DefinicionDeVista = {
  id: 'alumno',
  ruta: '/alumno/:alumnoId?',
  titulo: 'Alumno',
  icono: <Icono nombre="alumno" />,
  orden: 13,
  componente: lazy(() => import('./Alumno')),
};

export default definicion;
