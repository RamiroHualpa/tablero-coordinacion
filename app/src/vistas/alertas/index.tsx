import { lazy } from 'react';

import type { DefinicionDeVista } from '../../nucleo/registro';
import { Icono } from '../../ui';
import { InsigniaAlertas } from './componentes/InsigniaAlertas';
import './datos/rpcDemo';

/**
 * Vista de gestión de alertas y bitácora (change 10). La ruta lleva un parámetro opcional en lugar de un
 * comodín (`/alertas/*`) porque una ruta con comodín no entra en el menú ni muestra la insignia: `/alertas`
 * es la bandeja, `/alertas/<id>` el detalle de una alerta y `/alertas/bitacora` la bitácora.
 * Importar `./datos/rpcDemo` registra el equivalente en memoria de `gestionar_alerta` para el modo demo.
 */
const definicion: DefinicionDeVista = {
  id: 'alertas',
  ruta: '/alertas/:id?',
  titulo: 'Alertas',
  icono: <Icono nombre="alertas" />,
  orden: 20,
  componente: lazy(() => import('./paginas/Alertas')),
  insignia: InsigniaAlertas,
};

export default definicion;
