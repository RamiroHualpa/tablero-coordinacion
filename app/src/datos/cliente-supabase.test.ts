import { beforeEach, describe, expect, it, vi } from 'vitest';

const registro = vi.hoisted((): { opciones: unknown; llamadas: string[] } => ({ opciones: undefined, llamadas: [] }));

vi.mock('@supabase/supabase-js', () => {
  /** Constructor encadenable y «thenable», como el de postgrest-js. */
  function constructor(respuesta: unknown) {
    const c: Record<string, unknown> = {};
    for (const metodo of ['select', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'ilike', 'is', 'order', 'range', 'limit', 'insert', 'update', 'upsert', 'delete']) {
      c[metodo] = (...args: unknown[]) => {
        registro.llamadas.push(`${metodo}(${args.filter((a) => a !== undefined).map((a) => JSON.stringify(a)).join(',')})`);
        return c;
      };
    }
    c.maybeSingle = () => Promise.resolve({ data: { id: 1 }, error: null });
    c.then = (cumple: (v: unknown) => unknown, rechaza: (e: unknown) => unknown) => Promise.resolve(respuesta).then(cumple, rechaza);
    return c;
  }
  return {
    createClient: (_url: string, _clave: string, opciones: unknown) => {
      registro.opciones = opciones;
      return {
        from: (tabla: string) => {
          registro.llamadas.push(`from(${tabla})`);
          return constructor(tabla === 'rota' ? { data: null, error: { message: 'boom', code: '42501' }, count: null } : tabla === 'red' ? { data: null, error: { message: 'Failed to fetch', code: '' }, count: null } : { data: [{ id: 'a' }], error: null, count: 1 });
        },
        rpc: (nombre: string) => Promise.resolve({ data: [{ nombre }], error: null }),
        auth: {
          getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1', email: 'a@example.edu' } } } }),
          signInWithPassword: () => Promise.resolve({ error: { message: 'Invalid login credentials', code: 'invalid_credentials' } }),
          signOut: () => Promise.resolve({}),
          resetPasswordForEmail: (...args: unknown[]) => {
            registro.llamadas.push(`resetPasswordForEmail(${JSON.stringify(args)})`);
            return Promise.resolve({ error: null });
          },
          exchangeCodeForSession: (codigo: string) => {
            registro.llamadas.push(`exchangeCodeForSession(${codigo})`);
            return Promise.resolve({ error: null });
          },
          updateUser: () => Promise.resolve({ error: null }),
          onAuthStateChange: (cb: (evento: string, sesion: unknown) => void) => {
            cb('SIGNED_OUT', null);
            return { data: { subscription: { unsubscribe: () => undefined } } };
          },
        },
      };
    },
  };
});

const { crearClienteSupabase } = await import('./cliente-supabase');

beforeEach(() => {
  registro.llamadas.length = 0;
});

describe('adaptador de supabase-js', () => {
  it('usa PKCE, no detecta la sesión en la URL y no expone signUp', () => {
    const cliente = crearClienteSupabase('https://proyecto.example.edu', 'anon-publica');
    expect(registro.opciones).toMatchObject({ auth: { flowType: 'pkce', detectSessionInUrl: false } });
    expect(Object.keys(cliente.auth).sort()).toEqual(
      ['alCambiar', 'cambiarClave', 'cerrarSesion', 'ingresar', 'intercambiarCodigo', 'obtenerSesion', 'pedirRecuperacion'].sort(),
    );
    expect(cliente.modo).toBe('real');
  });

  it('encadena los filtros y devuelve la misma forma de datos', async () => {
    const cliente = crearClienteSupabase('https://p.example.edu', 'k');
    const r = await cliente.from('comision').select('*', { count: 'exact' }).eq('dictado_id', 'd1').order('id').range(0, 9);
    expect(r).toEqual({ data: [{ id: 'a' }], error: null, count: 1 });
    expect(registro.llamadas).toEqual(['from(comision)', 'select("*",{"count":"exact"})', 'eq("dictado_id","d1")', 'order("id")', 'range(0,9)']);
    const una = await cliente.from('comision').select('*').maybeSingle();
    expect(una.data).toEqual({ id: 1 });
  });

  it('normaliza los errores: de la base con su código y de red con esRed', async () => {
    const cliente = crearClienteSupabase('https://p.example.edu', 'k');
    expect((await cliente.from('rota' as 'carrera').select('*')).error).toEqual({ message: 'boom', code: '42501', esRed: false });
    expect((await cliente.from('red' as 'carrera').select('*')).error).toEqual({ message: 'Failed to fetch', code: null, esRed: true });
  });

  it('la autenticación traduce sesión, errores y eventos', async () => {
    const cliente = crearClienteSupabase('https://p.example.edu', 'k');
    expect(await cliente.auth.obtenerSesion()).toEqual({ usuario: { id: 'u1', email: 'a@example.edu' } });
    expect((await cliente.auth.ingresar('a@example.edu', 'mala')).error?.code).toBe('invalid_credentials');
    const eventos: string[] = [];
    cliente.auth.alCambiar((e) => eventos.push(e))();
    expect(eventos).toEqual(['salida']);
    await cliente.auth.pedirRecuperacion('a@example.edu', 'https://sitio.example.edu/tablero/');
    await cliente.auth.intercambiarCodigo('abc');
    expect(registro.llamadas).toContain('resetPasswordForEmail(["a@example.edu",{"redirectTo":"https://sitio.example.edu/tablero/"}])');
    expect(registro.llamadas).toContain('exchangeCodeForSession(abc)');
  });

  it('rpc devuelve la misma forma', async () => {
    const cliente = crearClienteSupabase('https://p.example.edu', 'k');
    expect(await cliente.rpc('perfiles_del_alcance')).toEqual({ data: [{ nombre: 'perfiles_del_alcance' }], error: null, count: null });
  });
});
