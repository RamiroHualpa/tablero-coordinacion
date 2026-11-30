/**
 * La cobertura mínima que exige la spec de vectores: cada operador del esquema y cada código de
 * validación aparecen en los vectores, y el esquema, el validador y el evaluador hablan de lo mismo.
 */

import { describe, expect, it } from 'vitest';

import { CODIGOS_DE_AVISO, CODIGOS_DE_ERROR, OPERADORES } from './index';
import { leerJson, listarPlantillas, listarVectores, operadoresUsados, RAIZ_REGLAS } from './pruebas/soporte';

interface EsquemaReglas {
  $defs: { expr: { oneOf: { required: string[] }[] } };
}

const esquema = leerJson(`${RAIZ_REGLAS}reglas.schema.json`) as EsquemaReglas;
const operadoresDelEsquema = esquema.$defs.expr.oneOf.map((rama) => rama.required[0] ?? '');
const vectores = listarVectores();
const plantillas = new Map(listarPlantillas().map(({ plantilla }) => [plantilla.id, plantilla]));

describe('cobertura de los vectores', () => {
  it('los operadores del esquema son los del validador', () => {
    expect([...operadoresDelEsquema].sort()).toEqual([...OPERADORES].sort());
  });

  it('cada operador del esquema aparece en las reglas de los vectores', () => {
    const usados = new Set<string>();
    for (const { contenido } of vectores) {
      operadoresUsados(contenido.reglas, usados);
      for (const caso of contenido.casos) operadoresUsados(caso.reglas, usados);
      if (contenido.plantilla !== undefined) operadoresUsados(plantillas.get(contenido.plantilla)?.reglas, usados);
    }
    const sinCubrir = operadoresDelEsquema.filter((operador) => !usados.has(operador));
    expect(sinCubrir, 'operadores sin vectores').toEqual([]);
  });

  it('cada código de error aparece en algún caso con «errores»', () => {
    const esperados = new Set<string>();
    for (const { contenido } of vectores) {
      for (const caso of contenido.casos) {
        for (const codigo of (caso.esperado?.errores ?? []) as string[]) esperados.add(codigo);
      }
    }
    expect(CODIGOS_DE_ERROR.filter((codigo) => !esperados.has(codigo)), 'errores sin vectores').toEqual([]);
  });

  it('cada código de aviso aparece en algún caso con «avisos»', () => {
    const esperados = new Set<string>();
    for (const { contenido } of vectores) {
      for (const caso of contenido.casos) {
        for (const codigo of (caso.esperado?.avisos ?? []) as string[]) esperados.add(codigo);
      }
    }
    expect(CODIGOS_DE_AVISO.filter((codigo) => !esperados.has(codigo)), 'avisos sin vectores').toEqual([]);
  });

  it('cada plantilla tiene su archivo de vectores', () => {
    const conVectores = new Set(vectores.map(({ contenido }) => contenido.plantilla));
    for (const id of plantillas.keys()) expect(conVectores.has(id), id).toBe(true);
  });

  it('los vectores no contienen datos de personas: solo claves de actividad', () => {
    for (const { archivo } of vectores) {
      const texto = JSON.stringify(leerJson(`${RAIZ_REGLAS}vectores/${archivo}`));
      expect(texto, archivo).not.toMatch(/@|moodle_user_id|apellido|nombres/u);
    }
  });
});
