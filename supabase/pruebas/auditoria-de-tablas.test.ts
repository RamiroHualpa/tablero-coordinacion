/**
 * Auditorías de esquema que protegen a los changes posteriores: toda tabla de `public` con RLS, en
 * la matriz de pruebas por rol, con las convenciones del modelo y con los privilegios previstos; toda
 * vista con `security_invoker`. Las pruebas negativas agregan objetos de prueba (dentro de una
 * transacción que se revierte) para comprobar que las auditorías realmente fallan.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  tablasFueraDeLaMatriz,
  tablasPublicas,
  tablasSinRls,
  tablasSinSello,
  vistasSinSecurityInvoker,
} from './auditoria';
import { comoDueno, type Db } from './arnes';
import { crearBaseConCatalogo } from './fixture';
import { MATRIZ_DE_LECTURA } from './matriz';

let db: Db;

beforeAll(async () => {
  db = await crearBaseConCatalogo();
});

afterAll(async () => {
  await db.close();
});

/** Privilegios de `authenticated` a nivel de tabla (todos) y de columna (insertar o actualizar alguna). */
const PRIVILEGIOS_ESPERADOS: Record<string, { tabla: string[]; columnaInsert: boolean; columnaUpdate: boolean }> = {
  carrera: { tabla: ['SELECT'], columnaInsert: true, columnaUpdate: true },
  campus: { tabla: ['SELECT'], columnaInsert: true, columnaUpdate: true },
  periodo: { tabla: ['SELECT'], columnaInsert: true, columnaUpdate: true },
  materia: { tabla: ['SELECT'], columnaInsert: true, columnaUpdate: true },
  dictado: { tabla: ['SELECT'], columnaInsert: true, columnaUpdate: true },
  comision: { tabla: ['SELECT'], columnaInsert: true, columnaUpdate: true },
  docente_comision: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  actividad: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: true },
  perfil: { tabla: ['DELETE', 'SELECT'], columnaInsert: true, columnaUpdate: true },
  alcance: { tabla: ['DELETE', 'SELECT'], columnaInsert: true, columnaUpdate: true },
  rol_capacidad: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  alumno: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  inscripcion: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  snapshot: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  resultado: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  resultado_historial: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  estado_alumno: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  indicador_comision: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  indicador_dictado: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  indicador_carrera: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  alerta: { tabla: ['SELECT'], columnaInsert: false, columnaUpdate: false },
  bitacora: { tabla: ['SELECT'], columnaInsert: true, columnaUpdate: false },
  vista_guardada: { tabla: ['DELETE', 'SELECT'], columnaInsert: true, columnaUpdate: true },
};

const FUNCIONES_DE_ALCANCE = [
  'id_usuario', 'perfil_activo', 'rol_usuario', 'es_admin', 'tiene_capacidad', 'carreras_alcanzadas',
  'dictados_alcanzados', 'comisiones_alcanzadas', 'dictados_visibles', 'carreras_visibles', 'alumnos_visibles',
  'tiene_alcance', 'perfiles_del_alcance', 'usuarios_sin_perfil',
];

/** Funciones de `public` que el change 7 abre a `authenticated`. */
const FUNCIONES_DEL_CHANGE_7 = [
  'umbrales_por_defecto', 'validar_umbrales', 'umbrales_efectivos', 'recalcular_dictado', 'gestionar_alerta',
  'gestionar_alertas',
];

describe('toda tabla de public tiene RLS', () => {
  it('no hay tablas con relrowsecurity falso', async () => {
    expect(await comoDueno(db, tablasSinRls)).toEqual([]);
  });

  it('una tabla nueva sin RLS hace fallar la auditoría', async () => {
    await comoDueno(db, async (c) => {
      await c.exec('CREATE TABLE public.prueba_sin_rls (x int)');
      expect(await tablasSinRls(c)).toEqual(['prueba_sin_rls']);
      await c.exec('ALTER TABLE public.prueba_sin_rls ENABLE ROW LEVEL SECURITY');
      expect(await tablasSinRls(c)).toEqual([]);
    });
  });
});

