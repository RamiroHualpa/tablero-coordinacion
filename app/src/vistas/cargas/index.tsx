import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';

const definicion: DefinicionDeVista = {
  id: 'cargas',
  ruta: '/cargas',
  titulo: 'Cargas',
  icono: <Icono nombre="cargas" />,
  orden: 14,
  componente: lazy(() => import('./Cargas')),
};

export default definicion;
