/**
 * Conformidad del validador TypeScript con el corpus compartido `contrato/ejemplos/casos.json`.
 *
 * La prueba gemela de Python (`contrato/python/tests/test_conformidad.py`) lee el mismo manifiesto:
 * una divergencia entre validadores hace fallar la prueba de uno de los dos.
 */

import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { ResultadoValidacion } from './errores';
import { RAIZ_CONTRATO, leerJson, leerTexto, volumen } from './pruebas/documentos';
import { validar, validarTexto } from './validador';

interface Caso {
  archivo?: string;
  id?: string;
  construccion?: { tipo: string; alumnos: number; actividades: number };
  valido: boolean;
  codigos: string[];
  rutas: string[];
}

const CASOS = (leerJson('ejemplos/casos.json') as { casos: Caso[] }).casos;
const CATALOGO = new Set((leerJson('codigos.json') as { codigos: { codigo: string }[] }).codigos.map((c) => c.codigo));

const identificador = (caso: Caso): string => caso.archivo ?? caso.id ?? '?';

async function ejecutar(caso: Caso): Promise<ResultadoValidacion> {
  if (caso.archivo !== undefined) return validarTexto(leerTexto(`ejemplos/${caso.archivo}`));
  const receta = caso.construccion;
  if (receta?.tipo !== 'volumen') throw new Error(`receta desconocida en ${identificador(caso)}`);
  return validar(await volumen(receta.alumnos, receta.actividades));
}

describe('corpus compartido', () => {
  it.each(CASOS.map((caso) => [identificador(caso), caso] as const))(
    'da el veredicto, los códigos y las rutas esperados: %s',
    async (_nombre, caso) => {
      const r = await ejecutar(caso);
      expect(r.valido).toBe(caso.valido);
      expect([...new Set(r.errores.map((e) => e.codigo))].sort()).toEqual([...caso.codigos].sort());
      const obtenidas = new Set(r.errores.map((e) => e.ruta));
      for (const esperada of caso.rutas) expect(obtenidas).toContain(esperada);
    },
    60_000,
  );

  it('cumple la cobertura mínima del manifiesto', () => {
    const validos = CASOS.filter((c) => c.valido);
    expect(validos.length).toBeGreaterThanOrEqual(6);
    const nombres = validos.map((c) => (c.archivo ?? '').replace(/^validos\/|\.json$/g, ''));
    expect(nombres).toEqual(
      expect.arrayContaining(['minimo', 'completo', 'varias_comisiones', 'con_extensiones', 'escala_no_numerica', 'unicode']),
    );
    const cubiertos = new Set(CASOS.filter((c) => !c.valido).flatMap((c) => c.codigos));
    expect([...CATALOGO].filter((codigo) => !cubiertos.has(codigo))).toEqual([]);
    expect([...cubiertos].filter((codigo) => !CATALOGO.has(codigo))).toEqual([]);
  });

  it('cada inválido tiene un solo defecto', () => {
    for (const caso of CASOS.filter((c) => !c.valido)) expect(caso.codigos, identificador(caso)).toHaveLength(1);
  });

  it('no hay archivos huérfanos ni entradas sin archivo', () => {
    const enDisco = ['validos', 'invalidos'].flatMap((carpeta) =>
      readdirSync(`${RAIZ_CONTRATO}ejemplos/${carpeta}`)
        .filter((nombre) => nombre.endsWith('.json'))
        .map((nombre) => `${carpeta}/${nombre}`),
    );
    const enManifiesto = CASOS.flatMap((c) => (c.archivo === undefined ? [] : [c.archivo]));
    expect(enDisco.filter((ruta) => !enManifiesto.includes(ruta))).toEqual([]);
    expect(enManifiesto.filter((ruta) => !enDisco.includes(ruta))).toEqual([]);
    expect(CASOS.filter((c) => c.archivo === undefined).map((c) => c.id)).toEqual(['snapshot_demasiado_grande']);
  });

  it('todo código emitido existe en el catálogo', async () => {
    const emitidos = new Set<string>();
    for (const caso of CASOS) for (const e of (await ejecutar(caso)).errores) emitidos.add(e.codigo);
    expect([...emitidos].filter((codigo) => !CATALOGO.has(codigo))).toEqual([]);
  }, 120_000);
});
