import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';

/**
 * Explorador: tabla dinámica libre con gráfico asociado, vistas guardadas y exportación (CSV, XLSX y PNG).
 * La ruta es `/explorador` (con `?v=<id>` abre una vista guardada y con `?c=<configuración>`, una sin guardar).
 */
const definicion: DefinicionDeVista = {
  id: 'explorador',
  ruta: '/explorador',
  titulo: 'Explorador',
  icono: <Icono nombre="explorador" />,
  orden: 40,
  componente: lazy(() => import('./Explorador')),
};

export default definicion;
