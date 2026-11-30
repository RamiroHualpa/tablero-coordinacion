/**
 * Ayudas para las pruebas del núcleo, los datos y los filtros: seed demo leído del disco, cliente demo
 * listo, caché en memoria, envoltura de proveedores para hooks y vistas de ejemplo para el registro.
 * Ninguna se usa en el código de la aplicación.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentType, ReactNode } from 'react';
import { vi } from 'vitest';
import type { Mock } from 'vitest';
import { lazy } from 'react';
import { MemoryRouter } from 'react-router-dom';

import type { CacheDetalle } from '../datos/cache-idb';
import { ContextoCliente } from '../datos/cliente';
import type { ClienteDatos, Consulta, ErrorDatos, EventoAuth, RespuestaDatos, SesionAuth } from '../datos/cliente';
import { crearClienteDemo } from '../datos/cliente-demo';
import type { ClienteDemo, SeedDemo } from '../datos/cliente-demo';
import { ContextoDatos, ContextoUsuarioId, crearValorDatos } from '../datos/contexto';
import { ContextoEntorno } from '../datos/entorno';
import type { Entorno } from '../datos/entorno';
import type { FilasDetalle } from '../datos/tipos';
import type { DefinicionDeVista } from '../nucleo/registro';
import { tema } from '../nucleo/tema';

let semilla: SeedDemo | null = null;

/** Seed del modo demo (copia nueva cada vez: las pruebas pueden escribir). */
export function leerSeed(): SeedDemo {
  semilla ??= JSON.parse(readFileSync(resolve(import.meta.dirname, '../datos/demo/seed.json'), 'utf8')) as SeedDemo;
  return structuredClone(semilla);
}

export function entornoDemo(seed: SeedDemo): Entorno {
  const referencia = new Date(seed.meta.referencia);
  return { modo: 'demo', ahora: () => new Date(referencia), prefijo: 'demo-' };
}

export function crearDemo(perfil = 'admin'): { cliente: ClienteDemo; entorno: Entorno; seed: SeedDemo } {
  const seed = leerSeed();
  return { cliente: crearClienteDemo(seed, perfil), entorno: entornoDemo(seed), seed };
}

/** Caché en memoria con contadores, para probar aciertos y fallos sin IndexedDB. */
export function crearCacheEnMemoria(): CacheDetalle & {
  lecturas: number;
  aciertos: number;
  escrituras: number;
  purgas: string[];
  entradas: Map<string, FilasDetalle>;
} {
  const entradas = new Map<string, FilasDetalle>();
  const cache = {
    lecturas: 0,
    aciertos: 0,
    escrituras: 0,
    purgas: [] as string[],
    entradas,
    disponible: () => Promise.resolve(true),
    leer: (u: string, d: string, c: string, k: string) => {
      cache.lecturas += 1;
      const valor = entradas.get([u, d, c, k].join('|')) ?? null;
      if (valor !== null) cache.aciertos += 1;
      return Promise.resolve(valor);
    },
    guardar: (u: string, d: string, c: string, k: string, filas: FilasDetalle) => {
      cache.escrituras += 1;
      for (const clave of [...entradas.keys()]) {
        if (clave.startsWith(`${u}|${d}|`) && clave.endsWith(`|${k}`)) entradas.delete(clave);
      }
      entradas.set([u, d, c, k].join('|'), filas);
      return Promise.resolve();
    },
    purgarUsuario: (u: string) => {
      cache.purgas.push(u);
      for (const clave of [...entradas.keys()]) if (clave.startsWith(`${u}|`)) entradas.delete(clave);
      return Promise.resolve();
    },
    purgarTodo: () => {
      entradas.clear();
      return Promise.resolve();
    },
  };
  return cache;
}

export function crearClienteDeConsultasDePrueba(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: Infinity } } });
}

interface OpcionesEnvoltura {
  cliente: ClienteDatos;
  entorno: Entorno;
  cache?: CacheDetalle;
  usuarioId?: string | null;
  /** Ruta inicial con búsqueda (por ejemplo `/materia?carrera=TUP`). */
  ruta?: string;
  clienteDeConsultas?: QueryClient;
}

