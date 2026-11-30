/**
 * Auditorías del esquema `public`. Las usa `auditoria-de-tablas.test.ts` y sirven a los changes que
 * agregan tablas o vistas: una tabla o vista nueva falla hasta que cumple las convenciones.
 */

import type { Cliente } from './arnes';

/** Tablas (ordinarias y particionadas) del esquema public. */
export async function tablasPublicas(cliente: Cliente): Promise<string[]> {
  const filas = await cliente.query<{ relname: string }>(
    `SELECT c.relname
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
      ORDER BY c.relname`,
  );
  return filas.map((f) => f.relname);
}

/** Tablas de public con la seguridad por fila deshabilitada. */
export async function tablasSinRls(cliente: Cliente): Promise<string[]> {
  const filas = await cliente.query<{ relname: string }>(
    `SELECT c.relname
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
      ORDER BY c.relname`,
  );
  return filas.map((f) => f.relname);
}

/**
 * Vistas de public sin `security_invoker = true`. Las vistas materializadas no admiten RLS: toda
 * vista materializada se informa también.
 */
export async function vistasSinSecurityInvoker(cliente: Cliente): Promise<string[]> {
  const filas = await cliente.query<{ relname: string }>(
    `SELECT c.relname
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND (c.relkind = 'm'
             OR (c.relkind = 'v' AND NOT coalesce('security_invoker=true' = ANY (c.reloptions), false)))
      ORDER BY c.relname`,
  );
  return filas.map((f) => f.relname);
}

/** Tablas de public que no figuran en la matriz de pruebas por rol. */
export async function tablasFueraDeLaMatriz(cliente: Cliente, matriz: Record<string, unknown>): Promise<string[]> {
  return (await tablasPublicas(cliente)).filter((tabla) => !(tabla in matriz));
}

/** Tablas de public sin la convención `creado_en` y `actualizado_en` con su disparador. */
export async function tablasSinSello(cliente: Cliente): Promise<string[]> {
  const filas = await cliente.query<{ relname: string }>(
    `SELECT c.relname
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
        AND NOT (
          EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'creado_en' AND NOT a.attisdropped)
          AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'actualizado_en' AND NOT a.attisdropped)
          AND EXISTS (SELECT 1 FROM pg_trigger t
                       WHERE t.tgrelid = c.oid AND NOT t.tgisinternal
                         AND t.tgfoid = 'public.tocar_actualizado_en'::regproc)
        )
      ORDER BY c.relname`,
  );
  return filas.map((f) => f.relname);
}
