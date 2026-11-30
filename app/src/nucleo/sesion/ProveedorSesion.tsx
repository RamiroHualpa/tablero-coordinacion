import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { useCliente } from '../../datos/cliente';
import type { ErrorDatos } from '../../datos/cliente';
import { ContextoUsuarioId, useDatos } from '../../datos/contexto';
import type { Perfil } from '../../datos/tipos';
import { ContextoSesion } from './contexto';
import type { AccionesSesion, EstadoSesion, UsuarioSesion, ValorSesion } from './contexto';

/** Cada código de recuperación se canjea una sola vez (el modo estricto de React monta dos veces). */
const intercambios = new Map<string, Promise<{ error: ErrorDatos | null }>>();

function codigoDeLaUrl(): string | null {
  return new URLSearchParams(window.location.search).get('code');
}

/** Quita `?code=` de la URL sin tocar el hash (la ruta del `HashRouter`). */
function limpiarCodigoDeLaUrl(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
  window.history.replaceState(window.history.state as unknown, '', `${url.pathname}${url.search}${url.hash}`);
}

const MENSAJE_CREDENCIALES = 'Email o contraseña incorrectos';

interface Props {
  children: ReactNode;
  /** Cada cuánto se vuelve a leer el perfil para detectar una desactivación (por omisión 5 minutos). */
  intervaloPerfilMs?: number;
}

/**
 * Sesión de Supabase con PKCE, carga de `perfil` y `alcance` antes de mostrar cualquier vista y purga
 * de las cachés (TanStack Query e IndexedDB del usuario) al cerrar sesión, expirar o cambiar de usuario.
 */