describe('cobertura de la matriz de pruebas por rol', () => {
  it('toda tabla de public figura en la matriz', async () => {
    expect(await comoDueno(db, (c) => tablasFueraDeLaMatriz(c, MATRIZ_DE_LECTURA))).toEqual([]);
  });

  it('la matriz no menciona tablas que no existen', async () => {
    const tablas = await comoDueno(db, tablasPublicas);
    expect(Object.keys(MATRIZ_DE_LECTURA).sort()).toEqual(tablas);
  });

  it('una tabla agregada sin declarar hace fallar la auditoría', async () => {
    await comoDueno(db, async (c) => {
      await c.exec('CREATE TABLE public.tabla_de_otro_change (id uuid PRIMARY KEY)');
      expect(await tablasFueraDeLaMatriz(c, MATRIZ_DE_LECTURA)).toEqual(['tabla_de_otro_change']);
    });
  });
});

describe('vistas con los permisos de quien consulta', () => {
  it('no hay vistas sin security_invoker', async () => {
    expect(await comoDueno(db, vistasSinSecurityInvoker)).toEqual([]);
  });

  it('una vista sin security_invoker hace fallar la auditoría y con él pasa', async () => {
    await comoDueno(db, async (c) => {
      await c.exec('CREATE VIEW public.vista_insegura AS SELECT id FROM public.carrera');
      expect(await vistasSinSecurityInvoker(c)).toEqual(['vista_insegura']);
      await c.exec('CREATE VIEW public.vista_segura WITH (security_invoker = true) AS SELECT id FROM public.carrera');
      expect(await vistasSinSecurityInvoker(c)).toEqual(['vista_insegura']);
      await c.exec('ALTER VIEW public.vista_insegura SET (security_invoker = true)');
      expect(await vistasSinSecurityInvoker(c)).toEqual([]);
    });
  });

  it('una vista materializada también falla, porque no admite RLS', async () => {
    await comoDueno(db, async (c) => {
      await c.exec('CREATE MATERIALIZED VIEW public.vista_materializada AS SELECT id FROM public.carrera');
      expect(await vistasSinSecurityInvoker(c)).toEqual(['vista_materializada']);
    });
  });
});

describe('convenciones de tablas', () => {
  it('todas las tablas usan snake_case en español y en singular', async () => {
    const tablas = await comoDueno(db, tablasPublicas);
    for (const tabla of tablas) {
      expect(tabla).toMatch(/^[a-z]+(_[a-z]+)*$/);
      expect(tabla, 'nombre en singular').not.toMatch(/[^u]s$/);
    }
  });

  it('todas tienen creado_en, actualizado_en y el disparador de sello', async () => {
    expect(await comoDueno(db, tablasSinSello)).toEqual([]);
  });

  it('una tabla sin el disparador de sello hace fallar la auditoría', async () => {
    await comoDueno(db, async (c) => {
      await c.exec(`CREATE TABLE public.prueba_sin_sello (id uuid PRIMARY KEY, creado_en timestamptz, actualizado_en timestamptz)`);
      expect(await tablasSinSello(c)).toEqual(['prueba_sin_sello']);
    });
  });

  it('toda tabla tiene id uuid con gen_random_uuid() salvo perfil y rol_capacidad', async () => {
    const filas = await comoDueno(db, (c) =>
      c.query<{ tabla: string; tipo: string | null; defecto: string | null }>(
        `SELECT t.tablename AS tabla,
                (SELECT format_type(a.atttypid, a.atttypmod) FROM pg_attribute a
                  WHERE a.attrelid = c.oid AND a.attname = 'id' AND NOT a.attisdropped) AS tipo,
                (SELECT pg_get_expr(d.adbin, d.adrelid) FROM pg_attrdef d
                   JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
                  WHERE d.adrelid = c.oid AND a.attname = 'id') AS defecto
           FROM pg_tables t
           JOIN pg_class c ON c.relname = t.tablename AND c.relnamespace = 'public'::regnamespace
          WHERE t.schemaname = 'public' ORDER BY t.tablename`,
      ),
    );
    for (const fila of filas) {
      if (fila.tabla === 'perfil' || fila.tabla === 'rol_capacidad') {
        expect(fila.tipo, fila.tabla).toBeNull();
      } else {
        expect(fila.tipo, fila.tabla).toBe('uuid');
        expect(fila.defecto, fila.tabla).toBe('gen_random_uuid()');
      }
    }
  });

  it('las claves foráneas hacia el catálogo y entre hechos no borran en cascada', async () => {
    const cascadas = await comoDueno(db, (c) =>
      c.query<{ tabla: string; restriccion: string }>(
        `SELECT conrelid::regclass::text AS tabla, conname AS restriccion
           FROM pg_constraint
          WHERE contype = 'f' AND confdeltype = 'c' AND connamespace = 'public'::regnamespace
          ORDER BY 1, 2`,
      ),
    );
    // Solo los datos de acceso y las vistas del usuario siguen al usuario eliminado.
    expect(cascadas.map((f) => f.tabla).sort()).toEqual(['alcance', 'perfil', 'vista_guardada']);
  });
});

