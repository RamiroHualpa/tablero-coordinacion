/**
 * Ingesta (change 4): las respuestas que muestra `docs/ingesta.md` son las que devuelve la RPC. La
 * skill de Python interpreta los mismos bloques en `skill/tests/test_supabase.py`.
 */

import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como, crearBase, ids, type Cliente, type Db } from './arnes';
import { escenario, ingestar, leerEjemplo, variante, type Documento } from './ingesta';

const DOCUMENTO = new URL('../../docs/ingesta.md', import.meta.url);

/** Bloque `json` entre `<!-- ejemplo:NOMBRE:inicio -->` y `<!-- ejemplo:NOMBRE:fin -->`. */
function ejemplo(nombre: string): unknown {
  const texto = readFileSync(DOCUMENTO, 'utf8');
  const inicio = texto.indexOf(`<!-- ejemplo:${nombre}:inicio -->`);
  const fin = texto.indexOf(`<!-- ejemplo:${nombre}:fin -->`);
  if (inicio < 0 || fin < inicio) throw new Error(`docs/ingesta.md no tiene el ejemplo «${nombre}»`);
  const bloque = /```json\n([\s\S]*?)```/.exec(texto.slice(inicio, fin));
  if (bloque?.[1] === undefined) throw new Error(`el ejemplo «${nombre}» no tiene un bloque json`);
  return JSON.parse(bloque[1]);
}

/** Reemplaza los identificadores por marcadores fijos (según la clave) y la duración por 0. */
function normalizar(respuesta: unknown): unknown {
  const marcador: Record<string, string> = {
    snapshot_id: '00000000-0000-4000-8000-000000000001',
    comision_id: '00000000-0000-4000-8000-000000000002',
  };
  const texto = JSON.stringify(respuesta).replace(
    /"(snapshot_id|comision_id)":"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"/g,
    (_todo, clave: string) => `"${clave}":"${marcador[clave] ?? ''}"`,
  );
  return JSON.parse(texto.replace(/"duracion_ms":[0-9]+/g, '"duracion_ms":0'));
}

let db: Db;
let completo: Documento;

beforeAll(async () => {
  db = await crearBase();
  completo = leerEjemplo('validos/completo.json');
}, 60_000);

afterAll(async () => {
  await db.close();
});

function comoTutor<T>(fn: (c: Cliente) => Promise<T>): Promise<T> {
  return como(db, ids.usuario('tutor.prueba@example.edu'), fn, async (c) => {
    await escenario(c, completo, { rol: 'tutor', alcance: 'comision', email: 'tutor.prueba@example.edu' });
  });
}

describe('las respuestas documentadas son las de la RPC', () => {
  it('carga aceptada y carga repetida', async () => {
    await comoTutor(async (c) => {
      expect(normalizar(await ingestar(c, completo))).toEqual(ejemplo('respuesta-ok'));
      expect(normalizar(await ingestar(c, completo))).toEqual(ejemplo('respuesta-duplicado'));
    });
  });

  it('FORMA_INVALIDA', async () => {
    const doc = structuredClone(completo);
    const alumno = doc.comisiones[0].alumnos[1];
    const resultado = alumno?.resultados[0];
    if (resultado === undefined) throw new Error('el ejemplo no tiene resultados');
    resultado.cmid = 99999;
    await comoTutor(async (c) => {
      expect(normalizar(await ingestar(c, doc))).toEqual(ejemplo('respuesta-error-forma'));
    });
  });

  it('SNAPSHOT_OBSOLETO', async () => {
    const mismoCorte = await variante(completo, (d) => {
      const r = d.comisiones[0].alumnos[0]?.resultados[0];
      if (r !== undefined) r.nota = 55;
    });
    await comoTutor(async (c) => {
      await ingestar(c, completo);
      expect(normalizar(await ingestar(c, mismoCorte))).toEqual(ejemplo('respuesta-error-obsoleto'));
    });
  });

  it('la llamada con supabase-js usa el parámetro nombrado p_snapshot', () => {
    const texto = readFileSync(DOCUMENTO, 'utf8');
    expect(texto).toContain("supabase.rpc('ingestar_snapshot', { p_snapshot: snapshot })");
    expect(texto).toContain('{"p_snapshot":');
  });
});
