/**
 * Change 7: umbrales de los indicadores (spec umbrales-de-indicadores) y migraciones de cálculo
 * (columnas y tablas, spec indicadores-de-comision): valores por defecto, combinación por dictado,
 * validación con la restricción CHECK y migraciones que se aplican dos veces y sobre el esquema
 * del change 3.
 */

import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CARPETA_MIGRACIONES, comoDueno, crearBase, SQLSTATE, type Db } from './arnes';
import { construirDictado } from './indicadores';

let db: Db;

beforeAll(async () => {
  db = await crearBase();
}, 60_000);

afterAll(async () => {
  await db.close();
});

/** El documento de valores por defecto, tal como lo fija la spec. */
const POR_DEFECTO = {
  dias_activo: 14,
  riesgo_racha: 2,
  riesgo_dias_aula: 7,
  campus_reciente_dias: 7,
  riesgo_dias_pendiente: 14,
  inactivo_dias: 21,
  inactivo_ultimas: 2,
  inactivo_nunca_abrio_dias: 21,
  ventana_matricula_inicial_dias: 21,
  tipos_cadencia: ['tp', 'cierre_unidad'],
  desercion_aviso: 0.1,
  desercion_critica: 0.15,
  frescura_aviso_dias: 7,
  frescura_critica_dias: 14,
  correccion_aviso_dias: 10,
  correccion_critica_dias: 20,
  entrega_baja_pct: 0.5,
  entrega_baja_critica_pct: 0.25,
  entrega_baja_dias_previos: 3,
  saturacion_pct: 0.9,
  saturacion_min_alumnos: 8,
};

describe('valores por defecto', () => {
  it('umbrales_por_defecto devuelve exactamente el documento de la spec y es inmutable', async () => {
    await comoDueno(db, async (c) => {
      expect(await c.valor('SELECT public.umbrales_por_defecto()')).toEqual(POR_DEFECTO);
      expect(await c.valor(`SELECT provolatile FROM pg_proc WHERE proname = 'umbrales_por_defecto'`)).toBe('i');
      expect(await c.valor(`SELECT provolatile FROM pg_proc WHERE proname = 'validar_umbrales'`)).toBe('i');
    });
  });

  it('un dictado sin umbrales propios tiene exactamente los valores por defecto', async () => {
    await comoDueno(db, async (c) => {
      const d = await construirDictado(c);
      expect(await c.valor('SELECT umbrales FROM public.dictado WHERE id = $1', [d.dictadoId])).toEqual({});
      expect(await c.valor('SELECT public.umbrales_efectivos($1)', [d.dictadoId])).toEqual(POR_DEFECTO);
    });
  });
});

describe('combinación por dictado', () => {
  it('sobrescribir un solo umbral deja las demás claves con su valor por defecto', async () => {
    await comoDueno(db, async (c) => {
      const d = await construirDictado(c, { umbrales: { desercion_aviso: 0.12 } });
      expect(await c.valor('SELECT public.umbrales_efectivos($1)', [d.dictadoId])).toEqual({ ...POR_DEFECTO, desercion_aviso: 0.12 });
    });
  });

  it('puede sobrescribir la lista de tipos de cadencia y varias claves a la vez', async () => {
    await comoDueno(db, async (c) => {
      const d = await construirDictado(c, { umbrales: { tipos_cadencia: ['tp'], dias_activo: 10, saturacion_min_alumnos: 3 } });
      expect(await c.valor('SELECT public.umbrales_efectivos($1)', [d.dictadoId])).toEqual({
        ...POR_DEFECTO,
        tipos_cadencia: ['tp'],
        dias_activo: 10,
        saturacion_min_alumnos: 3,
      });
    });
  });

  it('un dictado inexistente no tiene umbrales efectivos', async () => {
    await comoDueno(db, async (c) => {
      expect(await c.valor('SELECT public.umbrales_efectivos(gen_random_uuid())')).toBeNull();
    });
  });
});

