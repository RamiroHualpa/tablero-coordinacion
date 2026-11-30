/**
 * Cliente de datos de PRUEBA con escritura sobre PGlite y las migraciones reales (no se importa desde la
 * aplicación). Ejecuta cada operación dentro de la transacción del arnés (`como`), que siempre se revierte,
 * con la identidad y la RLS del usuario vigente; cada escritura va en un punto de guardado para que un
 * error de la base no deje abortada la transacción y las pruebas puedan seguir.
 */

import type { Cliente } from '../../../../../supabase/pruebas/arnes';
import type {
  ClienteDatos,
  Consulta,
  ErrorDatos,
  OpcionesOrden,
  OpcionesSelect,
  RespuestaDatos,
  ValorFiltro,
} from '../../../datos/cliente';
import type { NombreTabla, TablasDatos } from '../../../datos/tipos';

const IDENTIFICADOR = /^[a-z_]+$/;
let contadorDePuntos = 0;

function identificador(nombre: string): string {
  if (!IDENTIFICADOR.test(nombre)) throw new Error(`Identificador no válido en la prueba: ${nombre}`);
  return nombre;
}

function aErrorDatos(e: unknown): ErrorDatos {
  const { message, code } = e as { message?: unknown; code?: unknown };
  return {
    message: typeof message === 'string' ? message : String(e),
    code: typeof code === 'string' ? code : null,
    esRed: false,
  };
}

async function enPuntoDeGuardado<T>(c: Cliente, accion: () => Promise<T>): Promise<{ ok: true; valor: T } | { ok: false; error: ErrorDatos }> {
  contadorDePuntos += 1;
  const punto = `adm_${String(contadorDePuntos)}`;
  await c.exec(`SAVEPOINT ${punto}`);
  try {
    const valor = await accion();
    await c.exec(`RELEASE SAVEPOINT ${punto}`);
    return { ok: true, valor };
  } catch (e) {
    await c.exec(`ROLLBACK TO SAVEPOINT ${punto}`);
    await c.exec(`RELEASE SAVEPOINT ${punto}`);
    return { ok: false, error: aErrorDatos(e) };
  }
}

type Operacion = 'select' | 'insert' | 'update' | 'delete';

