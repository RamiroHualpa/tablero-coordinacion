/**
 * Regenera `app/src/datos/demo/seed.json` (seed del modo demo). No es una prueba de la aplicación:
 * corre solo con `npm run seed:generar -w app` (config `scripts/vitest.seed.config.ts`).
 *
 * Método: el generador sintético del change 2 emite 10 cortes semanales (1 campus, 3 materias,
 * 4 comisiones cada una); se ingestan en orden cronológico con la RPC real `ingestar_snapshot` sobre
 * PGlite con las migraciones reales, de modo que `estado_alumno.clasificacion`, los indicadores y las
 * alertas salen del cálculo del change 7. Para que «hoy» sea el corte (y no el reloj de la
 * máquina), el enganche automático de la ingesta se reemplaza por stubs y el cálculo se invoca a
 * mano con `p_ahora` = momento de cada corte. Todo es sintético y de semilla fija.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { clienteDeCarga, crearBase, ids, uuidDeterminista, type Cliente } from '../../supabase/pruebas/arnes';
import { cargarCatalogo, type Catalogo } from '../../supabase/pruebas/catalogo';
import { ingestar, variante, type Documento } from '../../supabase/pruebas/ingesta';

const RAIZ = resolve(import.meta.dirname, '../..');

/**
 * Conjunto a generar (variable `SEED_CONJUNTO`, la fija cada config de vitest):
 * - `prueba`: `seed.json`, el seed fijo de las pruebas de la aplicación (3 materias, 4 comisiones).
 * - `presentacion`: `seed-presentacion.json`, el que se publica en el demo, calibrado con cifras agregadas
 *   reales (4 materias, 17 comisiones; ver `docs/demo-presentacion.md`).
 */
const CONJUNTO = process.env.SEED_CONJUNTO === 'presentacion' ? 'presentacion' : 'prueba';
const PRESENTACION = CONJUNTO === 'presentacion';
const DESTINO = join(RAIZ, PRESENTACION ? 'app/src/datos/demo/seed-presentacion.json' : 'app/src/datos/demo/seed.json');
const SEMILLA = 20261129;

/** Momento «actual» del demo: un día después del último corte. */
const REFERENCIA = '2026-11-21T10:00:00-03:00';

/** Comisiones que dejan de cargar: último corte incluido (el resto llega al 2026-11-20). */
const DESACTUALIZADAS: Record<string, string> = {
  'sede-a-prog1-c3': '2026-10-30',
  'sede-a-prog2-c2': '2026-11-13',
};
/** Comisión que nunca cargó. */
const SIN_SNAPSHOT = PRESENTACION ? 'sede-a-prog4-c6' : 'sede-a-prog3-c4';

const MODO_POR_MATERIA: Record<string, 'tutor' | 'materia' | 'coordinacion'> = {
  PROG1: 'tutor',
  PROG2: 'materia',
  PROG3: 'coordinacion',
  PROG4: 'coordinacion',
};

