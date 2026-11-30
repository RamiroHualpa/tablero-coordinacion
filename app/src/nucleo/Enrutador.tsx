import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

import { Cargando } from '../ui';
import { Layout } from './layout/Layout';
import { Acceso, RedirigirDesdeAcceso } from './paginas/Acceso';
import { AccesoPendiente, ErrorDeSesion, NoEncontrada, SinAcceso, SinVistas } from './paginas/Pantallas';
import { CodigoInvalido, NuevaClave, Olvide } from './paginas/Recuperacion';
import { puedeVerVista, rutaDeInicio } from './registro';
import type { VistaRegistrada } from './registro';
import { useEstadoSesion } from './sesion/contexto';

interface Props {
  vistas: readonly VistaRegistrada[];
}

/** Redirige al acceso conservando la ruta pedida (con sus filtros) para volver después de ingresar. */
function IrAlAcceso() {
  const { pathname, search } = useLocation();
  const pedida = `${pathname}${search}`;
  const destino = pedida === '/' ? '/acceso' : `/acceso?volver=${encodeURIComponent(pedida)}`;
  return <Navigate to={destino} replace />;
}

/**
 * Enrutado del tablero según el estado de la sesión: acceso y recuperación sin sesión, acceso pendiente
 * sin perfil activo y, con perfil activo, el layout con las vistas registradas. Una ruta desconocida muestra el 404.
 */
export function Enrutador({ vistas }: Props) {
  const { estado } = useEstadoSesion();

  switch (estado.tipo) {
    case 'cargando':
      return <Cargando etiqueta="Iniciando" />;
    case 'codigo_invalido':
      return <CodigoInvalido />;
    case 'recuperacion':
      return <NuevaClave />;
    case 'error':
      return <ErrorDeSesion />;
    case 'sin_perfil':
      return <AccesoPendiente />;
    case 'sin_sesion':
      return (
        <Routes>
          <Route path="/acceso" element={<Acceso />} />
          <Route path="/olvide" element={<Olvide />} />
          <Route path="*" element={<IrAlAcceso />} />
        </Routes>
      );
    case 'activa': {
      const inicio = rutaDeInicio(vistas, estado.perfil.rol);
      const hayRaiz = vistas.some((v) => v.ruta === '/');
      return (
        <Routes>
          <Route element={<Layout vistas={vistas} />}>
            {vistas.map((vista) => {
              const Componente = vista.componente;
              return (
                <Route
                  key={vista.id}
                  path={vista.ruta}
                  element={puedeVerVista(vista, estado.perfil.rol) ? <Componente /> : <SinAcceso />}
                />
              );
            })}
            {!hayRaiz && <Route path="/" element={inicio === '/' ? <SinVistas /> : <Navigate to={inicio} replace />} />}
            <Route path="/acceso" element={<RedirigirDesdeAcceso />} />
            <Route path="/olvide" element={<Navigate to="/" replace />} />
            <Route path="*" element={<NoEncontrada />} />
          </Route>
        </Routes>
      );
    }
  }
}