describe('validación de los umbrales', () => {
  const validar = (c: Parameters<Parameters<typeof comoDueno>[1]>[0], documento: unknown): Promise<string[]> =>
    c.valor<string[]>('SELECT public.validar_umbrales($1::jsonb)', [JSON.stringify(documento)]);

  it('un documento vacío, y uno con valores válidos, no tienen problemas', async () => {
    await comoDueno(db, async (c) => {
      expect(await validar(c, {})).toEqual([]);
      expect(await validar(c, { desercion_aviso: 0.12, desercion_critica: 0.12, dias_activo: 0 })).toEqual([]);
      expect(await validar(c, { entrega_baja_pct: 0.4, entrega_baja_critica_pct: 0.4 })).toEqual([]);
    });
  });

  it('informa clave desconocida, valor no numérico, número negativo y tipos mal formados', async () => {
    await comoDueno(db, async (c) => {
      expect(await validar(c, { desercion_avisso: 0.1 })).toEqual(['clave_desconocida:desercion_avisso']);
      expect(await validar(c, { dias_activo: '14' })).toEqual(['no_numerico:dias_activo']);
      expect(await validar(c, { dias_activo: null })).toEqual(['no_numerico:dias_activo']);
      expect(await validar(c, { dias_activo: -1 })).toEqual(['negativo:dias_activo']);
      expect(await validar(c, { tipos_cadencia: 'tp' })).toEqual(['tipos_cadencia_invalido']);
      expect(await validar(c, { tipos_cadencia: ['tp', 3] })).toEqual(['tipos_cadencia_invalido']);
      expect(await validar(c, [])).toEqual(['no_es_objeto']);
    });
  });

  it('informa los pares de aviso mayor que crítica sobre los valores efectivos', async () => {
    await comoDueno(db, async (c) => {
      expect(await validar(c, { desercion_aviso: 0.3 })).toEqual(['aviso_mayor_que_critica:desercion_aviso>desercion_critica']);
      expect(await validar(c, { frescura_aviso_dias: 15 })).toEqual(['aviso_mayor_que_critica:frescura_aviso_dias>frescura_critica_dias']);
      expect(await validar(c, { correccion_aviso_dias: 21 })).toEqual(['aviso_mayor_que_critica:correccion_aviso_dias>correccion_critica_dias']);
      expect(await validar(c, { entrega_baja_critica_pct: 0.6 })).toEqual(['aviso_mayor_que_critica:entrega_baja_critica_pct>entrega_baja_pct']);
      // Subir las dos a la vez es válido.
      expect(await validar(c, { desercion_aviso: 0.3, desercion_critica: 0.4 })).toEqual([]);
    });
  });
});

describe('restricción CHECK de dictado.umbrales', () => {
  async function actualizar(documento: unknown): Promise<{ codigo: string } | null> {
    return comoDueno(db, async (c) => {
      const d = await construirDictado(c);
      return c.intentar('UPDATE public.dictado SET umbrales = $2::jsonb WHERE id = $1', [d.dictadoId, JSON.stringify(documento)]);
    });
  }

  it('acepta un documento válido', async () => {
    expect(await actualizar({ desercion_aviso: 0.12 })).toBeNull();
    expect(await actualizar({ desercion_aviso: 0.2, desercion_critica: 0.3 })).toBeNull();
  });

  it('rechaza una clave desconocida', async () => {
    expect((await actualizar({ desercion_avisso: 0.1 }))?.codigo).toBe(SQLSTATE.restriccionCheck);
  });

  it('rechaza un aviso mayor que la crítica', async () => {
    expect((await actualizar({ desercion_aviso: 0.3 }))?.codigo).toBe(SQLSTATE.restriccionCheck);
  });

  it('rechaza un número negativo y un valor que no es número', async () => {
    expect((await actualizar({ saturacion_pct: -0.1 }))?.codigo).toBe(SQLSTATE.restriccionCheck);
    expect((await actualizar({ saturacion_pct: 'alto' }))?.codigo).toBe(SQLSTATE.restriccionCheck);
  });

  it('rechaza un documento que no es un objeto y vuelve a la validez al corregirlo', async () => {
    expect((await actualizar([1, 2]))?.codigo).toBe(SQLSTATE.restriccionCheck);
    expect(await actualizar({})).toBeNull();
  });
});

