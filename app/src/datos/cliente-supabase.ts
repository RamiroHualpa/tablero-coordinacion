/**
 * Adaptador de supabase-js a `ClienteDatos`. Es el ÚNICO archivo (junto con su prueba) que importa
 * `@supabase/supabase-js`. Usa PKCE y no detecta la sesión en la URL: el retorno de recuperación de
 * contraseña llega como `?code=` antes del `#` y el intercambio se hace a mano (ver `nucleo/sesion`).
 * Nunca llama a `signUp` ni usa la clave `service_role`.
 */

import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

import type {
  ClienteAuth,
  ClienteDatos,
  Consulta,
  ErrorDatos,
  EventoAuth,
  OpcionesOrden,
  OpcionesSelect,
  RespuestaDatos,
  SesionAuth,
  ValorFiltro,
} from './cliente';
import type { NombreTabla, TablasDatos } from './tipos';

interface ErrorCrudo {
  message: string;
  code?: string | null | undefined;
  status?: number | undefined;
}

function aErrorDatos(error: ErrorCrudo): ErrorDatos {
  const code = error.code === undefined || error.code === null || error.code === '' ? null : error.code;
  // PostgREST siempre informa un código; sin código (ni estado HTTP) no hubo respuesta del servidor.
  const esRed = code === null && (error.status === undefined || error.status === 0);
  return { message: error.message, code, esRed };
}

interface RespuestaCruda<T> {
  data: T | null;
  error: ErrorCrudo | null;
  count?: number | null;
}

function aRespuesta<T>(cruda: RespuestaCruda<T>): RespuestaDatos<T> {
  return {
    data: cruda.data,
    error: cruda.error === null ? null : aErrorDatos(cruda.error),
    count: cruda.count ?? null,
  };
}

/** Subconjunto del constructor de consultas de postgrest-js que usa el adaptador. */
interface ConstructorCrudo {
  select: (columnas?: string, opciones?: OpcionesSelect) => ConstructorCrudo;
  eq: (columna: string, valor: ValorFiltro) => ConstructorCrudo;
  neq: (columna: string, valor: ValorFiltro) => ConstructorCrudo;
  gt: (columna: string, valor: string | number) => ConstructorCrudo;
  gte: (columna: string, valor: string | number) => ConstructorCrudo;
  lt: (columna: string, valor: string | number) => ConstructorCrudo;
  lte: (columna: string, valor: string | number) => ConstructorCrudo;
  in: (columna: string, valores: readonly ValorFiltro[]) => ConstructorCrudo;
  ilike: (columna: string, patron: string) => ConstructorCrudo;
  is: (columna: string, valor: null | boolean) => ConstructorCrudo;
  order: (columna: string, opciones?: OpcionesOrden) => ConstructorCrudo;
  range: (desde: number, hasta: number) => ConstructorCrudo;
  limit: (cantidad: number) => ConstructorCrudo;
  insert: (valores: unknown) => ConstructorCrudo;
  update: (valores: unknown) => ConstructorCrudo;
  upsert: (valores: unknown, opciones?: { onConflict?: string }) => ConstructorCrudo;
  delete: () => ConstructorCrudo;
  maybeSingle: () => PromiseLike<RespuestaCruda<unknown>>;
  then: PromiseLike<RespuestaCruda<unknown[]>>['then'];
}

