/**
 * Cliente de datos de PRUEBA sobre PGlite para `vista_guardada`, con lectura y escritura como un usuario
 * concreto y la RLS real de las migraciones. Las operaciones corren dentro de la transacción que abre
 * `como()` del arnés (siempre se revierte): `como(usuario)` cambia de identidad entre una operación y la
 * siguiente, así una sola prueba puede seguir lo que hace una persona y lo que ve otra.
 */

import type { Cliente } from '../../../../../supabase/pruebas/arnes';
import type { ClienteDatos, Consulta, ErrorDatos, OpcionesOrden, OpcionesSelect, RespuestaDatos, ValorFiltro } from '../../../datos/cliente';
import type { NombreTabla, TablasDatos } from '../../../datos/tipos';

const IDENTIFICADOR = /^[a-z_]+$/;
const ESCRITURA = new Set(['nombre', 'definicion', 'compartida', 'usuario_id']);

export interface ClienteVistasPglite extends ClienteDatos {
  /** Pasa a actuar como otro usuario (UUID de `auth.users`). */
  como: (usuario: string) => void;
}

function errorDe(e: unknown): ErrorDatos {
  const codigo = e instanceof Error ? (e as Error & { code?: unknown }).code : undefined;
  return { message: e instanceof Error ? e.message : String(e), code: typeof codigo === 'string' ? codigo : null, esRed: false };
}

