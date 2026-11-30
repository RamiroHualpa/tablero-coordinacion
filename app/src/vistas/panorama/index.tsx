import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';

const definicion: DefinicionDeVista = {
  id: 'panorama',
  ruta: '/',
  titulo: 'Panorama',
  icono: <Icono nombre="panorama" />,
  orden: 10,
  componente: lazy(() => import('./Panorama')),
};

export default definicion;
