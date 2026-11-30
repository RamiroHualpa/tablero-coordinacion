/* eslint-disable react-refresh/only-export-components -- ayuda de prueba: no se recarga en caliente */
/**
 * Montaje de las pruebas de la interfaz del Explorador (no se importa desde la aplicación): el cliente demo
 * con la sesión del perfil elegido, un enrutador en memoria con la ruta real y una sonda de la URL.
 */

import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import type { ReactElement } from 'react';

import type { ClienteDatos, ErrorDatos } from '../../../datos/cliente';
import { crearClienteDemo } from '../../../datos/cliente-demo';
import type { ClienteDemo, SeedDemo } from '../../../datos/cliente-demo';
import type { Capacidad, Rol } from '../../../datos/tipos';
import { ContextoSesion } from '../../../nucleo/sesion/contexto';
import type { ValorSesion } from '../../../nucleo/sesion/contexto';
import { crearCacheEnMemoria, crearEnvoltura, entornoDemo, espiarCliente, leerSeed } from '../../../pruebas/ayudas';
import type { ClienteEspiado, RegistroConsulta } from '../../../pruebas/ayudas';
import Explorador from '../Explorador';

export interface Montaje extends RenderResult {
  seed: SeedDemo;
  cliente: ClienteDemo;
  espiado: ClienteEspiado;
  usuarioId: string;
}

export interface OpcionesMontaje {
  perfil?: string;
  /** Ruta inicial con búsqueda (por ejemplo `/explorador?v=...`). */
  ruta?: string;
  fallar?: (info: RegistroConsulta) => ErrorDatos | null;
  alterarSeed?: (seed: SeedDemo) => void;
  /** Reutiliza un cliente demo (para seguir lo que hace una persona y lo que ve otra). */
  cliente?: ClienteDemo;
  /** Envuelve el cliente (por ejemplo para simular una cantidad de filas). */
  envolverCliente?: (cliente: ClienteDatos) => ClienteDatos;
}

/** Muestra la búsqueda de la URL actual (para comprobar `v=`, `c=`, filtros y selección). */
function Ubicacion() {
  const { search } = useLocation();
  return <output data-testid="ubicacion">{search}</output>;
}

export function montarExplorador(opciones: OpcionesMontaje = {}): Montaje {
  const seed = leerSeed();
  opciones.alterarSeed?.(seed);
  const cliente = opciones.cliente ?? crearClienteDemo(seed, opciones.perfil ?? 'admin');
  if (opciones.cliente !== undefined && opciones.perfil !== undefined) cliente.verComo(opciones.perfil);
  const espiado = espiarCliente(cliente, opciones.fallar);
  const usuarioId = cliente.perfilActual().userId;
  const clienteFinal = opciones.envolverCliente === undefined ? espiado : opciones.envolverCliente(espiado);
  const Envoltura = crearEnvoltura({
    cliente: clienteFinal,
    entorno: entornoDemo(seed),
    usuarioId,
    cache: crearCacheEnMemoria(),
    ruta: opciones.ruta ?? '/explorador',
  });
  const perfil = seed.tablas.perfil.find((p) => p.user_id === usuarioId);
  const rol: Rol = perfil?.rol ?? 'lectura';
  const capacidades: Capacidad[] = seed.tablas.rol_capacidad.filter((r) => r.rol === rol).map((r) => r.capacidad);
  const sesion: ValorSesion = {
    estado: {
      tipo: 'activa',
      usuario: { id: usuarioId, email: cliente.perfilActual().email },
      perfil: { rol, nombre: perfil?.nombre ?? 'Prueba' },
      alcances: seed.tablas.alcance.filter((a) => a.user_id === usuarioId),
      capacidades,
    },
    acciones: {
      ingresar: () => Promise.resolve({ error: null }),
      pedirRecuperacion: () => Promise.resolve({ error: null }),
      cambiarClave: () => Promise.resolve({ error: null }),
      cerrarSesion: () => Promise.resolve(),
      reintentar: () => undefined,
    },
  };
  const elemento: ReactElement = (
    <ContextoSesion.Provider value={sesion}>
      <Ubicacion />
      <Routes>
        <Route path="/explorador" element={<Explorador />} />
      </Routes>
    </ContextoSesion.Provider>
  );
  const resultado = render(elemento, { wrapper: Envoltura });
  return { ...resultado, seed, cliente, espiado: espiado, usuarioId };
}