const COLUMNAS: Record<string, string[]> = {
  carrera: ['id', 'codigo', 'nombre'],
  campus: ['id', 'alias', 'url', 'sede'],
  periodo: ['id', 'codigo', 'nombre', 'inicio', 'fin'],
  materia: ['id', 'carrera_id', 'codigo', 'nombre', 'anio_plan'],
  dictado: ['id', 'materia_id', 'periodo_id', 'campus_id', 'moodle_course_id', 'nombre_curso', 'reglas', 'umbrales', 'estado'],
  comision: ['id', 'dictado_id', 'moodle_group_id', 'nombre', 'estado'],
  docente_comision: ['id', 'comision_id', 'moodle_user_id', 'nombre', 'rol'],
  actividad: [
    'id', 'dictado_id', 'cmid', 'modulo', 'titulo', 'seccion', 'vence', 'nota_max', 'escala', 'visible',
    'clave', 'tipo', 'obligatoria', 'aprobacion_min', 'aprobacion_etiquetas', 'incluida', 'clasificada',
  ],
  alumno: ['id', 'campus_id', 'moodle_user_id', 'apellido', 'nombres'],
  inscripcion: [
    'id', 'alumno_id', 'comision_id', 'estado', 'motivo_baja', 'baja_en', 'primera_vez_visto', 'ultima_vez_visto',
  ],
  snapshot: [
    'id', 'dictado_id', 'comision_id', 'fecha_corte', 'modo', 'subido_por', 'subido_en', 'version_contrato',
    'herramienta', 'hash', 'resumen', 'errores', 'estado',
  ],
  resultado: [
    'id', 'inscripcion_id', 'actividad_id', 'comision_id', 'entrega', 'entregada_en', 'correccion', 'nota',
    'nota_texto', 'calificada_en', 'snapshot_id',
  ],
  estado_alumno: [
    'id', 'snapshot_id', 'inscripcion_id', 'comision_id', 'fecha_corte', 'activo_en_moodle', 'acceso_materia',
    'ultimo_acceso_materia', 'acceso_campus', 'ultimo_acceso_campus', 'entregadas', 'vencidas_sin_entregar',
    'dias_sin_abrir', 'clasificacion', 'motivos',
  ],
  indicador_comision: [
    'id', 'comision_id', 'snapshot_id', 'fecha', 'fecha_corte', 'matriculados', 'activos', 'en_riesgo', 'inactivos',
    'bajas', 'sin_dato_acceso', 'base_inicial', 'desertores', 'base_tardia', 'tasa_desercion', 'entregas_esperadas',
    'entregas_hechas', 'entregas_al_dia', 'correccion_pendiente', 'espera_max_dias', 'frescura_horas',
  ],
  indicador_dictado: [
    'id', 'dictado_id', 'fecha', 'matriculados', 'activos', 'en_riesgo', 'inactivos', 'bajas', 'sin_dato_acceso',
    'base_inicial', 'desertores', 'base_tardia', 'tasa_desercion', 'entregas_esperadas', 'entregas_hechas',
    'entregas_al_dia', 'correccion_pendiente', 'espera_max_dias', 'frescura_horas', 'comisiones_con_datos',
    'comisiones_totales',
  ],
  indicador_carrera: [
    'id', 'carrera_id', 'fecha', 'matriculados', 'activos', 'en_riesgo', 'inactivos', 'bajas', 'sin_dato_acceso',
    'base_inicial', 'desertores', 'base_tardia', 'tasa_desercion', 'entregas_esperadas', 'entregas_hechas',
    'entregas_al_dia', 'correccion_pendiente', 'espera_max_dias', 'frescura_horas', 'comisiones_con_datos',
    'comisiones_totales',
  ],
  alerta: [
    'id', 'clave', 'tipo', 'nivel', 'ambito', 'ambito_id', 'valor', 'umbral', 'estado', 'responsable_id', 'notas',
    'detalle', 'abierta_en', 'cerrada_en',
  ],
  bitacora: ['id', 'ambito', 'ambito_id', 'fecha', 'texto', 'autor_id', 'alerta_id', 'automatica'],
  vista_guardada: ['id', 'usuario_id', 'nombre', 'definicion', 'compartida'],
  perfil: ['user_id', 'nombre', 'rol', 'activo'],
  alcance: ['id', 'user_id', 'tipo', 'ref_id'],
  rol_capacidad: ['rol', 'capacidad'],
};

