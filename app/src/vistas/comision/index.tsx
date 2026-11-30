import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';

/** Vista Comisión: padrón, matriz alumno × actividad, condiciones calculadas y contacto del docente. */
const definicion: DefinicionDeVista = {
  id: 'comision',
  ruta: '/comision/:comisionId?',
  titulo: 'Comisión',
  icono: <Icono nombre="comision" />,
  orden: 12,
  componente: lazy(() => import('./Comision')),
};

export default definicion;
