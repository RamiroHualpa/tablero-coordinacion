/**
 * Cliente de datos de PRUEBA sobre PGlite con el esquema real de `supabase/migrations/`: ejecuta las
 * mismas consultas encadenables que el cliente demo, como un usuario concreto con RLS aplicada. Sirve
 * para la prueba de paridad (demo contra la base real) y solo implementa lectura.
 */

import { como } from '../../../supabase/pruebas/arnes';
import type { Db } from '../../../supabase/pruebas/arnes';
import type {
  ClienteDatos,
  Consulta,
  OpcionesOrden,
  OpcionesSelect,
  RespuestaDatos,
  ValorFiltro,
} from '../datos/cliente';
import type { NombreTabla, TablasDatos } from '../datos/tipos';

const IDENTIFICADOR = /^[a-z_]+$/;

function columna(nombre: string): string {
  if (!IDENTIFICADOR.test(nombre)) throw new Error(`Columna no válida en la prueba: ${nombre}`);
  return `t.${nombre}`;
}

function consultaPglite<T>(db: Db, usuario: string, tabla: string): Consulta<T> {
  const condiciones: string[] = [];
  const parametros: unknown[] = [];
  const orden: string[] = [];
  let columnas = '*';
  let opciones: OpcionesSelect = {};
  let desde = 0;
  let limite: number | null = null;

  const parametro = (valor: unknown): string => {
    parametros.push(valor);
    return `$${String(parametros.length)}`;
  };

  async function ejecutar(): Promise<RespuestaDatos<T[]>> {
    const donde = condiciones.length === 0 ? '' : ` WHERE ${condiciones.join(' AND ')}`;
    const ordenSql = orden.length === 0 ? '' : ` ORDER BY ${orden.join(', ')}`;
    const rango = `${limite === null ? '' : ` LIMIT ${String(limite)}`}${desde === 0 ? '' : ` OFFSET ${String(desde)}`}`;
    return como(db, usuario, async (c) => {
      const conteo =
        opciones.count === 'exact'
          ? await c.valor<number>(`SELECT count(*)::int FROM public.${tabla} t${donde}`, parametros)
          : null;
      if (opciones.head === true) return { data: null, error: null, count: conteo };
      const filas = await c.query<{ fila: Record<string, unknown> }>(
        `SELECT to_jsonb(t) AS fila FROM public.${tabla} t${donde}${ordenSql}${rango}`,
        parametros,
      );
      const proyectadas = filas.map(({ fila }) => {
        if (columnas === '*') return fila;
        return Object.fromEntries(columnas.split(',').map((n) => [n.trim(), fila[n.trim()] ?? null]));
      });
      return { data: proyectadas as T[], error: null, count: conteo };
    });
  }

  const consulta: Consulta<T> = {
    select: (cols = '*', opc = {}) => {
      columnas = cols;
      opciones = opc;
      return consulta;
    },
    eq: (c, v: ValorFiltro) => {
      condiciones.push(`${columna(c)}::text = ${parametro(v === null ? null : String(v))}`);
      return consulta;
    },
    neq: (c, v: ValorFiltro) => {
      condiciones.push(`${columna(c)}::text <> ${parametro(v === null ? null : String(v))}`);
      return consulta;
    },
    gt: (c, v) => {
      condiciones.push(`${columna(c)} > ${parametro(v)}`);
      return consulta;
    },
    gte: (c, v) => {
      condiciones.push(`${columna(c)} >= ${parametro(v)}`);
      return consulta;
    },
    lt: (c, v) => {
      condiciones.push(`${columna(c)} < ${parametro(v)}`);
      return consulta;
    },
    lte: (c, v) => {
      condiciones.push(`${columna(c)} <= ${parametro(v)}`);
      return consulta;
    },
    in: (c, valores) => {
      condiciones.push(`${columna(c)}::text = ANY(${parametro(valores.map((v) => String(v)))}::text[])`);
      return consulta;
    },
    ilike: (c, patron) => {
      condiciones.push(`${columna(c)} ILIKE ${parametro(patron)}`);
      return consulta;
    },
    is: (c, v) => {
      condiciones.push(v === null ? `${columna(c)} IS NULL` : `${columna(c)} IS ${v ? 'TRUE' : 'FALSE'}`);
      return consulta;
    },
    order: (c, o: OpcionesOrden = {}) => {
      const asc = o.ascending ?? true;
      const nulos = o.nullsFirst === undefined ? '' : o.nullsFirst ? ' NULLS FIRST' : ' NULLS LAST';
      orden.push(`${columna(c)} ${asc ? 'ASC' : 'DESC'}${nulos}`);
      return consulta;
    },
    range: (d, h) => {
      desde = d;
      limite = h - d + 1;
      return consulta;
    },
    limit: (n) => {
      limite = limite === null ? n : Math.min(limite, n);
      return consulta;
    },
    insert: () => {
      throw new Error('Solo lectura en la prueba');
    },
    update: () => {
      throw new Error('Solo lectura en la prueba');
    },
    upsert: () => {
      throw new Error('Solo lectura en la prueba');
    },
    delete: () => {
      throw new Error('Solo lectura en la prueba');
    },
    maybeSingle: () => ({
      then: (alCumplir, alRechazar) =>
        ejecutar()
          .then((r): RespuestaDatos<T> => ({ data: r.data?.[0] ?? null, error: r.error, count: null }))
          .then(alCumplir, alRechazar),
    }),
    then: (alCumplir, alRechazar) => ejecutar().then(alCumplir, alRechazar),
  };
  return consulta;
}

/** Cliente de lectura sobre la base PGlite, ejecutando como `usuario` (UUID de `auth.users`). */
export function crearClientePglite(db: Db, usuario: string): ClienteDatos {
  return {
    modo: 'real',
    from: <N extends NombreTabla>(tabla: N) => consultaPglite<TablasDatos[N]>(db, usuario, tabla),
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- exigido por la firma de ClienteDatos
    rpc: <T>(nombre: string) =>
      como(db, usuario, async (c) => {
        if (!IDENTIFICADOR.test(nombre)) throw new Error('Nombre de función no válido');
        const filas = await c.query(`SELECT to_jsonb(f) AS fila FROM public.${nombre}() f`);
        return { data: filas.map((f) => (f as { fila: unknown }).fila) as T, error: null, count: null };
      }),
    auth: {
      obtenerSesion: () => Promise.resolve({ usuario: { id: usuario, email: null } }),
      ingresar: () => Promise.reject(new Error('No aplica')),
      cerrarSesion: () => Promise.resolve(),
      pedirRecuperacion: () => Promise.reject(new Error('No aplica')),
      intercambiarCodigo: () => Promise.reject(new Error('No aplica')),
      cambiarClave: () => Promise.reject(new Error('No aplica')),
      alCambiar: () => () => undefined,
    },
  };
}