const REGLAS_PROG1 = {
  version: 1,
  condiciones: [
    {
      id: 'habilitado_p2',
      nombre: 'Habilitado al 2.º parcial',
      si: { todas: [{ aprobada: 'tp1' }, { aprobada: 'tp2' }, { aprobada: 'tp3' }] },
    },
    {
      id: 'promocion',
      nombre: 'Promociona',
      si: {
        todas: [
          { condicion: 'habilitado_p2' },
          { nota_min: ['parcial1', 60] },
          { nota_min: ['parcial2', 60] },
          { aprobada: 'tpi' },
        ],
      },
    },
  ],
  nota_final: {
    ponderada: [
      ['tpi', 0.4],
      ['parcial1', 0.3],
      ['parcial2', 0.3],
    ],
    redondeo: 'medio_arriba',
  },
  estado_final: [
    ['promocion', 'Promocionado'],
    ['habilitado_p2', 'Regular'],
    ['*', 'Libre'],
  ],
};

/**
 * Claves semánticas por posición de la actividad en el plan del generador (12 actividades). El cmid es
 * 700000 + 1000 × índice del dictado + posición: Programación I usa 700000…, II 701000…, etc.
 */
const CLAVES_POR_POSICION: Record<number, string> = {
  0: 'tp1',
  2: 'tp2',
  4: 'parcial1',
  6: 'tp3',
  8: 'tp4',
  9: 'parcial2',
  10: 'recuperatorio',
  11: 'tpi',
};
/** Materias con claves y reglas: en el seed de prueba solo Programación I; en el de presentación, las cuatro. */
const MATERIAS_CON_REGLAS: [string, number][] = PRESENTACION
  ? [['PROG1', 0], ['PROG2', 1], ['PROG3', 2], ['PROG4', 3]]
  : [['PROG1', 0]];

function generarCortes(): string {
  const carpeta = mkdtempSync(join(tmpdir(), 'cortes-demo-'));
  const python = join(RAIZ, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
  execFileSync(python, [join(RAIZ, 'app/scripts/generar_cortes_demo.py'), '--salida', carpeta, '--conjunto', CONJUNTO], {
    cwd: RAIZ,
    stdio: 'inherit',
  });
  return carpeta;
}

const REGEX_ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?[+-]\d\d(:\d\d)?$/;

function normalizarFila(fila: Record<string, unknown>, columnas: string[]): Record<string, unknown> {
  const salida: Record<string, unknown> = {};
  for (const columna of columnas) {
    let valor = fila[columna] ?? null;
    if (typeof valor === 'string' && REGEX_ISO.test(valor)) valor = new Date(valor).toISOString();
    salida[columna] = valor;
  }
  return salida;
}

/** Ordena recursivamente las claves de los objetos para que la salida sea estable. */
function ordenarClaves(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenarClaves);
  if (valor !== null && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, ordenarClaves(v)]),
    );
  }
  return valor;
}

const ADMIN = ids.usuario('admin@example.edu');
const COORDINACION = ids.usuario('coord.tup@example.edu');
const TUTOR = ids.usuario('tutor.a1c1@example.edu');

async function volcar(c: Cliente, tabla: string): Promise<Record<string, unknown>[]> {
  const filas = await c.query<{ j: Record<string, unknown> }>(`SELECT to_jsonb(t) AS j FROM public.${tabla} t`);
  return filas.map((f) => normalizarFila(f.j, COLUMNAS[tabla] ?? []));
}