describe('privilegios de authenticated por tabla', () => {
  it('coinciden con la tabla de políticas del diseño', async () => {
    const tablas = await comoDueno(db, tablasPublicas);
    expect(Object.keys(PRIVILEGIOS_ESPERADOS).sort()).toEqual(tablas);
    const obtenido = await comoDueno(db, async (c) => {
      const resultado: Record<string, { tabla: string[]; columnaInsert: boolean; columnaUpdate: boolean }> = {};
      for (const tabla of tablas) {
        const privilegios: string[] = [];
        for (const privilegio of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
          if (await c.valor<boolean>(`SELECT has_table_privilege('authenticated', $1, $2)`, [`public.${tabla}`, privilegio])) {
            privilegios.push(privilegio);
          }
        }
        resultado[tabla] = {
          tabla: privilegios.sort(),
          columnaInsert: await c.valor<boolean>(`SELECT has_any_column_privilege('authenticated', $1, 'INSERT')`, [`public.${tabla}`]),
          columnaUpdate: await c.valor<boolean>(`SELECT has_any_column_privilege('authenticated', $1, 'UPDATE')`, [`public.${tabla}`]),
        };
      }
      return resultado;
    });
    // Las columnas de INSERT/UPDATE son por lista: ningún INSERT/UPDATE a nivel de tabla.
    expect(obtenido).toEqual(PRIVILEGIOS_ESPERADOS);
  });

  it('anon no tiene privilegio alguno sobre ninguna tabla, ni por columna', async () => {
    const tablas = await comoDueno(db, tablasPublicas);
    await comoDueno(db, async (c) => {
      for (const tabla of tablas) {
        for (const privilegio of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
          expect(await c.valor<boolean>(`SELECT has_table_privilege('anon', $1, $2)`, [`public.${tabla}`, privilegio]), `${tabla} ${privilegio}`).toBe(false);
        }
        for (const privilegio of ['SELECT', 'INSERT', 'UPDATE']) {
          expect(await c.valor<boolean>(`SELECT has_any_column_privilege('anon', $1, $2)`, [`public.${tabla}`, privilegio]), `${tabla} columnas ${privilegio}`).toBe(false);
        }
      }
    });
  });

  it('las columnas actualizables de actividad y dictado son exactamente las de la spec', async () => {
    const columnas = await comoDueno(db, async (c) => {
      const de = async (tabla: string): Promise<string[]> =>
        (
          await c.query<{ column_name: string }>(
            `SELECT column_name FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = $1
                AND has_column_privilege('authenticated', $2, column_name, 'UPDATE')
              ORDER BY column_name`,
            [tabla, `public.${tabla}`],
          )
        ).map((f) => f.column_name);
      return { actividad: await de('actividad'), dictado: await de('dictado') };
    });
    expect(columnas.actividad).toEqual(
      ['aprobacion_etiquetas', 'aprobacion_min', 'clasificada', 'clave', 'incluida', 'obligatoria', 'tipo'],
    );
    expect(columnas.dictado).toEqual(['estado', 'reglas', 'umbrales']);
  });

  it('todas las funciones de public con acceso de authenticated son security definer con search_path fijo', async () => {
    const filas = await comoDueno(db, (c) =>
      c.query<{ proname: string; definer: boolean; config: string[] | null }>(
        `SELECT p.proname, p.prosecdef AS definer, p.proconfig AS config
           FROM pg_proc p
          WHERE p.pronamespace = 'public'::regnamespace
            AND has_function_privilege('authenticated', p.oid, 'EXECUTE')`,
      ),
    );
    // 14 funciones de alcance (change 3), la RPC `ingestar_snapshot` (change 4) y las seis del change 7:
    // umbrales_por_defecto, validar_umbrales, umbrales_efectivos, recalcular_dictado, gestionar_alerta y
    // gestionar_alertas (ver FUNCIONES_DEL_CHANGE_7) y `ping` (change 13, la del keepalive).
    expect(filas.map((f) => f.proname).sort()).toEqual(
      [...FUNCIONES_DE_ALCANCE, 'ingestar_snapshot', ...FUNCIONES_DEL_CHANGE_7, 'ping'].sort(),
    );
    for (const fila of filas) {
      expect(fila.definer, fila.proname).toBe(true);
      expect(fila.config?.some((c) => /^search_path=public, (calculo, )?pg_temp$/.test(c)), fila.proname).toBe(true);
    }
  });
});

