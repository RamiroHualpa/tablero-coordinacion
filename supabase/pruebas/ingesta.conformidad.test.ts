/**
 * Ingesta (change 4): conformidad con el corpus del contrato (`contrato/ejemplos/`). Los ejemplos
 * válidos se ingestan y dejan los hechos esperados; los inválidos nunca producen ERROR_INTERNO ni
 * una excepción de PostgreSQL, y cada uno tiene un resultado esperado explícito: la base solo
 * valida lo que protege su integridad, el resto lo valida la skill con el validador del contrato.
 */

import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, crearBase, ids, type Cliente, type Db } from './arnes';
import {
  CARPETA_EJEMPLOS,
  contarHechos,
  escalarSnapshot,
  escenario,
  ingestar,
  leerEjemplo,
  leerEjemploTexto,
  listarValidos,
  variante,
  type Documento,
  type RespuestaIngesta,
  req,
} from './ingesta';

let db: Db;
let completo: Documento;

beforeAll(async () => {
  db = await crearBase();
  completo = leerEjemplo('validos/completo.json');
}, 60_000);

afterAll(async () => {
  await db.close();
});

const ADMIN = 'admin.prueba@example.edu';

function comoAdmin<T>(fn: (c: Cliente) => Promise<T>): Promise<T> {
  return como(db, ids.usuario(ADMIN), fn, async (c) => {
    await escenario(c, completo, { rol: 'admin', alcance: 'ninguno', email: ADMIN });
  });
}

