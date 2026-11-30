import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';
import './datos/rpcDemo';

/**
 * Vista Administración: catálogo, clasificación de actividades, reglas y umbrales por dictado, y
 * usuarios y alcances (solo administración). La ruta lleva la página como parámetro opcional
 * (`/administracion/catalogo`, `/actividades`, `/reglas`, `/usuarios`) para que la entrada aparezca en
 * el menú; una ruta con comodín no se muestra en él.
 */
const definicion: DefinicionDeVista = {
  id: 'administracion',
  ruta: '/administracion/:pagina?',
  titulo: 'Administración',
  icono: <Icono nombre="administracion" />,
  orden: 90,
  roles: ['admin', 'coordinacion_carrera'],
  componente: lazy(() => import('./Administracion')),
};

export default definicion;