/** Envoltura para `renderHook` y `render`: Mantine, TanStack Query, datos, usuario y enrutador. */
export function crearEnvoltura(opciones: OpcionesEnvoltura): ({ children }: { children: ReactNode }) => ReactNode {
  const consultas = opciones.clienteDeConsultas ?? crearClienteDeConsultasDePrueba();
  const valor = crearValorDatos(opciones.cliente, opciones.entorno, opciones.cache);
  return function Envoltura({ children }: { children: ReactNode }) {
    return (
      <MantineProvider theme={tema} defaultColorScheme="light">
        <QueryClientProvider client={consultas}>
          <ContextoEntorno.Provider value={opciones.entorno}>
            <ContextoCliente.Provider value={opciones.cliente}>
              <ContextoDatos.Provider value={valor}>
                <ContextoUsuarioId.Provider value={opciones.usuarioId ?? null}>
                  <MemoryRouter initialEntries={[opciones.ruta ?? '/']}>{children}</MemoryRouter>
                </ContextoUsuarioId.Provider>
              </ContextoDatos.Provider>
            </ContextoCliente.Provider>
          </ContextoEntorno.Provider>
        </QueryClientProvider>
      </MantineProvider>
    );
  };
}

/** Definición de vista de ejemplo con su componente (carga diferida). */
export function vistaDePrueba(
  datos: Pick<DefinicionDeVista, 'id' | 'ruta' | 'titulo'> & Partial<DefinicionDeVista>,
  Contenido: ComponentType = () => <p>{`Contenido de ${datos.titulo}`}</p>,
): DefinicionDeVista {
  return {
    icono: null,
    orden: 10,
    componente: lazy(() => Promise.resolve({ default: Contenido })),
    ...datos,
  };
}

export interface ClienteControlable extends ClienteDatos {
  /** Tablas consultadas con `from`, en orden. */
  readonly llamadas: string[];
  /** Espías de la autenticación. */
  readonly espias: {
    ingresar: Mock<(correo: string, clave: string) => Promise<{ error: ErrorDatos | null }>>;
    cerrarSesion: Mock<() => Promise<void>>;
    pedirRecuperacion: Mock<(correo: string) => Promise<{ error: ErrorDatos | null }>>;
    intercambiarCodigo: Mock<(codigo: string) => Promise<{ error: ErrorDatos | null }>>;
    cambiarClave: Mock<(nueva: string) => Promise<{ error: ErrorDatos | null }>>;
  };
  readonly base: ClienteDemo;
  /** Fija o quita la sesión sin pasar por el formulario. */
  fijarSesion: (usuarioId: string | null) => void;
}

interface OpcionesControlable {
  /** Perfil de ejemplo del seed con el que trabaja (por omisión `admin`). */
  perfil?: string;
  /** Empieza con la sesión iniciada. */
  conSesion?: boolean;
  /** Contraseña que acepta `ingresar` (por omisión `clave-de-prueba`). */
  clave?: string;
  /** Modifica el seed antes de crear el cliente (por ejemplo quitar el perfil). */
  alterarSeed?: (seed: SeedDemo) => void;
  /** Resultado del canje del código de recuperación. */
  codigoValido?: boolean;
}

/**
 * Cliente de datos «real» (modo `real`) con datos del seed y una autenticación que las pruebas pueden
 * controlar: ingreso con una clave fija, cierre, recuperación y canje de código, todo con espías.
 */
export function crearClienteControlable(opciones: OpcionesControlable = {}): { cliente: ClienteControlable; entorno: Entorno } {
  const seed = leerSeed();
  opciones.alterarSeed?.(seed);
  const base = crearClienteDemo(seed, opciones.perfil ?? 'admin');
  const usuarioId = base.perfilActual().userId;
  const email = base.perfilActual().email;
  let sesion: string | null = opciones.conSesion === true ? usuarioId : null;
  const oyentes = new Set<(evento: EventoAuth, sesion: SesionAuth | null) => void>();
  const llamadas: string[] = [];
  const claveBuena = opciones.clave ?? 'clave-de-prueba';
  const sesionActual = (): SesionAuth | null => (sesion === null ? null : { usuario: { id: sesion, email } });

  type Resultado = Promise<{ error: ErrorDatos | null }>;
  const espias = {
    ingresar: vi.fn<(correo: string, clave: string) => Resultado>((_correo, clave) => {
      if (clave !== claveBuena) {
        return Promise.resolve({ error: { message: 'Invalid login credentials', code: 'invalid_credentials', esRed: false } });
      }
      sesion = usuarioId;
      return Promise.resolve({ error: null });
    }),
    cerrarSesion: vi.fn<() => Promise<void>>(() => {
      sesion = null;
      oyentes.forEach((cb) => {
        cb('salida', null);
      });
      return Promise.resolve();
    }),
    pedirRecuperacion: vi.fn<(correo: string) => Resultado>(() => Promise.resolve({ error: null })),
    intercambiarCodigo: vi.fn<(codigo: string) => Resultado>(() => {
      if (opciones.codigoValido === false) {
        return Promise.resolve({ error: { message: 'expired', code: 'otp_expired', esRed: false } });
      }
      sesion = usuarioId;
      return Promise.resolve({ error: null });
    }),
    cambiarClave: vi.fn<(nueva: string) => Resultado>(() => Promise.resolve({ error: null })),
  };

  const cliente: ClienteControlable = {
    modo: 'real',
    llamadas,
    espias,
    base,
    from: (tabla) => {
      llamadas.push(tabla);
      return base.from(tabla);
    },
    rpc: (nombre, argumentos) => base.rpc(nombre, argumentos),
    auth: {
      obtenerSesion: () => Promise.resolve(sesionActual()),
      ingresar: (correo, clave) => espias.ingresar(correo, clave),
      cerrarSesion: () => espias.cerrarSesion(),
      pedirRecuperacion: (correo) => espias.pedirRecuperacion(correo),
      intercambiarCodigo: (codigo) => espias.intercambiarCodigo(codigo),
      cambiarClave: (nueva) => espias.cambiarClave(nueva),
      alCambiar: (cb) => {
        oyentes.add(cb);
        return () => {
          oyentes.delete(cb);
        };
      },
    },
    fijarSesion: (id) => {
      sesion = id;
    },
  };
  return { cliente, entorno: { modo: 'real', ahora: () => new Date(seed.meta.referencia), prefijo: '' } };
}

