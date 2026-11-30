import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';

const definicion: DefinicionDeVista = {
  id: 'planificacion',
  ruta: '/planificacion',
  titulo: 'Planificación',
  icono: <Icono nombre="planificacion" />,
  orden: 30,
  componente: lazy(() => import('./Planificacion')),
};

export default definicion;