describe('seed del modo demo', () => {
  it('genera app/src/datos/demo/seed.json', async () => {
    const carpeta = generarCortes();
    const catalogo = JSON.parse(readFileSync(join(carpeta, 'catalogo.json'), 'utf8')) as Catalogo;
    const db = await crearBase();
    const c = clienteDeCarga(db);
    await cargarCatalogo(c, catalogo);

    // El enganche de la ingesta llamaría al cálculo con now(): se reemplaza por stubs y el cálculo
    // real se invoca a mano con el reloj del corte.
    await c.exec(`
      ALTER FUNCTION public.recalcular_indicadores(uuid, timestamptz) RENAME TO recalcular_indicadores_real;
      ALTER FUNCTION public.evaluar_frescura(timestamptz) RENAME TO evaluar_frescura_real;
      CREATE FUNCTION public.recalcular_indicadores(p_comision uuid, p_ahora timestamptz DEFAULT now())
        RETURNS void LANGUAGE sql AS 'SELECT';
      CREATE FUNCTION public.evaluar_frescura(p_ahora timestamptz DEFAULT now())
        RETURNS void LANGUAGE sql AS 'SELECT';
    `);

    // Claves y reglas (de ejemplo: las mismas condiciones en cada materia con reglas).
    for (const [materia, indice] of MATERIAS_CON_REGLAS) {
      const dictado = ids.dictado(materia, 'sede-a');
      for (const [posicion, clave] of Object.entries(CLAVES_POR_POSICION)) {
        await c.query(
          `UPDATE public.actividad SET clave = $1, aprobacion_min = 60 WHERE dictado_id = $2 AND cmid = $3`,
          [clave, dictado, 700_000 + indice * 1000 + Number(posicion)],
        );
      }
      await c.query('UPDATE public.dictado SET reglas = $1::jsonb WHERE id = $2', [JSON.stringify(REGLAS_PROG1), dictado]);
    }

    const fechas = readdirSync(join(carpeta, 'cortes')).sort();
    expect(fechas).toHaveLength(10);

    for (const fecha of fechas) {
      const archivos = readdirSync(join(carpeta, 'cortes', fecha)).sort();
      await c.exec('BEGIN');
      const comisionesDelCorte: string[] = [];
      let ahora = '';
      for (const archivo of archivos) {
        const clave = archivo.replace('.json', '');
        if (clave === SIN_SNAPSHOT) continue;
        const limite = DESACTUALIZADAS[clave];
        if (limite !== undefined && fecha > limite) continue;
        const original = JSON.parse(readFileSync(join(carpeta, 'cortes', fecha, archivo), 'utf8')) as Documento;
        const materia = original.dictado.materia_codigo;
        const doc = await variante(original, (d) => {
          d.generado.modo = MODO_POR_MATERIA[materia] ?? 'tutor';
        });
        ahora = new Date(new Date(doc.fecha_corte).getTime() + 5 * 60_000).toISOString();
        await c.cambiarA(ADMIN);
        const r = await ingestar(c, doc);
        if (!r.ok) throw new Error(`${clave} ${fecha}: ${r.codigo ?? ''} ${r.mensaje ?? ''}`);
        await c.cambiarA('dueno');
        const comisionId = r.snapshots?.[0]?.comision_id;
        if (comisionId === undefined) throw new Error('La ingesta no devolvió la comisión');
        comisionesDelCorte.push(comisionId);
      }
      await c.query(
        `UPDATE public.snapshot SET subido_en = fecha_corte + interval '5 minutes' WHERE subido_en > $1::timestamptz`,
        [ahora],
      );
      for (const comisionId of comisionesDelCorte) {
        await c.query('SELECT public.recalcular_indicadores_real($1::uuid, $2::timestamptz)', [comisionId, ahora]);
      }
      await c.query('SELECT public.evaluar_frescura_real($1::timestamptz)', [ahora]);
      await c.exec('COMMIT');
    }

    // Un snapshot rechazado: un corte anterior al último aplicado de una comisión ya registrada.
    {
      const clave = 'sede-a-prog2-c1';
      const original = JSON.parse(
        readFileSync(join(carpeta, 'cortes', '2026-11-13', `${clave}.json`), 'utf8'),
      ) as Documento;
      const viejo = await variante(original, (d) => {
        d.fecha_corte = '2026-11-12T10:00:00-03:00';
        d.generado.modo = 'materia';
      });
      await c.exec('BEGIN');
      await c.cambiarA(ADMIN);
      const r = await ingestar(c, viejo);
      await c.cambiarA('dueno');
      expect(r.ok).toBe(false);
      await c.query(
        `UPDATE public.snapshot SET subido_en = '2026-11-21T09:00:00-03:00'::timestamptz WHERE estado = 'rechazado'`,
      );
      await c.exec('COMMIT');
    }

    // Cálculo final con el reloj de referencia (frescura de todas las comisiones).
    await c.query('SELECT public.evaluar_frescura_real($1::timestamptz)', [REFERENCIA]);

    // Gestión de coordinación: dos alertas en revisión con responsable y notas, y unas notas de bitácora.
    const criticas = await c.query<{ id: string; ambito_id: string }>(
      `SELECT id, ambito_id FROM public.alerta
        WHERE estado = 'abierta' AND ambito = 'comision' AND nivel = 'critica' ORDER BY clave LIMIT 1`,
    );
    const avisos = await c.query<{ id: string; ambito_id: string }>(
      `SELECT id, ambito_id FROM public.alerta
        WHERE estado = 'abierta' AND ambito = 'comision' AND nivel = 'aviso' ORDER BY clave LIMIT 1`,
    );
    const notas = ['Se habló con el tutor: hay que llamar a quienes dejaron de entrar.', 'Se espera la carga de la semana próxima.'];
    for (const [i, a] of [...criticas, ...avisos].entries()) {
      await c.query(
        `UPDATE public.alerta SET estado = 'en_revision', responsable_id = $1, notas = $2 WHERE id = $3`,
        [COORDINACION, notas[i] ?? notas[0], a.id],
      );
    }
    const ambito = criticas[0]?.ambito_id ?? ids.comision('PROG1', 'sede-a', 1);
    const bitacora = [
      { clave: 'b1', fecha: '2026-11-12', texto: 'Se acordó revisar la fecha del segundo parcial con la coordinación de la materia.', alerta: null },
      { clave: 'b2', fecha: '2026-11-18', texto: 'Se pidió al tutor un informe de los alumnos sin ingreso en 3 semanas.', alerta: criticas[0]?.id ?? null },
      { clave: 'b3', fecha: '2026-11-20', texto: 'Se reprogramó la tutoría de repaso para la semana siguiente.', alerta: null },
    ];
    for (const b of bitacora) {
      await c.query(
        `INSERT INTO public.bitacora (id, ambito, ambito_id, fecha, texto, autor_id, alerta_id, automatica)
         VALUES ($1, 'comision', $2, $3, $4, $5, $6, false)`,
        [uuidDeterminista(`bitacora/${b.clave}`), ambito, b.fecha, b.texto, COORDINACION, b.alerta],
      );
    }

    // --- Volcado --------------------------------------------------------------------------------
    const tablas: Record<string, Record<string, unknown>[]> = {};
    for (const tabla of Object.keys(COLUMNAS)) tablas[tabla] = await volcar(c, tabla);

    // La duración medida de la ingesta cambia en cada corrida: se fija para que el archivo sea estable.
    for (const f of tablas.snapshot ?? []) {
      const resumen = f.resumen as Record<string, unknown>;
      if ('duracion_ms' in resumen) resumen.duracion_ms = 0;
    }

    // El tablero lee solo el último estado de cada inscripción (las tendencias salen de los
    // indicadores): se conserva el último corte de cada comisión para que el seed pese menos.
    const ultimoCorte = new Map<string, string>();
    for (const e of tablas.estado_alumno ?? []) {
      const clave = e.comision_id as string;
      const corte = e.fecha_corte as string;
      if ((ultimoCorte.get(clave) ?? '') < corte) ultimoCorte.set(clave, corte);
    }
    tablas.estado_alumno = (tablas.estado_alumno ?? []).filter(
      (e) => ultimoCorte.get(e.comision_id as string) === e.fecha_corte,
    );

    // Identificadores deterministas para las tablas cuyo id lo genera la base.
    const nuevo = new Map<string, string>();
    const mapear = (tabla: string, clave: (f: Record<string, unknown>) => string): void => {
      for (const fila of tablas[tabla] ?? []) {
        const id = fila.id as string;
        nuevo.set(id, uuidDeterminista(`seed/${tabla}/${clave(fila)}`));
      }
    };
    const s = (v: unknown): string => String(v);
    mapear('alumno', (f) => `${s(f.campus_id)}/${s(f.moodle_user_id)}`);
    mapear('snapshot', (f) => `${s(f.comision_id)}/${s(f.fecha_corte)}/${s(f.estado)}/${s(f.hash)}`);
    mapear('inscripcion', (f) => `${nuevo.get(s(f.alumno_id)) ?? ''}/${s(f.comision_id)}`);
    mapear('resultado', (f) => `${nuevo.get(s(f.inscripcion_id)) ?? ''}/${s(f.actividad_id)}`);
    mapear('estado_alumno', (f) => `${nuevo.get(s(f.snapshot_id)) ?? ''}/${nuevo.get(s(f.inscripcion_id)) ?? ''}`);
    mapear('indicador_comision', (f) => `${s(f.comision_id)}/${s(f.fecha)}`);
    mapear('indicador_dictado', (f) => `${s(f.dictado_id)}/${s(f.fecha)}`);
    mapear('indicador_carrera', (f) => `${s(f.carrera_id)}/${s(f.fecha)}`);
    mapear('alcance', (f) => `${s(f.user_id)}/${s(f.tipo)}/${s(f.ref_id)}`);
    mapear('alerta', (f) => `${s(f.clave)}/${s(f.abierta_en)}`);

    const texto = JSON.stringify(tablas).replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
      (uuid) => nuevo.get(uuid) ?? uuid,
    );
    const remapeadas = JSON.parse(texto) as Record<string, Record<string, unknown>[]>;
    for (const [tabla, filas] of Object.entries(remapeadas)) {
      const llave = (f: Record<string, unknown>): string =>
        s(f.id ?? `${s(f.user_id)}/${s(f.rol)}/${s(f.capacidad)}`);
      filas.sort((a, b) => (llave(a) < llave(b) ? -1 : llave(a) > llave(b) ? 1 : 0));
      remapeadas[tabla] = filas;
    }

    const usuariosFilas = await c.query<{ id: string; email: string; nombre: string }>(
      `SELECT u.id::text AS id, u.email, p.nombre FROM auth.users u JOIN public.perfil p ON p.user_id = u.id ORDER BY u.email`,
    );
    const seed = ordenarClaves({
      meta: {
        version: 1,
        generado_por: 'generador-sintetico',
        semilla: SEMILLA,
        referencia: new Date(REFERENCIA).toISOString(),
        descripcion: PRESENTACION
          ? 'Seed sintético del demo publicado: 1 campus, 4 materias y 17 comisiones (de 22 a 53 alumnos), con tamaños, abandono y demora de corrección calibrados con cifras agregadas reales (sin datos personales), y 10 cortes semanales. Clasificación, indicadores y alertas son los del cálculo real (change 7).'
          : 'Seed sintético del modo demo: 1 campus, 3 materias, 4 comisiones por materia y 10 cortes semanales. Clasificación, indicadores y alertas son los del cálculo real (change 7).',
      },
      usuarios: usuariosFilas,
      perfiles_demo: [
        { clave: 'admin', user_id: ADMIN, etiqueta: 'Administración' },
        { clave: 'coordinacion', user_id: COORDINACION, etiqueta: 'Coordinación de carrera' },
        { clave: 'tutor', user_id: TUTOR, etiqueta: 'Tutor de una comisión (Programación I, comisión 1)' },
      ],
      tablas: remapeadas,
    });
    writeFileSync(DESTINO, `${JSON.stringify(seed)}\n`, 'utf8');
    for (const [tabla, filas] of Object.entries(remapeadas)) console.log(`${tabla}: ${String(filas.length)}`);
    await db.close();
  });
});