export interface RegistroConsulta {
  tabla: string;
  /** `true` si es solo conteo (`head`). */
  head: boolean;
  /** Número de orden entre las consultas (no `head`) a esa misma tabla, desde 1. */
  numero: number;
}

export interface ClienteEspiado extends ClienteDatos {
  readonly consultas: RegistroConsulta[];
  /** Cantidad de consultas de datos (no `head`) a una tabla. */
  contar: (tabla: string) => number;
}

/**
 * Envuelve un cliente para registrar cada consulta ejecutada y, si se indica, hacerla fallar
 * (por ejemplo la tercera página de `resultado`).
 */
export function espiarCliente(
  cliente: ClienteDatos,
  fallar?: (info: RegistroConsulta) => ErrorDatos | null,
): ClienteEspiado {
  const consultas: RegistroConsulta[] = [];
  const contadores = new Map<string, number>();

  function envolver<T>(interna: Consulta<T>, tabla: string, estado: { head: boolean }): Consulta<T> {
    const reenviar =
      <A extends unknown[]>(metodo: (...args: A) => Consulta<T>) =>
      (...args: A): Consulta<T> =>
        envolver(metodo(...args), tabla, estado);
    const envuelta: Consulta<T> = {
      select: (columnas, opciones) => {
        if (opciones?.head === true) estado.head = true;
        return envolver(interna.select(columnas, opciones), tabla, estado);
      },
      eq: reenviar(interna.eq.bind(interna)),
      neq: reenviar(interna.neq.bind(interna)),
      gt: reenviar(interna.gt.bind(interna)),
      gte: reenviar(interna.gte.bind(interna)),
      lt: reenviar(interna.lt.bind(interna)),
      lte: reenviar(interna.lte.bind(interna)),
      in: reenviar(interna.in.bind(interna)),
      ilike: reenviar(interna.ilike.bind(interna)),
      is: reenviar(interna.is.bind(interna)),
      order: reenviar(interna.order.bind(interna)),
      range: reenviar(interna.range.bind(interna)),
      limit: reenviar(interna.limit.bind(interna)),
      insert: reenviar(interna.insert.bind(interna)),
      update: reenviar(interna.update.bind(interna)),
      upsert: reenviar(interna.upsert.bind(interna)),
      delete: reenviar(interna.delete.bind(interna)),
      maybeSingle: () => interna.maybeSingle(),
      then: (alCumplir, alRechazar) => {
        const numero = estado.head ? 0 : (contadores.get(tabla) ?? 0) + 1;
        if (!estado.head) contadores.set(tabla, numero);
        const registro: RegistroConsulta = { tabla, head: estado.head, numero };
        consultas.push(registro);
        const error = fallar?.(registro) ?? null;
        if (error !== null) {
          return Promise.resolve<RespuestaDatos<T[]>>({ data: null, error, count: null }).then(alCumplir, alRechazar);
        }
        return interna.then(alCumplir, alRechazar);
      },
    };
    return envuelta;
  }

  return {
    modo: cliente.modo,
    auth: cliente.auth,
    rpc: (nombre, argumentos) => cliente.rpc(nombre, argumentos),
    from: (tabla) => envolver(cliente.from(tabla), tabla, { head: false }),
    consultas,
    contar: (tabla) => consultas.filter((c) => c.tabla === tabla && !c.head).length,
  };
}