function consultaSql<T>(c: Cliente, nombreTabla: string): Consulta<T> {
  const tabla = identificador(nombreTabla);
  let operacion: Operacion = 'select';
  let valores: unknown = null;
  let devolver = false;
  let columnas = '*';
  let opciones: OpcionesSelect = {};
  let limite: number | null = null;
  let desde = 0;
  const condiciones: string[] = [];
  const parametros: unknown[] = [];
  const orden: string[] = [];

  const parametro = (valor: unknown): string => {
    parametros.push(valor);
    return `$${String(parametros.length)}`;
  };
  const texto = (columna: string): string => `(to_jsonb(t.${identificador(columna)}) #>> '{}')`;

  const donde = (): string => (condiciones.length === 0 ? '' : ` WHERE ${condiciones.join(' AND ')}`);

  async function ejecutar(): Promise<RespuestaDatos<T[]>> {
    const resultado = await enPuntoDeGuardado(c, async () => {
      if (operacion === 'select') {
        const rango = `${limite === null ? '' : ` LIMIT ${String(limite)}`}${desde === 0 ? '' : ` OFFSET ${String(desde)}`}`;
        const ordenSql = orden.length === 0 ? '' : ` ORDER BY ${orden.join(', ')}`;
        const conteo = opciones.count === 'exact' ? await c.valor<number>(`SELECT count(*)::int FROM public.${tabla} t${donde()}`, parametros) : null;
        if (opciones.head === true) return { filas: null as Record<string, unknown>[] | null, conteo };
        const filas = await c.query<{ fila: Record<string, unknown> }>(`SELECT to_jsonb(t) AS fila FROM public.${tabla} t${donde()}${ordenSql}${rango}`, parametros);
        return { filas: filas.map((f) => (columnas === '*' ? f.fila : Object.fromEntries(columnas.split(',').map((n) => [n.trim(), f.fila[n.trim()] ?? null])))), conteo };
      }
      const retorno = devolver ? ' RETURNING to_jsonb(t) AS fila' : '';
      if (operacion === 'insert') {
        const entrantes = (Array.isArray(valores) ? valores : [valores]) as Record<string, unknown>[];
        const filas: Record<string, unknown>[] = [];
        for (const entrante of entrantes) {
          const claves = Object.keys(entrante).map(identificador);
          const lista = claves.join(', ');
          const sql = `INSERT INTO public.${tabla} AS t (${lista}) SELECT ${lista} FROM jsonb_populate_record(NULL::public.${tabla}, $1::jsonb)${retorno}`;
          const r = await c.query<{ fila: Record<string, unknown> }>(sql, [JSON.stringify(entrante)]);
          filas.push(...r.map((x) => x.fila));
        }
        return { filas: devolver ? filas : null, conteo: null };
      }
      if (operacion === 'update') {
        const cambios = valores as Record<string, unknown>;
        const asignaciones = Object.keys(cambios)
          .map(identificador)
          .map((k) => `${k} = r.${k}`)
          .join(', ');
        const primero = parametro(JSON.stringify(cambios));
        const sql = `UPDATE public.${tabla} AS t SET ${asignaciones} FROM jsonb_populate_record(NULL::public.${tabla}, ${primero}::jsonb) AS r${donde()}${retorno}`;
        const r = await c.query<{ fila: Record<string, unknown> }>(sql, parametros);
        return { filas: devolver ? r.map((x) => x.fila) : null, conteo: null };
      }
      const r = await c.query<{ fila: Record<string, unknown> }>(`DELETE FROM public.${tabla} AS t${donde()}${retorno}`, parametros);
      return { filas: devolver ? r.map((x) => x.fila) : null, conteo: null };
    });
    if (!resultado.ok) return { data: null, error: resultado.error, count: null };
    return { data: resultado.valor.filas as T[] | null, error: null, count: resultado.valor.conteo };
  }

  const consulta: Consulta<T> = {
    select: (cols = '*', opc = {}) => {
      if (operacion === 'select') {
        columnas = cols;
        opciones = opc;
      } else devolver = true;
      return consulta;
    },
    eq: (col, v: ValorFiltro) => {
      condiciones.push(`${texto(col)} = ${parametro(v === null ? null : String(v))}`);
      return consulta;
    },
    neq: (col, v: ValorFiltro) => {
      condiciones.push(`${texto(col)} <> ${parametro(v === null ? null : String(v))}`);
      return consulta;
    },
    gt: (col, v) => {
      condiciones.push(`t.${identificador(col)} > ${parametro(v)}`);
      return consulta;
    },
    gte: (col, v) => {
      condiciones.push(`t.${identificador(col)} >= ${parametro(v)}`);
      return consulta;
    },
    lt: (col, v) => {
      condiciones.push(`t.${identificador(col)} < ${parametro(v)}`);
      return consulta;
    },
    lte: (col, v) => {
      condiciones.push(`t.${identificador(col)} <= ${parametro(v)}`);
      return consulta;
    },
    in: (col, lista) => {
      condiciones.push(`${texto(col)} = ANY(${parametro(lista.map((v) => String(v)))}::text[])`);
      return consulta;
    },
    ilike: (col, patron) => {
      condiciones.push(`${texto(col)} ILIKE ${parametro(patron)}`);
      return consulta;
    },
    is: (col, v) => {
      condiciones.push(v === null ? `t.${identificador(col)} IS NULL` : `t.${identificador(col)} IS ${v ? 'TRUE' : 'FALSE'}`);
      return consulta;
    },
    order: (col, o: OpcionesOrden = {}) => {
      orden.push(`t.${identificador(col)} ${(o.ascending ?? true) ? 'ASC' : 'DESC'}`);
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
    insert: (v) => {
      operacion = 'insert';
      valores = v;
      return consulta;
    },
    update: (v) => {
      operacion = 'update';
      valores = v;
      return consulta;
    },
    upsert: () => {
      throw new Error('upsert no se usa en Administración');
    },
    delete: () => {
      operacion = 'delete';
      return consulta;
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

/** Cliente con lectura y escritura sobre la conexión (y la identidad) vigentes del arnés. */
export function crearClienteSql(c: Cliente): ClienteDatos {
  return {
    modo: 'real',
    from: <N extends NombreTabla>(tabla: N) => consultaSql<TablasDatos[N]>(c, tabla),
     
    rpc: <T>(nombre: string) =>
      enPuntoDeGuardado(c, () => c.query<{ fila: unknown }>(`SELECT to_jsonb(f) AS fila FROM public.${identificador(nombre)}() f`)).then(
        (r): RespuestaDatos<T> =>
          r.ok ? { data: r.valor.map((x) => x.fila) as T, error: null, count: null } : { data: null, error: r.error, count: null },
      ),
    auth: {
      obtenerSesion: () => Promise.resolve(null),
      ingresar: () => Promise.reject(new Error('No aplica')),
      cerrarSesion: () => Promise.resolve(),
      pedirRecuperacion: () => Promise.reject(new Error('No aplica')),
      intercambiarCodigo: () => Promise.reject(new Error('No aplica')),
      cambiarClave: () => Promise.reject(new Error('No aplica')),
      alCambiar: () => () => undefined,
    },
  };
}
