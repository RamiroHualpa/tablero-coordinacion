import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';

const definicion: DefinicionDeVista = {
  id: 'materia',
  ruta: '/materia/:dictadoId?',
  titulo: 'Materia',
  icono: <Icono nombre="materia" />,
  orden: 11,
  componente: lazy(() => import('./Materia')),
};

export default definicion;