describe('migraciones del change 7 (20261203)', () => {
  const NUEVAS = readdirSync(CARPETA_MIGRACIONES)
    .filter((n) => n.startsWith('20261203') && n.endsWith('.sql'))
    .sort();

  it('son las siete previstas por el diseño', () => {
    expect(NUEVAS).toEqual([
      '20261203000100_umbrales.sql',
      '20261203000200_columnas_de_calculo.sql',
      '20261203000300_clasificacion.sql',
      '20261203000400_indicadores.sql',
      '20261203000500_alertas.sql',
      '20261203000600_permisos_y_rls.sql',
      '20261203000700_gestionar_alerta.sql',
    ]);
  });

  it('se pueden aplicar dos veces seguidas sin error', async () => {
    const otra = await crearBase();
    try {
      for (const nombre of NUEVAS) {
        await otra.exec(readFileSync(new URL(nombre, CARPETA_MIGRACIONES), 'utf8'));
      }
      // Y siguen funcionando.
      expect(await otra.query(`SELECT public.umbrales_por_defecto() ->> 'dias_activo' AS dias`)).toMatchObject({
        rows: [{ dias: '14' }],
      });
    } finally {
      await otra.close();
    }
  }, 60_000);

  it('se aplican sobre el esquema de los changes 3 y 4 y agregan las columnas y tablas previstas', async () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'migraciones-change3-'));
    try {
      for (const nombre of readdirSync(CARPETA_MIGRACIONES)) {
        if (!nombre.startsWith('20261203')) cpSync(new URL(nombre, CARPETA_MIGRACIONES), join(carpeta, nombre));
      }
      const previa = await crearBase({ carpetaMigraciones: pathToFileURL(`${carpeta}/`) });
      try {
        const antes = await previa.query<{ table_name: string }>(
          `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`,
        );
        expect(antes.rows.map((f) => f.table_name)).not.toContain('indicador_dictado');
        for (const nombre of NUEVAS) {
          await previa.exec(readFileSync(new URL(nombre, CARPETA_MIGRACIONES), 'utf8'));
        }
        const columnas = async (tabla: string): Promise<string[]> =>
          (
            await previa.query<{ column_name: string }>(
              `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
              [tabla],
            )
          ).rows.map((f) => f.column_name);
        expect(await columnas('estado_alumno')).toEqual(
          expect.arrayContaining(['clasificacion', 'motivos', 'es_activo', 'es_en_riesgo', 'es_inactivo', 'nunca_abrio', 'racha_sin_entregar']),
        );
        expect(await columnas('indicador_comision')).toEqual(
          expect.arrayContaining(['fecha_corte', 'sin_dato_acceso', 'base_inicial', 'desertores', 'base_tardia', 'entregas_esperadas', 'entregas_hechas']),
        );
        expect(await columnas('alerta')).toEqual(
          expect.arrayContaining(['detalle', 'condicion_vigente', 'evaluada_en', 'cerrada_automaticamente']),
        );
        for (const tabla of ['indicador_dictado', 'indicador_carrera']) {
          expect(await columnas(tabla)).toEqual(
            expect.arrayContaining(['fecha', 'matriculados', 'activos', 'en_riesgo', 'inactivos', 'bajas', 'base_inicial', 'desertores', 'tasa_desercion',
              'entregas_esperadas', 'entregas_hechas', 'entregas_al_dia', 'correccion_pendiente', 'espera_max_dias', 'frescura_horas',
              'comisiones_con_datos', 'comisiones_totales', 'calculado_en']),
          );
        }
        const unicas = await previa.query<{ conname: string }>(
          `SELECT conname FROM pg_constraint WHERE contype = 'u' AND conname IN ('indicador_dictado_dictado_fecha_uk', 'indicador_carrera_carrera_fecha_uk')`,
        );
        expect(unicas.rows).toHaveLength(2);
      } finally {
        await previa.close();
      }
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  }, 60_000);

  it('el esquema calculo existe y no concede uso a anon ni a authenticated', async () => {
    await comoDueno(db, async (c) => {
      expect(await c.valor<boolean>(`SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'calculo')`)).toBe(true);
      for (const rol of ['anon', 'authenticated']) {
        expect(await c.valor<boolean>(`SELECT has_schema_privilege($1, 'calculo', 'USAGE')`, [rol])).toBe(false);
        expect(await c.valor<boolean>(`SELECT has_schema_privilege($1, 'calculo', 'CREATE')`, [rol])).toBe(false);
      }
      // Ninguna función de calculo es ejecutable por anon ni authenticated.
      const abiertas = await c.query<{ proname: string }>(
        `SELECT p.proname FROM pg_proc p
          WHERE p.pronamespace = 'calculo'::regnamespace
            AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))`,
      );
      expect(abiertas).toEqual([]);
    });
  });
});
