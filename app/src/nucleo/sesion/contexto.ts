import { createContext, useContext } from 'react';

import type { Alcance, Capacidad, Rol } from '../../datos/tipos';

export interface UsuarioSesion {
  id: string;
  email: string | null;
}

export type EstadoSesion =
  | { tipo: 'cargando' }
  | { tipo: 'sin_sesion' }
  /** Volvió del correo de recuperación con un código válido: toca elegir contraseña nueva. */
  | { tipo: 'recuperacion' }
  /** El intercambio del código falló (vencido o ya usado). */
  | { tipo: 'codigo_invalido' }
  /** Autenticado pero sin perfil activo: no se consulta ningún dato. */
  | { tipo: 'sin_perfil'; usuario: UsuarioSesion; motivo: 'sin_perfil' | 'desactivado' }
  | { tipo: 'error'; mensaje: string; esRed: boolean }
  | { tipo: 'activa'; usuario: UsuarioSesion; perfil: { rol: Rol; nombre: string }; alcances: Alcance[]; capacidades: Capacidad[] };

export interface AccionesSesion {
  ingresar: (email: string, clave: string) => Promise<{ error: string | null }>;
  pedirRecuperacion: (email: string) => Promise<{ error: string | null }>;
  cambiarClave: (nueva: string) => Promise<{ error: string | null }>;
  cerrarSesion: () => Promise<void>;
  reintentar: () => void;
}

export interface ValorSesion {
  estado: EstadoSesion;
  acciones: AccionesSesion;
}

export const ContextoSesion = createContext<ValorSesion | null>(null);

export function useEstadoSesion(): ValorSesion {
  const valor = useContext(ContextoSesion);
  if (valor === null) throw new Error('useEstadoSesion requiere el proveedor de sesión');
  return valor;
}

export interface Sesion {
  usuario: UsuarioSesion;
  perfil: { rol: Rol; nombre: string };
  /** Alcances del usuario (carrera, dictado o comisión). El administrador no necesita alcances. */
  alcances: readonly Alcance[];
  /** ¿Tiene la capacidad? (`ingestar`, `catalogo_escribir`, `gestion_escribir`, `usuarios_administrar`). Es comodidad de interfaz: la seguridad la da RLS. */
  puede: (accion: Capacidad) => boolean;
  cerrarSesion: () => Promise<void>;
}

/**
 * Sesión del usuario con perfil activo. Solo se usa dentro de las vistas (el layout no las monta hasta
 * que hay un perfil activo); fuera de ahí lanza.
 */
export function useSesion(): Sesion {
  const { estado, acciones } = useEstadoSesion();
  if (estado.tipo !== 'activa') throw new Error('useSesion requiere una sesión con perfil activo');
  const capacidades = new Set(estado.capacidades);
  return {
    usuario: estado.usuario,
    perfil: estado.perfil,
    alcances: estado.alcances,
    puede: (accion) => capacidades.has(accion),
    cerrarSesion: acciones.cerrarSesion,
  };
}