export function ProveedorSesion({ children, intervaloPerfilMs = 5 * 60_000 }: Props) {
  const cliente = useCliente();
  const datos = useDatos();
  const consultas = useQueryClient();
  const [estado, setEstado] = useState<EstadoSesion>({ tipo: 'cargando' });
  const usuarioActual = useRef<string | null>(null);
  const enRecuperacion = useRef(false);

  const purgar = useCallback(
    async (usuarioId: string | null) => {
      consultas.clear();
      if (usuarioId !== null) await datos.purgarUsuario(usuarioId);
    },
    [consultas, datos],
  );

  const cargarPerfil = useCallback(
    async (usuario: UsuarioSesion) => {
      const perfil = await cliente.from('perfil').select('*').eq('user_id', usuario.id).maybeSingle();
      if (perfil.error !== null) {
        setEstado({ tipo: 'error', mensaje: perfil.error.message, esRed: perfil.error.esRed });
        return;
      }
      const fila: Perfil | null = perfil.data;
      if (!fila?.activo) {
        usuarioActual.current = usuario.id;
        setEstado({ tipo: 'sin_perfil', usuario, motivo: 'sin_perfil' });
        return;
      }
      const [alcances, capacidades] = await Promise.all([
        cliente.from('alcance').select('*').eq('user_id', usuario.id),
        cliente.from('rol_capacidad').select('*').eq('rol', fila.rol),
      ]);
      if (alcances.error !== null || capacidades.error !== null) {
        const e = alcances.error ?? capacidades.error;
        setEstado({ tipo: 'error', mensaje: e?.message ?? 'Error de lectura', esRed: e?.esRed ?? false });
        return;
      }
      usuarioActual.current = usuario.id;
      setEstado({
        tipo: 'activa',
        usuario,
        perfil: { rol: fila.rol, nombre: fila.nombre },
        alcances: alcances.data ?? [],
        capacidades: (capacidades.data ?? []).map((r) => r.capacidad),
      });
    },
    [cliente],
  );

  const arrancar = useCallback(async () => {
    const codigo = codigoDeLaUrl();
    if (codigo !== null) {
      enRecuperacion.current = true;
      let promesa = intercambios.get(codigo);
      if (promesa === undefined) {
        promesa = cliente.auth.intercambiarCodigo(codigo);
        intercambios.set(codigo, promesa);
      }
      const { error } = await promesa;
      limpiarCodigoDeLaUrl();
      if (error !== null) {
        enRecuperacion.current = false;
        setEstado({ tipo: 'codigo_invalido' });
      } else {
        setEstado({ tipo: 'recuperacion' });
      }
      return;
    }
    const sesion = await cliente.auth.obtenerSesion();
    if (sesion === null) {
      setEstado({ tipo: 'sin_sesion' });
      return;
    }
    await cargarPerfil(sesion.usuario);
  }, [cliente, cargarPerfil]);

  // Arranque y suscripción a los cambios de sesión.
  useEffect(() => {
    void Promise.resolve().then(arrancar);
    const cancelar = cliente.auth.alCambiar((evento, sesion) => {
      if (evento === 'salida') {
        const previo = usuarioActual.current;
        usuarioActual.current = null;
        enRecuperacion.current = false;
        void purgar(previo).then(() => {
          setEstado({ tipo: 'sin_sesion' });
        });
        return;
      }
      if (sesion === null || enRecuperacion.current) return;
      const previo = usuarioActual.current;
      if (previo !== null && previo !== sesion.usuario.id) {
        // Cambió el usuario en el mismo navegador: no puede leer nada del anterior.
        void purgar(previo).then(() => cargarPerfil(sesion.usuario));
        return;
      }
      if (previo === null) void cargarPerfil(sesion.usuario);
    });
    return cancelar;
  }, [cliente, arrancar, cargarPerfil, purgar]);

  const idActivo = estado.tipo === 'activa' ? estado.usuario.id : null;

  const cerrarSesion = useCallback(async () => {
    const previo = usuarioActual.current;
    await cliente.auth.cerrarSesion();
    usuarioActual.current = null;
    await purgar(previo);
    setEstado({ tipo: 'sin_sesion' });
  }, [cliente, purgar]);

  // Un perfil desactivado durante la sesión cierra la sesión y muestra el acceso pendiente.
  useEffect(() => {
    if (idActivo === null) return undefined;
    const temporizador = setInterval(() => {
      void (async () => {
        const respuesta = await cliente.from('perfil').select('*').eq('user_id', idActivo).maybeSingle();
        if (respuesta.error !== null) return;
        if (!respuesta.data?.activo) {
          const previo = usuarioActual.current;
          await cliente.auth.cerrarSesion();
          usuarioActual.current = null;
          await purgar(previo);
          setEstado({ tipo: 'sin_perfil', usuario: { id: idActivo, email: null }, motivo: 'desactivado' });
        }
      })();
    }, intervaloPerfilMs);
    return () => {
      clearInterval(temporizador);
    };
  }, [cliente, idActivo, intervaloPerfilMs, purgar]);

  const acciones = useMemo<AccionesSesion>(
    () => ({
      ingresar: async (email, clave) => {
        const { error } = await cliente.auth.ingresar(email.trim(), clave);
        if (error !== null) {
          return { error: error.esRed ? 'No se pudo conectar. Revisá tu conexión y probá de nuevo.' : MENSAJE_CREDENCIALES };
        }
        const sesion = await cliente.auth.obtenerSesion();
        if (sesion === null) return { error: MENSAJE_CREDENCIALES };
        await cargarPerfil(sesion.usuario);
        return { error: null };
      },
      pedirRecuperacion: async (email) => {
        const raiz = `${window.location.origin}${window.location.pathname}`;
        const { error } = await cliente.auth.pedirRecuperacion(email.trim(), raiz);
        // El mensaje es el mismo exista o no la cuenta; solo se informa si no hubo conexión.
        return { error: error?.esRed === true ? 'No se pudo conectar. Revisá tu conexión y probá de nuevo.' : null };
      },
      cambiarClave: async (nueva) => {
        const { error } = await cliente.auth.cambiarClave(nueva);
        if (error !== null) return { error: 'No se pudo cambiar la contraseña. Pedí otro correo de recuperación.' };
        enRecuperacion.current = false;
        const sesion = await cliente.auth.obtenerSesion();
        if (sesion === null) setEstado({ tipo: 'sin_sesion' });
        else await cargarPerfil(sesion.usuario);
        return { error: null };
      },
      cerrarSesion,
      reintentar: () => {
        setEstado({ tipo: 'cargando' });
        void arrancar();
      },
    }),
    [cliente, cargarPerfil, cerrarSesion, arrancar],
  );

  const valor = useMemo<ValorSesion>(() => ({ estado, acciones }), [estado, acciones]);
  return (
    <ContextoSesion.Provider value={valor}>
      <ContextoUsuarioId.Provider value={idActivo}>{children}</ContextoUsuarioId.Provider>
    </ContextoSesion.Provider>
  );
}