describe('ejemplos válidos', () => {
  it.each(listarValidos())('%s se ingesta, deja los hechos esperados y es idempotente', async (ruta) => {
    const doc = leerEjemplo(ruta);
    await comoAdmin(async (c) => {
      const r = await ingestar(c, doc);
      expect(r, ruta).toMatchObject({ ok: true, duplicado: false });
      expect(r.snapshots).toHaveLength(doc.comisiones.length);

      const alumnos = doc.comisiones.flatMap((k) => k.alumnos);
      const inscripciones = alumnos.length;
      const resultados = alumnos.reduce((n, a) => n + a.resultados.length, 0);
      const unicos = new Set(alumnos.map((a) => a.moodle_user_id)).size;
      const docentes = doc.comisiones.reduce((n, k) => n + k.docentes.length, 0);
      await c.cambiarA('dueno');
      expect(await contarHechos(c)).toEqual({
        alumno: unicos,
        inscripcion: inscripciones,
        resultado: resultados,
        resultado_historial: 0,
        estado_alumno: inscripciones,
        snapshot: doc.comisiones.length,
        actividad: doc.actividades.length,
        comision: doc.comisiones.length,
        docente_comision: docentes,
      });
      // Los textos (acentos, eñes, símbolos) se guardan tal como llegan.
      const guardados = await c.query<{ apellido: string; nombres: string }>('SELECT apellido, nombres FROM public.alumno');
      expect(new Set(guardados.map((g) => `${g.apellido}|${g.nombres}`))).toEqual(new Set(alumnos.map((a) => `${a.apellido}|${a.nombres}`)));
      const titulos = await c.query<{ titulo: string }>('SELECT titulo FROM public.actividad');
      expect(new Set(titulos.map((t) => t.titulo))).toEqual(new Set(doc.actividades.map((a) => a.titulo)));
      // Cada fila de la serie respeta la coherencia de los accesos del documento.
      const accesos = await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.estado_alumno
          WHERE (acceso_materia = 'registrado') <> (ultimo_acceso_materia IS NOT NULL)
             OR (acceso_campus = 'registrado') <> (ultimo_acceso_campus IS NOT NULL)`,
      );
      expect(accesos[0]?.n).toBe(0);

      await c.cambiarA(ids.usuario(ADMIN));
      const otra = await ingestar(c, doc);
      expect(otra).toMatchObject({ ok: true, duplicado: true });
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.snapshot')).toBe(doc.comisiones.length);
    });
  });

  it('completo: los valores guardados coinciden con el documento', async () => {
    await comoAdmin(async (c) => {
      await ingestar(c, completo);
      await c.cambiarA('dueno');
      const nota = await c.valor<string>(
        `SELECT r.nota::text FROM public.resultado r JOIN public.actividad a ON a.id = r.actividad_id
           JOIN public.inscripcion i ON i.id = r.inscripcion_id JOIN public.alumno al ON al.id = i.alumno_id
          WHERE al.moodle_user_id = 900101 AND a.cmid = 90002`,
      );
      expect(Number(nota)).toBe(7.5);
      const estados = await c.query<{ estado: string; motivo_baja: string | null }>(
        `SELECT i.estado, i.motivo_baja FROM public.inscripcion i JOIN public.alumno a ON a.id = i.alumno_id WHERE a.moodle_user_id = 900104`,
      );
      expect(estados).toEqual([{ estado: 'baja', motivo_baja: 'suspendido_en_moodle' }]);
      const sinDato = await c.query<{ acceso_materia: string; acceso_campus: string }>(
        `SELECT e.acceso_materia, e.acceso_campus FROM public.estado_alumno e
           JOIN public.inscripcion i ON i.id = e.inscripcion_id JOIN public.alumno a ON a.id = i.alumno_id WHERE a.moodle_user_id = 900104`,
      );
      expect(sinDato).toEqual([{ acceso_materia: 'sin_dato', acceso_campus: 'sin_dato' }]);
    });
  });
});

type Esperado = { acepta: true; aviso?: string } | { codigo: string; problema?: string } | { entrada: true };

/**
 * Resultado esperado de la RPC para cada ejemplo inválido del contrato. «acepta» significa que la
 * base lo recibe de forma consistente: ese defecto lo detecta el validador del contrato antes de
 * subir, y la base no lo necesita para proteger su integridad.
 */
const ESPERADOS: Record<string, Esperado> = {
  'invalidos/acceso_incoherente_nunca_con_fecha.json': { codigo: 'FORMA_INVALIDA', problema: 'ACCESO_INCOHERENTE' },
  'invalidos/acceso_incoherente_registrado_sin_fecha.json': { codigo: 'FORMA_INVALIDA', problema: 'ACCESO_INCOHERENTE' },
  'invalidos/acceso_incoherente_sin_dato_con_fecha.json': { codigo: 'FORMA_INVALIDA', problema: 'ACCESO_INCOHERENTE' },
  'invalidos/actividad_duplicada.json': { codigo: 'FORMA_INVALIDA', problema: 'ACTIVIDAD_DUPLICADA' },
  'invalidos/alumno_duplicado.json': { codigo: 'FORMA_INVALIDA', problema: 'ALUMNO_DUPLICADO' },
  'invalidos/comision_duplicada.json': { codigo: 'FORMA_INVALIDA', problema: 'COMISION_DUPLICADA' },
  'invalidos/docente_duplicado.json': { codigo: 'FORMA_INVALIDA', problema: 'DOCENTE_DUPLICADO' },
  'invalidos/escala_incoherente.json': { acepta: true },
  'invalidos/esquema_acceso_fuera_de_enumeracion.json': { codigo: 'FORMA_INVALIDA', problema: 'FUERA_DE_ENUMERACION' },
  'invalidos/esquema_acceso_omitido.json': { codigo: 'FORMA_INVALIDA', problema: 'FALTANTE' },
  'invalidos/esquema_alias_invalido.json': { codigo: 'CAMPUS_NO_REGISTRADO' },
  'invalidos/esquema_condicion_derivada.json': { acepta: true },
  'invalidos/esquema_contrato_equivocado.json': { codigo: 'CONTRATO_DESCONOCIDO' },
  'invalidos/esquema_email_en_alumno.json': { acepta: true },
  'invalidos/esquema_extension_no_objeto.json': { acepta: true },
  'invalidos/esquema_fecha_sin_zona.json': { codigo: 'FORMA_INVALIDA', problema: 'FECHA_INVALIDA' },
  'invalidos/esquema_hash_mal_formado.json': { codigo: 'FORMA_INVALIDA', problema: 'FORMATO_INVALIDO' },
  'invalidos/esquema_modo_desconocido.json': { codigo: 'FORMA_INVALIDA', problema: 'FUERA_DE_ENUMERACION' },
  'invalidos/esquema_modulo_fuera_de_enumeracion.json': { codigo: 'FORMA_INVALIDA', problema: 'FUERA_DE_ENUMERACION' },
  'invalidos/esquema_propiedad_desconocida.json': { acepta: true },
  'invalidos/esquema_propiedad_omitida.json': { acepta: true },
  'invalidos/esquema_sin_comisiones.json': { codigo: 'FORMA_INVALIDA', problema: 'ARREGLO_VACIO' },
  'invalidos/extensiones_demasiado_grandes.json': { acepta: true },
  'invalidos/fecha_invalida_hora_25.json': { codigo: 'FORMA_INVALIDA', problema: 'FECHA_INVALIDA' },
  'invalidos/fecha_invalida_mes_inexistente.json': { codigo: 'FORMA_INVALIDA', problema: 'FECHA_INVALIDA' },
  'invalidos/fecha_posterior_al_corte_acceso.json': { acepta: true },
  'invalidos/fecha_posterior_al_corte_entrega.json': { acepta: true },
  'invalidos/fecha_posterior_al_corte_generacion.json': { acepta: true },
  'invalidos/hash_no_coincide.json': { acepta: true },
  'invalidos/json_invalido.json': { entrada: true },
  'invalidos/matriz_incompleta.json': { acepta: true, aviso: 'MATRIZ_INCOMPLETA' },
  'invalidos/nota_fuera_de_rango_escala.json': { acepta: true },
  'invalidos/nota_fuera_de_rango_maxima.json': { acepta: true },
  'invalidos/nota_fuera_de_rango_negativa.json': { acepta: true },
  'invalidos/numero_no_soportado_decimales.json': { acepta: true },
  'invalidos/numero_no_soportado_en_extensiones.json': { acepta: true },
  'invalidos/resultado_actividad_inexistente.json': { codigo: 'FORMA_INVALIDA', problema: 'RESULTADO_ACTIVIDAD_INEXISTENTE' },
  'invalidos/resultado_duplicado.json': { codigo: 'FORMA_INVALIDA', problema: 'RESULTADO_DUPLICADO' },
  'invalidos/resultado_incoherente_corregida_sin_nota.json': { acepta: true },
  'invalidos/resultado_incoherente_no_aplica_con_correccion.json': { acepta: true },
  'invalidos/resultado_incoherente_nota_sin_correccion.json': { acepta: true },
  'invalidos/resultado_incoherente_sin_entrega_con_fecha.json': { acepta: true },
  'invalidos/resultado_incoherente_texto_sin_nota.json': { acepta: true },
  'invalidos/texto_no_normalizado_acento_combinante.json': { acepta: true },
  'invalidos/texto_no_normalizado_caracter_de_control.json': { acepta: true },
  'invalidos/texto_no_normalizado_sustituto_suelto.json': { entrada: true },
  'invalidos/version_no_soportada_malformada.json': { codigo: 'VERSION_NO_SOPORTADA' },
  'invalidos/version_no_soportada_mayor.json': { codigo: 'VERSION_NO_SOPORTADA' },
  'invalidos/version_no_soportada_menor_nueva.json': { codigo: 'VERSION_NO_SOPORTADA' },
};

interface CasoManifiesto {
  archivo?: string;
  id?: string;
  valido: boolean;
}

const MANIFIESTO = (JSON.parse(readFileSync(new URL('casos.json', CARPETA_EJEMPLOS), 'utf8')) as { casos: CasoManifiesto[] }).casos;
const INVALIDOS = MANIFIESTO.filter((c) => !c.valido && c.archivo !== undefined).flatMap((c) => (c.archivo === undefined ? [] : [c.archivo]));

describe('ejemplos inválidos', () => {
  it('cada ejemplo del manifiesto tiene un resultado esperado y no sobran', () => {
    expect([...INVALIDOS].sort()).toEqual(Object.keys(ESPERADOS).sort());
  });

  it.each(INVALIDOS)('%s: nunca ERROR_INTERNO ni una excepción de PostgreSQL', async (archivo) => {
    const esperado = ESPERADOS[archivo];
    expect(esperado, `falta el resultado esperado de ${archivo}`).toBeDefined();
    const texto = leerEjemploTexto(archivo);
    await comoAdmin(async (c) => {
      if (esperado !== undefined && 'entrada' in esperado) {
        // PostgreSQL rechaza el texto al convertirlo a jsonb, antes de entrar a la función: PostgREST
        // respondería 400 sin llamarla. El validador del contrato ya lo marca como inválido.
        const error = await c.intentar('SELECT public.ingestar_snapshot($1::jsonb) AS r', [texto]);
        expect(error?.codigo, archivo).toMatch(/^2/);
        return;
      }
      // Una excepción de PostgreSQL haría fallar la prueba aquí.
      const r: RespuestaIngesta = await ingestar(c, texto);
      expect(r.codigo, archivo).not.toBe('ERROR_INTERNO');
      if (esperado === undefined) return;
      if ('acepta' in esperado) {
        expect(r, archivo).toMatchObject({ ok: true });
        if (esperado.aviso !== undefined) expect(r.avisos?.map((a) => a.codigo)).toContain(esperado.aviso);
      } else if ('codigo' in esperado) {
        expect(r, archivo).toMatchObject({ ok: false, codigo: esperado.codigo });
        if (esperado.problema !== undefined) {
          const detalles = r.detalles as { problema: string }[];
          expect(detalles.map((d) => d.problema), archivo).toContain(esperado.problema);
        }
      }
    });
  });

  it('un snapshot de 1500 alumnos por 100 actividades (más de 5 MiB) responde SNAPSHOT_DEMASIADO_GRANDE', async () => {
    const enorme = await escalarSnapshot(completo, 1500, { actividades: 100 });
    await comoAdmin(async (c) => {
      const r = await ingestar(c, enorme);
      expect(r).toMatchObject({ ok: false, codigo: 'SNAPSHOT_DEMASIADO_GRANDE' });
      await c.cambiarA('dueno');
      expect(await c.cuenta('public.alumno')).toBe(0);
    });
  }, 120_000);
});

describe('todo o nada entre comisiones de un documento', () => {
  it('si la segunda comisión es obsoleta no se aplica ninguna', async () => {
    const varias = leerEjemplo('validos/varias_comisiones.json');
    const solo9102Nueva = await variante(varias, (d) => {
      d.fecha_corte = '2026-11-25T10:00:00-03:00';
      d.generado.en = '2026-11-25T10:00:05-03:00';
      d.comisiones = [req(d.comisiones[1])] as Documento['comisiones'];
    });
    await como(
      db,
      ids.usuario(ADMIN),
      async (c) => {
        expect(await ingestar(c, solo9102Nueva)).toMatchObject({ ok: true });
        await c.cambiarA('dueno');
        const antes = await contarHechos(c);
        await c.cambiarA(ids.usuario(ADMIN));
        // Documento con 9101 (nunca cargada) y 9102 (ya cargada con un corte posterior).
        const dosComisiones = await variante(varias, (d) => {
          d.comisiones = [req(d.comisiones[0]), req(d.comisiones[1])] as Documento['comisiones'];
        });
        const r = await ingestar(c, dosComisiones);
        expect(r).toMatchObject({ ok: false, codigo: 'SNAPSHOT_OBSOLETO' });
        await c.cambiarA('dueno');
        const despues = await contarHechos(c);
        // Solo suman las dos filas «rechazado» (una por comisión existente del documento).
        expect(despues).toEqual({ ...antes, snapshot: (antes.snapshot ?? 0) + 2 });
        expect(await c.cuenta('public.inscripcion', `comision_id IN (SELECT id FROM public.comision WHERE moodle_group_id = 9101)`)).toBe(0);
        expect(await c.cuenta('public.resultado', `comision_id IN (SELECT id FROM public.comision WHERE moodle_group_id = 9101)`)).toBe(0);
        expect(await c.cuenta('public.snapshot', `estado = 'aplicado'`)).toBe(1);
      },
      async (c) => {
        await escenario(c, varias, { rol: 'admin', alcance: 'ninguno', comisiones: true, email: ADMIN });
      },
    );
  });
});