describe('funciones del change 7 (indicadores y alertas)', () => {
  it('las dos tablas nuevas y las seis funciones públicas figuran en la auditoría', async () => {
    const tablas = await comoDueno(db, tablasPublicas);
    expect(tablas).toEqual(expect.arrayContaining(['indicador_dictado', 'indicador_carrera']));
    expect(Object.keys(MATRIZ_DE_LECTURA)).toEqual(expect.arrayContaining(['indicador_dictado', 'indicador_carrera']));
    expect(Object.keys(PRIVILEGIOS_ESPERADOS)).toEqual(expect.arrayContaining(['indicador_dictado', 'indicador_carrera']));
    const existentes = await comoDueno(db, (c) =>
      c.query<{ proname: string }>(
        `SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = ANY ($1::text[]) ORDER BY proname`,
        [FUNCIONES_DEL_CHANGE_7],
      ),
    );
    expect(existentes.map((f) => f.proname)).toEqual([...FUNCIONES_DEL_CHANGE_7].sort());
  });

  it('toda función security definer de public y de calculo fija su search_path', async () => {
    const sin = await comoDueno(db, (c) =>
      c.query<{ esquema: string; proname: string }>(
        `SELECT n.nspname AS esquema, p.proname
           FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname IN ('public', 'calculo') AND p.prosecdef
            AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) cfg WHERE cfg LIKE 'search_path=%')`,
      ),
    );
    expect(sin).toEqual([]);
  });

  it('anon y PUBLIC no ejecutan ninguna función de public ni de calculo; authenticated, solo las previstas', async () => {
    await comoDueno(db, async (c) => {
      const abiertas = await c.query<{ esquema: string; proname: string }>(
        `SELECT n.nspname AS esquema, p.proname
           FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname IN ('public', 'calculo')
            AND p.proname <> 'ping' -- change 13: la única función que ejecuta anon (ver ping.test.ts)
            AND (has_function_privilege('anon', p.oid, 'EXECUTE')
                 OR EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0))`,
      );
      // El disparador común (tocar_actualizado_en) y las auxiliares de pruebas de otros changes no cuentan.
      expect(abiertas).toEqual([]);
      const deCalculo = await c.query<{ proname: string }>(
        `SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'calculo'::regnamespace AND has_function_privilege('authenticated', p.oid, 'EXECUTE')`,
      );
      expect(deCalculo).toEqual([]);
    });
  });
});
