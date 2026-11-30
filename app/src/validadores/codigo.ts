/**
 * Generación de validadores precompilados (ajv «standalone»). El sitio se publica con una CSP que no
 * permite `eval`/`new Function` (`script-src 'self'`), y `ajv.compile` genera código con `new Function`:
 * en el navegador fallaría. Por eso los esquemas se compilan acá, en las pruebas, y el código resultante
 * se versiona en `generados/` (lo regenera `npm run validadores:generar -w app`; `validadores.test.ts`
 * falla si quedó desactualizado). La aplicación no importa `ajv` en tiempo de ejecución.
 */

import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020';
import type { Options } from 'ajv';
import type AjvCore from 'ajv/dist/core';
import standaloneCode from 'ajv/dist/standalone';

import esquemaDeReglas from '../../../contrato/reglas/reglas.schema.json';
import { ESQUEMA_CONFIG_PIVOT } from '../vistas/explorador/pivot/esquema';

// `ajv` es CommonJS: según quien lo cargue, el constructor llega directo o dentro de `default`.
function porOmision<T>(modulo: T): T {
  return (modulo as unknown as { default?: T }).default ?? modulo;
}

/**
 * Única dependencia de ejecución que emite ajv para estos esquemas (`maxLength`/`minLength` cuentan
 * puntos de código, no unidades UTF-16). Se copia en línea para que el código generado no importe nada.
 */
const UCS2LENGTH = `function ucs2length(str) {
  const len = str.length;
  let length = 0;
  let pos = 0;
  let value;
  while (pos < len) {
    length++;
    value = str.charCodeAt(pos++);
    if (value >= 0xd800 && value <= 0xdbff && pos < len) {
      value = str.charCodeAt(pos);
      if ((value & 0xfc00) === 0xdc00) pos++;
    }
  }
  return length;
}`;

const ENCABEZADO = `/* eslint-disable */
// Código GENERADO por app/src/validadores/codigo.ts (ajv standalone). No editar a mano:
// npm run validadores:generar -w app
`;

function aCodigo(ajv: AjvCore, esquema: object): string {
  const validar = ajv.compile(esquema);
  let codigo = porOmision(standaloneCode)(ajv, validar);
  codigo = codigo.replaceAll('require("ajv/dist/runtime/ucs2length").default', 'ucs2length');
  if (codigo.includes('require(')) {
    throw new Error('El validador generado todavía depende de un módulo de ajv: agregá su equivalente en línea.');
  }
  const usaUcs2 = codigo.includes('ucs2length');
  // Un módulo ES ya es estricto: la directiva quedaría detrás de `ucs2length` y no tendría efecto.
  codigo = codigo.replace(/^"use strict";/, '');
  return `${ENCABEZADO}${usaUcs2 ? `${UCS2LENGTH}\n` : ''}${codigo}\n`;
}

const BASE: Options = { code: { source: true, esm: true } };

/** Código de los validadores, por nombre de archivo en `generados/`. */
export function codigoDeValidadores(): Record<'reglas.js' | 'pivot.js', string> {
  const Ajv2020Ctor = porOmision(Ajv2020);
  const AjvCtor = porOmision(Ajv);
  return {
    // Mismas opciones que usaban Administración y el Simulador.
    'reglas.js': aCodigo(new Ajv2020Ctor({ ...BASE, allErrors: true, strict: false }), esquemaDeReglas),
    // Mismas opciones que usaba el Explorador.
    'pivot.js': aCodigo(new AjvCtor({ ...BASE, strict: true, allowUnionTypes: true }), ESQUEMA_CONFIG_PIVOT),
  };
}
