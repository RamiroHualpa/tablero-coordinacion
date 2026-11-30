import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';

const definicion: DefinicionDeVista = {
  id: 'simulador',
  ruta: '/simulador',
  titulo: 'Simulador',
  icono: <Icono nombre="simulador" />,
  orden: 31,
  componente: lazy(() => import('./Simulador')),
};

export default definicion;
