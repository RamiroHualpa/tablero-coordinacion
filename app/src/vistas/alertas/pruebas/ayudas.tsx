/**
 * Ayudas de las pruebas de la vista de alertas (no se importan desde la aplicación): montaje contra el cliente
 * demo con la sesión del perfil elegido y un enrutador con la ruta real de la vista.
 */

import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router-dom';

import type { ErrorDatos } from '../../../datos/cliente';
import { construirCatalogo } from '../../../datos/consultas/catalogo';
import type { Catalogo } from '../../../datos/consultas/catalogo';
import { crearClienteDemo } from '../../../datos/cliente-demo';
import type { ClienteDemo, SeedDemo } from '../../../datos/cliente-demo';
import type { Capacidad, Rol } from '../../../datos/tipos';
import { ContextoSesion } from '../../../nucleo/sesion/contexto';
import type { ValorSesion } from '../../../nucleo/sesion/contexto';
import { crearCacheEnMemoria, crearEnvoltura, entornoDemo, espiarCliente, leerSeed } from '../../../pruebas/ayudas';
import type { ClienteEspiado, RegistroConsulta } from '../../../pruebas/ayudas';
import '../datos/rpcDemo';

export interface Montaje extends RenderResult {
  seed: SeedDemo;
  cliente: ClienteDemo;
  espiado: ClienteEspiado;
  /** Id del usuario con el que se monta. */
  usuarioId: string;
}

export interface OpcionesMontaje {
  perfil?: string;
  /** Ruta inicial con búsqueda (por ejemplo `/alertas?a_nivel=critica`). */
  ruta?: string;
  fallar?: (info: RegistroConsulta) => ErrorDatos | null;
  alterarSeed?: (seed: SeedDemo) => void;
}

/** Monta un elemento dentro de la ruta `/alertas/:id?` con la sesión y los datos del perfil del seed. */
export function montar(elemento: ReactElement, opciones: OpcionesMontaje = {}): Montaje {
  const seed = leerSeed();
  opciones.alterarSeed?.(seed);
  const cliente = crearClienteDemo(seed, opciones.perfil ?? 'admin');
  const espiado = espiarCliente(cliente, opciones.fallar);
  const usuarioId = cliente.perfilActual().userId;
  const Envoltura = crearEnvoltura({
    cliente: espiado,
    entorno: entornoDemo(seed),
    usuarioId,
    cache: crearCacheEnMemoria(),
    ruta: opciones.ruta ?? '/alertas',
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
  const resultado = render(
    <ContextoSesion.Provider value={sesion}>
      <Routes>
        <Route path="/alertas/:id?" element={elemento} />
        <Route path="*" element={elemento} />
      </Routes>
    </ContextoSesion.Provider>,
    { wrapper: Envoltura },
  );
  return { ...resultado, seed, cliente, espiado, usuarioId };
}

/** Alertas vivas del seed (abierta o en revisión). */
export function vivasDelSeed(seed: SeedDemo): SeedDemo['tablas']['alerta'] {
  return seed.tablas.alerta.filter((a) => a.estado === 'abierta' || a.estado === 'en_revision');
}

/** Catálogo completo del seed (sin pasar por RLS), para las pruebas de lógica pura. */
export function catalogoDelSeed(seed: SeedDemo): Catalogo {
  const t = seed.tablas;
  return construirCatalogo({
    carreras: t.carrera,
    campus: t.campus,
    periodos: t.periodo,
    materias: t.materia,
    dictados: t.dictado,
    comisiones: t.comision,
    docentes: t.docente_comision,
  });
}
