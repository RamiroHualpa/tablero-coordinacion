import { useEffect, useState } from 'react';
import { HashRouter } from 'react-router-dom';

import { ProveedorDatos } from '../datos/ProveedorDatos';
import { Cargando } from '../ui';
import { arrancar } from './arranque';
import type { ResultadoArranque } from './arranque';
import { Enrutador } from './Enrutador';
import { ConfiguracionIncompleta } from './paginas/Pantallas';
import { Proveedores } from './Proveedores';
import { vistasRegistradas } from './registro';
import type { VistaRegistrada } from './registro';
import { ProveedorSesion } from './sesion/ProveedorSesion';

interface Props {
  /** Para las pruebas: resultado de arranque ya resuelto (si no, se calcula según el build). */
  arranque?: ResultadoArranque;
  /** Para las pruebas: vistas en lugar de las descubiertas en `app/src/vistas/`. */
  vistas?: readonly VistaRegistrada[];
  intervaloPerfilMs?: number;
}

function Arranque({ arranque, vistas, intervaloPerfilMs }: Props) {
  const [resultado, setResultado] = useState<ResultadoArranque | null>(arranque ?? null);
  useEffect(() => {
    if (arranque !== undefined) return;
    void arrancar().then(setResultado);
  }, [arranque]);

  if (resultado === null) return <Cargando etiqueta="Iniciando" />;
  if (resultado.tipo === 'incompleto') return <ConfiguracionIncompleta faltantes={resultado.faltantes} />;
  return (
    <ProveedorDatos cliente={resultado.cliente} entorno={resultado.entorno} {...(resultado.cache === undefined ? {} : { cache: resultado.cache })}>
      <ProveedorSesion {...(intervaloPerfilMs === undefined ? {} : { intervaloPerfilMs })}>
        <Enrutador vistas={vistas ?? vistasRegistradas} />
      </ProveedorSesion>
    </ProveedorDatos>
  );
}

/** `HashRouter`: cualquier ruta funciona en GitHub Pages sin configuración de servidor. */
export function Aplicacion(props: Props) {
  return (
    <Proveedores>
      <HashRouter>
        <Arranque {...props} />
      </HashRouter>
    </Proveedores>
  );
}
