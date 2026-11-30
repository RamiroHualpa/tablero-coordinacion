/**
 * Ayudas de prueba de Administración (no se importan desde la aplicación): montaje con sesión activa
 * derivada del seed, y lectura de las tablas del cliente demo para comprobar lo que se escribió.
 */

import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';

import type { ClienteDatos, ErrorDatos } from '../../../datos/cliente';
import { crearClienteDemo } from '../../../datos/cliente-demo';
import type { ClienteDemo, SeedDemo } from '../../../datos/cliente-demo';
import type { Capacidad, NombreTabla, TablasDatos } from '../../../datos/tipos';
import { ContextoSesion } from '../../../nucleo/sesion/contexto';
import type { ValorSesion } from '../../../nucleo/sesion/contexto';
import { crearCacheEnMemoria, crearEnvoltura, entornoDemo, espiarCliente, leerSeed } from '../../../pruebas/ayudas';
import type { ClienteEspiado, RegistroConsulta } from '../../../pruebas/ayudas';

export interface OpcionesMontaje {
  perfil?: string;
  ruta?: string;
  alterarSeed?: (seed: SeedDemo) => void;
  fallar?: (info: RegistroConsulta) => ErrorDatos | null;
}

export interface Montaje extends RenderResult {
  cliente: ClienteDemo;
  espiado: ClienteEspiado;
  seed: SeedDemo;
}

/** Valor de sesión activa para el usuario de un cliente demo (como lo arma `ProveedorSesion`). */
export function sesionDelDemo(cliente: ClienteDemo, seed: SeedDemo): ValorSesion {
  const { userId, email } = cliente.perfilActual();
  const perfil = seed.tablas.perfil.find((p) => p.user_id === userId);
  if (perfil === undefined) throw new Error('El perfil de prueba no está en el seed');
  const capacidades: Capacidad[] = seed.tablas.rol_capacidad.filter((r) => r.rol === perfil.rol).map((r) => r.capacidad);
  return {
    estado: {
      tipo: 'activa',
      usuario: { id: userId, email },
      perfil: { rol: perfil.rol, nombre: perfil.nombre },
      alcances: seed.tablas.alcance.filter((a) => a.user_id === userId),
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
}

export function montar(elemento: ReactElement, opciones: OpcionesMontaje = {}): Montaje {
  const seed = leerSeed();
  opciones.alterarSeed?.(seed);
  const cliente = crearClienteDemo(seed, opciones.perfil ?? 'admin');
  const espiado = espiarCliente(cliente, opciones.fallar);
  const Envoltura = crearEnvoltura({
    cliente: espiado,
    entorno: entornoDemo(seed),
    usuarioId: cliente.perfilActual().userId,
    cache: crearCacheEnMemoria(),
    ...(opciones.ruta === undefined ? {} : { ruta: opciones.ruta }),
  });
  const valor = sesionDelDemo(cliente, seed);
  const Completa = ({ children }: { children: ReactNode }): ReactNode => (
    <Envoltura>
      <ContextoSesion.Provider value={valor}>{children}</ContextoSesion.Provider>
    </Envoltura>
  );
  const resultado = render(elemento, { wrapper: Completa });
  return { ...resultado, cliente, espiado, seed };
}

/** Filas de una tabla del cliente demo tal como las ve el usuario actual. */
export async function filasDe<N extends NombreTabla>(cliente: ClienteDatos, tabla: N): Promise<TablasDatos[N][]> {
  const r = await cliente.from(tabla).select('*');
  if (r.error !== null || r.data === null) throw new Error(`No se pudo leer ${tabla}`);
  return r.data;
}