export function crearClienteVistasPglite(c: Cliente, usuarioInicial: string): ClienteVistasPglite {
  let actual = usuarioInicial;
  let contador = 0;

  function consulta<T>(tabla: string): Consulta<T> {
    if (tabla !== 'vista_guardada') throw new Error('Este cliente de prueba solo conoce vista_guardada');
    const condiciones: string[] = [];
    const parametros: unknown[] = [];
    const orden: string[] = [];
    let operacion: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let valores: Record<string, unknown> | null = null;
    let devuelve = true;
    let limite: number | null = null;
    let opciones: OpcionesSelect = {};

    const param = (v: unknown): string => {
      parametros.push(v);
      return `$${String(parametros.length)}`;
    };
    const columna = (n: string): string => {
      if (!IDENTIFICADOR.test(n)) throw new Error(`Columna no válida: ${n}`);
      return `t.${n}`;
    };
    const valorSql = (n: string, v: unknown): string =>
      n === 'definicion' ? `${param(JSON.stringify(v))}::jsonb` : param(v);

    async function ejecutar(): Promise<RespuestaDatos<T[]>> {
      const punto = `vg_${String(++contador)}`;
      await c.exec(`SAVEPOINT ${punto}`);
      try {
        await c.cambiarA(actual);
        const donde = condiciones.length === 0 ? '' : ` WHERE ${condiciones.join(' AND ')}`;
        let filas: { fila: unknown }[];
        if (operacion === 'insert') {
          const entradas = Object.entries(valores ?? {});
          for (const [n] of entradas) if (!ESCRITURA.has(n)) throw new Error(`Columna no permitida: ${n}`);
          const sql = `INSERT INTO public.vista_guardada (${entradas.map(([n]) => n).join(', ')}) VALUES (${entradas.map(([n, v]) => valorSql(n, v)).join(', ')}) RETURNING to_jsonb(vista_guardada.*) AS fila`;
          filas = await c.query<{ fila: unknown }>(sql, parametros);
        } else if (operacion === 'update') {
          const entradas = Object.entries(valores ?? {});
          const sql = `UPDATE public.vista_guardada t SET ${entradas.map(([n, v]) => `${n} = ${valorSql(n, v)}`).join(', ')}${donde} RETURNING to_jsonb(t.*) AS fila`;
          filas = await c.query<{ fila: unknown }>(sql, parametros);
        } else if (operacion === 'delete') {
          filas = await c.query<{ fila: unknown }>(`DELETE FROM public.vista_guardada t${donde} RETURNING to_jsonb(t.*) AS fila`, parametros);
        } else {
          const ordenSql = orden.length === 0 ? '' : ` ORDER BY ${orden.join(', ')}`;
          const lim = limite === null ? '' : ` LIMIT ${String(limite)}`;
          const conteo = opciones.count === 'exact' ? await c.valor<number>(`SELECT count(*)::int FROM public.vista_guardada t${donde}`, parametros) : null;
          if (opciones.head === true) {
            await c.exec(`RELEASE SAVEPOINT ${punto}`);
            return { data: null, error: null, count: conteo };
          }
          filas = await c.query<{ fila: unknown }>(`SELECT to_jsonb(t.*) AS fila FROM public.vista_guardada t${donde}${ordenSql}${lim}`, parametros);
        }
        await c.exec(`RELEASE SAVEPOINT ${punto}`);
        return { data: devuelve ? (filas.map((f) => f.fila) as T[]) : null, error: null, count: null };
      } catch (e) {
        await c.exec(`ROLLBACK TO SAVEPOINT ${punto}`);
        await c.exec(`RELEASE SAVEPOINT ${punto}`);
        return { data: null, error: errorDe(e), count: null };
      }
    }

    const yo: Consulta<T> = {
      select: (_columnas, o = {}) => {
        opciones = o;
        if (operacion !== 'select') devuelve = true;
        return yo;
      },
      eq: (n, v: ValorFiltro) => {
        condiciones.push(`${columna(n)}::text = ${param(v === null ? null : String(v))}`);
        return yo;
      },
      neq: (n, v: ValorFiltro) => {
        condiciones.push(`${columna(n)}::text <> ${param(v === null ? null : String(v))}`);
        return yo;
      },
      gt: (n, v) => {
        condiciones.push(`${columna(n)} > ${param(v)}`);
        return yo;
      },
      gte: (n, v) => {
        condiciones.push(`${columna(n)} >= ${param(v)}`);
        return yo;
      },
      lt: (n, v) => {
        condiciones.push(`${columna(n)} < ${param(v)}`);
        return yo;
      },
      lte: (n, v) => {
        condiciones.push(`${columna(n)} <= ${param(v)}`);
        return yo;
      },
      in: (n, v) => {
        condiciones.push(`${columna(n)}::text = ANY(${param(v.map((x) => String(x)))}::text[])`);
        return yo;
      },
      ilike: (n, p) => {
        condiciones.push(`${columna(n)} ILIKE ${param(p)}`);
        return yo;
      },
      is: (n, v) => {
        condiciones.push(v === null ? `${columna(n)} IS NULL` : `${columna(n)} IS ${v ? 'TRUE' : 'FALSE'}`);
        return yo;
      },
      order: (n, o: OpcionesOrden = {}) => {
        orden.push(`${columna(n)} ${(o.ascending ?? true) ? 'ASC' : 'DESC'}`);
        return yo;
      },
      range: (_d, h) => {
        limite = h + 1;
        return yo;
      },
      limit: (n) => {
        limite = n;
        return yo;
      },
      insert: (v) => {
        operacion = 'insert';
        valores = v as Record<string, unknown>;
        devuelve = false;
        return yo;
      },
      update: (v) => {
        operacion = 'update';
        valores = v;
        devuelve = false;
        return yo;
      },
      upsert: () => {
        throw new Error('No aplica');
      },
      delete: () => {
        operacion = 'delete';
        devuelve = false;
        return yo;
      },
      maybeSingle: () => ({
        then: (alCumplir, alRechazar) =>
          ejecutar()
            .then((r): RespuestaDatos<T> => ({ data: r.data?.[0] ?? null, error: r.error, count: null }))
            .then(alCumplir, alRechazar),
      }),
      then: (alCumplir, alRechazar) => ejecutar().then(alCumplir, alRechazar),
    };
    return yo;
  }

  return {
    modo: 'real',
    como: (usuario) => {
      actual = usuario;
    },
    from: <N extends NombreTabla>(tabla: N) => consulta<TablasDatos[N]>(tabla),
    rpc: () => Promise.reject(new Error('No aplica')),
    auth: {
      obtenerSesion: () => Promise.resolve({ usuario: { id: actual, email: null } }),
      ingresar: () => Promise.reject(new Error('No aplica')),
      cerrarSesion: () => Promise.resolve(),
      pedirRecuperacion: () => Promise.reject(new Error('No aplica')),
      intercambiarCodigo: () => Promise.reject(new Error('No aplica')),
      cambiarClave: () => Promise.reject(new Error('No aplica')),
      alCambiar: () => () => undefined,
    },
  };
}