function envolver<T>(constructor: ConstructorCrudo): Consulta<T> {
  const consulta: Consulta<T> = {
    select: (columnas, opciones) => envolver<T>(constructor.select(columnas, opciones)),
    eq: (c, v) => envolver<T>(constructor.eq(c, v)),
    neq: (c, v) => envolver<T>(constructor.neq(c, v)),
    gt: (c, v) => envolver<T>(constructor.gt(c, v)),
    gte: (c, v) => envolver<T>(constructor.gte(c, v)),
    lt: (c, v) => envolver<T>(constructor.lt(c, v)),
    lte: (c, v) => envolver<T>(constructor.lte(c, v)),
    in: (c, v) => envolver<T>(constructor.in(c, v)),
    ilike: (c, p) => envolver<T>(constructor.ilike(c, p)),
    is: (c, v) => envolver<T>(constructor.is(c, v)),
    order: (c, o) => envolver<T>(constructor.order(c, o)),
    range: (d, h) => envolver<T>(constructor.range(d, h)),
    limit: (n) => envolver<T>(constructor.limit(n)),
    insert: (v) => envolver<T>(constructor.insert(v)),
    update: (v) => envolver<T>(constructor.update(v)),
    upsert: (v, o) => envolver<T>(constructor.upsert(v, o)),
    delete: () => envolver<T>(constructor.delete()),
    maybeSingle: () => ({
      then: <R1 = RespuestaDatos<T>, R2 = never>(
        alCumplir?: ((valor: RespuestaDatos<T>) => R1 | PromiseLike<R1>) | null,
        alRechazar?: ((motivo: unknown) => R2 | PromiseLike<R2>) | null,
      ) =>
        Promise.resolve(constructor.maybeSingle())
          .then(
            (cruda) => aRespuesta(cruda as RespuestaCruda<T>),
            (e: unknown): RespuestaDatos<T> => ({
              data: null,
              error: { message: e instanceof Error ? e.message : 'Error de red', code: null, esRed: true },
              count: null,
            }),
          )
          .then(alCumplir, alRechazar),
    }),
    then: (alCumplir, alRechazar) =>
      // Los errores de red de supabase-js llegan en `error`; si algo lanza, se informa como error de red.
      Promise.resolve(constructor)
        .then(
          (cruda) => aRespuesta(cruda as unknown as RespuestaCruda<T[]>),
          (e: unknown): RespuestaDatos<T[]> => ({
            data: null,
            error: { message: e instanceof Error ? e.message : 'Error de red', code: null, esRed: true },
            count: null,
          }),
        )
        .then(alCumplir, alRechazar),
  };
  return consulta;
}

function sesionDe(sesion: { user: { id: string; email?: string | undefined } } | null): SesionAuth | null {
  return sesion === null ? null : { usuario: { id: sesion.user.id, email: sesion.user.email ?? null } };
}

function crearAuth(cliente: SupabaseClient): ClienteAuth {
  return {
    obtenerSesion: async () => {
      const { data } = await cliente.auth.getSession();
      return sesionDe(data.session);
    },
    ingresar: async (email, clave) => {
      const { error } = await cliente.auth.signInWithPassword({ email, password: clave });
      return { error: error === null ? null : aErrorDatos(error) };
    },
    cerrarSesion: async () => {
      await cliente.auth.signOut();
    },
    pedirRecuperacion: async (email, redirectTo) => {
      const { error } = await cliente.auth.resetPasswordForEmail(email, { redirectTo });
      return { error: error === null ? null : aErrorDatos(error) };
    },
    intercambiarCodigo: async (codigo) => {
      const { error } = await cliente.auth.exchangeCodeForSession(codigo);
      return { error: error === null ? null : aErrorDatos(error) };
    },
    cambiarClave: async (nueva) => {
      const { error } = await cliente.auth.updateUser({ password: nueva });
      return { error: error === null ? null : aErrorDatos(error) };
    },
    alCambiar: (cb) => {
      const { data } = cliente.auth.onAuthStateChange((evento, sesion) => {
        const traducido: EventoAuth | null =
          evento === 'SIGNED_OUT'
            ? 'salida'
            : evento === 'PASSWORD_RECOVERY'
              ? 'recuperacion'
              : evento === 'SIGNED_IN'
                ? 'ingreso'
                : null;
        if (traducido !== null) cb(traducido, sesionDe(sesion));
      });
      return () => {
        data.subscription.unsubscribe();
      };
    },
  };
}

/** Crea el cliente real. `anonKey` es la clave pública `anon`: la seguridad la da RLS, no el secreto. */
export function crearClienteSupabase(url: string, anonKey: string): ClienteDatos {
  const cliente = createClient(url, anonKey, {
    auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true },
  });
  return {
    modo: 'real',
    from: <N extends NombreTabla>(tabla: N) =>
      envolver<TablasDatos[N]>(cliente.from(tabla) as unknown as ConstructorCrudo),
    rpc: <T>(nombre: string, argumentos?: Record<string, unknown>) => {
      const llamada = cliente.rpc(nombre, argumentos) as unknown as PromiseLike<RespuestaCruda<T>>;
      return Promise.resolve(llamada).then(
        (cruda) => aRespuesta(cruda),
        (e: unknown): RespuestaDatos<T> => ({
          data: null,
          error: { message: e instanceof Error ? e.message : 'Error de red', code: null, esRed: true },
          count: null,
        }),
      );
    },
    auth: crearAuth(cliente),
  };
}
