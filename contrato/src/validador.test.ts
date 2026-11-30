/** Escenarios de las specs esquema-del-snapshot, reglas-de-coherencia y versionado-del-contrato. */

import { describe, expect, it } from 'vitest';

import type { ResultadoValidacion } from './errores';
import { conHash, documentoBase, modificado, resultado } from './pruebas/documentos';
import type { Json, JsonObjeto } from './pruebas/documentos';
import { validar, validarTexto } from './validador';

const ALUMNO0 = '/comisiones/0/alumnos/0';
const RESULTADO0 = `${ALUMNO0}/resultados/0`;

const codigos = (r: ResultadoValidacion): string[] => [...new Set(r.errores.map((e) => e.codigo))].sort();
const rutas = (r: ResultadoValidacion): Set<string> => new Set(r.errores.map((e) => e.ruta));

async function con(...cambios: [string, Json][]): Promise<ResultadoValidacion> {
  return validar(await modificado(await documentoBase(), ...cambios));
}

function lista(documento: JsonObjeto, clave: string): JsonObjeto[] {
  return documento[clave] as JsonObjeto[];
}

function elemento<T>(valores: readonly T[], posicion: number): T {
  const valor = valores[posicion];
  if (valor === undefined) throw new Error(`sin elemento ${String(posicion)}`);
  return valor;
}

function primeraComision(documento: JsonObjeto): JsonObjeto {
  const comision = lista(documento, 'comisiones')[0];
  if (comision === undefined) throw new Error('sin comisiones');
  return comision;
}

describe('esquema del snapshot', () => {
  it('el documento base es válido', async () => {
    const r = await validar(await documentoBase());
    expect(r.valido).toBe(true);
    expect(r.errores).toEqual([]);
  });

  it('acepta un documento mínimo con una comisión sin alumnos', async () => {
    const documento = await documentoBase();
    documento.actividades = lista(documento, 'actividades').slice(0, 1);
    primeraComision(documento).alumnos = [];
    expect((await validar(await conHash(documento))).valido).toBe(true);
  });

  it('rechaza otro contrato, un modo desconocido y un hash de 63 caracteres', async () => {
    const otro = await con(['/contrato', 'otro.contrato']);
    expect(codigos(otro)).toEqual(['ESQUEMA']);
    expect(rutas(otro)).toContain('/contrato');
    expect(rutas(await con(['/generado/modo', 'administrador']))).toContain('/generado/modo');
    const documento = await documentoBase();
    (documento.generado as JsonObjeto).hash = 'a'.repeat(63);
    const corto = await validar(documento);
    expect(codigos(corto)).toEqual(['ESQUEMA']);
    expect(rutas(corto)).toContain('/generado/hash');
    (documento.generado as JsonObjeto).hash = 'A'.repeat(64);
    expect(rutas(await validar(documento))).toContain('/generado/hash');
  });

  it.each([
    '2026-11-20 10:00:00-03:00',
    '2026-11-20T10:00-03:00',
    '2026-11-20T10:00:00.1234567-03:00',
    '2026-11-20T10:00:00-0300',
    '2026-11-20T10:00:00-03:00\n',
    '٢٠٢٦-11-20T10:00:00-03:00',
    '2026-11-20T10:00:00',
  ])('rechaza la fecha %j', async (fecha) => {
    const r = await con(['/fecha_corte', fecha]);
    expect(codigos(r)).toEqual(['ESQUEMA']);
    expect(rutas(r)).toContain('/fecha_corte');
  });

  it.each(['2026-11-20T10:00:00Z', '2026-11-20T10:00:00.123456+05:30', '2026-11-20T10:00:00.1-03:00'])(
    'acepta la fecha %s',
    async (fecha) => {
      expect((await con(['/actividades/0/vence', fecha])).valido).toBe(true);
    },
  );

  it('valida campus y dictado', async () => {
    expect(rutas(await con(['/campus/alias', 'TUPaD Central']))).toContain('/campus/alias');
    expect(rutas(await con(['/campus/alias', 'sede-a\n']))).toContain('/campus/alias');
    expect(rutas(await con(['/campus/url', 'ftp://campus-a.example.edu']))).toContain('/campus/url');
    expect((await con(['/dictado/carrera_codigo', 'TUP'])).valido).toBe(true);
    expect(rutas(await con(['/dictado/carrera_codigo', 'tup']))).toContain('/dictado/carrera_codigo');
  });

  it('valida actividades y comisiones', async () => {
    expect(rutas(await con(['/actividades/0/modulo', 'scorm']))).toContain('/actividades/0/modulo');
    expect(rutas(await con(['/comisiones', []]))).toContain('/comisiones');
  });

  it('exige las propiedades anulables con null explícito', async () => {
    const copia = await documentoBase();
    const alumnoCopia = (primeraComision(copia).alumnos as JsonObjeto[])[0];
    if (alumnoCopia === undefined) throw new Error('sin alumnos');
    delete alumnoCopia.acceso_materia;
    expect(rutas(await validar(await conHash(copia)))).toEqual(new Set([ALUMNO0]));
    const otra = await documentoBase();
    const resultadoCopia = ((primeraComision(otra).alumnos as JsonObjeto[])[0]?.resultados as JsonObjeto[])[0];
    if (resultadoCopia === undefined) throw new Error('sin resultados');
    delete resultadoCopia.nota_texto;
    expect(rutas(await validar(await conHash(otra)))).toEqual(new Set([RESULTADO0]));
  });

  it.each([
    ['registrado', '2026-11-19T21:10:00-03:00'],
    ['nunca', null],
    ['sin_dato', null],
  ] as const)('acepta el estado de acceso %s', async (estado, fecha) => {
    const r = await con([`${ALUMNO0}/acceso_materia`, estado], [`${ALUMNO0}/ultimo_acceso_materia`, fecha]);
    expect(r.valido).toBe(true);
  });

  it('rechaza un estado de acceso fuera de la enumeración', async () => {
    expect(rutas(await con([`${ALUMNO0}/acceso_campus`, 'desconocido']))).toContain(`${ALUMNO0}/acceso_campus`);
  });

  it.each(['email', 'dni', 'telefono', 'en_riesgo', 'regular'])('rechaza la propiedad %s (privacidad)', async (propiedad) => {
    const r = await con([`${ALUMNO0}/${propiedad}`, 'x']);
    expect(codigos(r)).toEqual(['ESQUEMA']);
    expect(rutas(r)).toEqual(new Set([ALUMNO0]));
    expect(r.errores[0]?.keyword).toBe('additionalProperties');
  });

  it('rechaza una propiedad desconocida en el encabezado', async () => {
    const r = await con(['/notas_internas', 'x']);
    expect(r.valido).toBe(false);
    expect(rutas(r)).toEqual(new Set(['']));
  });

  it('las extensiones son libres pero cada clave es un objeto', async () => {
    expect((await con([`${ALUMNO0}/extensiones`, { tutor_n4: { a: [1, 'x', null] } }])).valido).toBe(true);
    expect((await con(['/extensiones', { fuente_x: {} }])).valido).toBe(true);
    expect(rutas(await con(['/extensiones', { fuente_x: 5 }]))).toContain('/extensiones/fuente_x');
    expect((await con(['/extensiones', { Mayuscula: {} }])).valido).toBe(false);
  });

  it('los booleanos no son números ni enteros', async () => {
    expect((await con([`${RESULTADO0}/nota`, true])).valido).toBe(false);
    expect((await con(['/dictado/moodle_course_id', true])).valido).toBe(false);
  });

  it('un documento que no es objeto es un error de esquema', async () => {
    expect(codigos(await validar([]))).toEqual(['ESQUEMA']);
    expect(codigos(await validar('texto'))).toEqual(['ESQUEMA']);
    expect(codigos(await validar(null))).toEqual(['ESQUEMA']);
  });
});

describe('fases y formato del resultado', () => {
  it('un error de esquema oculta los de coherencia', async () => {
    const r = await con([`${RESULTADO0}/nota`, 120], ['/campus/alias', 'MAL ALIAS']);
    expect(codigos(r)).toEqual(['ESQUEMA']);
  });

  it('reporta varios errores de coherencia juntos', async () => {
    const r = await con([`${RESULTADO0}/nota`, 120], [`${ALUMNO0}/ultimo_acceso_materia`, null]);
    expect(codigos(r)).toEqual(['ACCESO_INCOHERENTE', 'NOTA_FUERA_DE_RANGO']);
  });
});

describe('unicidad y matriz de resultados', () => {
  it('cmid repetido apunta a la segunda ocurrencia', async () => {
    const documento = await documentoBase();
    lista(documento, 'actividades').push(structuredClone(elemento(lista(documento, 'actividades'), 0)));
    const r = await validar(await conHash(documento));
    expect(codigos(r)).toEqual(['ACTIVIDAD_DUPLICADA']);
    expect(rutas(r)).toEqual(new Set(['/actividades/2']));
  });

  it('detecta comisiones, alumnos y docentes repetidos', async () => {
    const documento = await documentoBase();
    const comision = primeraComision(documento);
    (comision.docentes as Json[]).push(structuredClone((comision.docentes as Json[])[0] ?? null));
    (comision.alumnos as Json[]).push(structuredClone((comision.alumnos as Json[])[0] ?? null));
    lista(documento, 'comisiones').push(structuredClone(comision));
    const r = await validar(await conHash(documento));
    expect(codigos(r)).toEqual(['ALUMNO_DUPLICADO', 'COMISION_DUPLICADA', 'DOCENTE_DUPLICADO']);
    for (const esperada of ['/comisiones/0/docentes/1', '/comisiones/0/alumnos/2', '/comisiones/1']) {
      expect(rutas(r)).toContain(esperada);
    }
  });

  it('el mismo alumno en dos comisiones no es error', async () => {
    const documento = await documentoBase();
    const otra = structuredClone(primeraComision(documento));
    otra.moodle_group_id = 9102;
    lista(documento, 'comisiones').push(otra);
    expect((await validar(await conHash(documento))).valido).toBe(true);
  });

  it('matriz incompleta', async () => {
    const documento = await documentoBase();
    ((primeraComision(documento).alumnos as JsonObjeto[])[0]?.resultados as Json[]).pop();
    const r = await validar(await conHash(documento));
    expect(codigos(r)).toEqual(['MATRIZ_INCOMPLETA']);
    expect(rutas(r)).toEqual(new Set([ALUMNO0]));
  });

  it('resultado duplicado e inexistente', async () => {
    const documento = await documentoBase();
    const resultados = (primeraComision(documento).alumnos as JsonObjeto[])[0]?.resultados as Json[];
    resultados.push(structuredClone(resultados[0] ?? null), resultado(99999));
    const r = await validar(await conHash(documento));
    expect(codigos(r)).toEqual(['RESULTADO_ACTIVIDAD_INEXISTENTE', 'RESULTADO_DUPLICADO']);
    expect(rutas(r)).toEqual(new Set([`${ALUMNO0}/resultados/2`, `${ALUMNO0}/resultados/3`]));
  });

  it('un resultado inexistente que reemplaza a uno real deja la matriz incompleta', async () => {
    const r = await con([`${ALUMNO0}/resultados/1/cmid`, 99999]);
    expect(codigos(r)).toEqual(['MATRIZ_INCOMPLETA', 'RESULTADO_ACTIVIDAD_INEXISTENTE']);
  });
});

describe('coherencia de un resultado', () => {
  it('nota sin corrección', async () => {
    const r = await con([`${RESULTADO0}/correccion`, 'pendiente']);
    expect(codigos(r)).toEqual(['RESULTADO_INCOHERENTE']);
    expect(rutas(r)).toEqual(new Set([RESULTADO0]));
  });

  it.each([
    [[['entrega', 'sin_entrega']]],
    [[['entrega', 'no_aplica'], ['correccion', 'pendiente'], ['nota', null], ['nota_texto', null], ['calificada_en', null], ['entregada_en', null]]],
    [[['correccion', 'pendiente'], ['nota', null], ['nota_texto', null]]],
    [[['nota', null], ['nota_texto', null]]],
    [[['nota', null]]],
  ] as [[string, Json][]][])('regla de resultado incoherente %#', async (cambios) => {
    const r = await con(...cambios.map(([clave, valor]): [string, Json] => [`${RESULTADO0}/${clave}`, valor]));
    expect(codigos(r)).toEqual(['RESULTADO_INCOHERENTE']);
  });

  it('corregida con nota no tiene errores', async () => {
    expect((await con([`${RESULTADO0}/nota`, 80], [`${RESULTADO0}/nota_texto`, '80,00'])).valido).toBe(true);
  });
});

describe('accesos', () => {
  it('registrado sin fecha', async () => {
    const r = await con([`${ALUMNO0}/ultimo_acceso_materia`, null]);
    expect(codigos(r)).toEqual(['ACCESO_INCOHERENTE']);
    expect(rutas(r)).toEqual(new Set([ALUMNO0]));
  });

  it('nunca con fecha', async () => {
    expect(codigos(await con([`${ALUMNO0}/acceso_campus`, 'nunca']))).toEqual(['ACCESO_INCOHERENTE']);
    expect(codigos(await con([`${ALUMNO0}/acceso_materia`, 'sin_dato']))).toEqual(['ACCESO_INCOHERENTE']);
  });

  it('sin dato y sin fecha es válido', async () => {
    const r = await con([`${ALUMNO0}/acceso_materia`, 'sin_dato'], [`${ALUMNO0}/ultimo_acceso_materia`, null]);
    expect(r.valido).toBe(true);
  });
});

describe('notas y escalas', () => {
  it('nota mayor al máximo, negativa y en el límite', async () => {
    expect(codigos(await con([`${RESULTADO0}/nota`, 120]))).toEqual(['NOTA_FUERA_DE_RANGO']);
    expect(codigos(await con([`${RESULTADO0}/nota`, -1]))).toEqual(['NOTA_FUERA_DE_RANGO']);
    expect((await con([`${RESULTADO0}/nota`, 100])).valido).toBe(true);
  });

  it('una actividad sin nota_max solo rechaza notas negativas', async () => {
    expect((await con(['/actividades/0/nota_max', null], [`${RESULTADO0}/nota`, 120])).valido).toBe(true);
  });

  it('escala de tres valores', async () => {
    expect((await validar(await documentoBase())).valido).toBe(true);
    for (const nota of [4, 0, 2.5]) {
      expect(codigos(await con([`${ALUMNO0}/resultados/1/nota`, nota])), String(nota)).toEqual(['NOTA_FUERA_DE_RANGO']);
    }
  });

  it('nota_max distinto de la cantidad de valores', async () => {
    const r = await con(['/actividades/1/nota_max', 4]);
    expect(codigos(r)).toEqual(['ESCALA_INCOHERENTE']);
    expect(rutas(r)).toEqual(new Set(['/actividades/1']));
  });
});

describe('fechas', () => {
  it.each([
    '2026-02-31T10:00:00-03:00',
    '2026-13-01T10:00:00-03:00',
    '2026-04-31T10:00:00-03:00',
    '2026-11-20T25:00:00-03:00',
    '2026-11-20T10:60:00-03:00',
    '2026-11-20T10:00:60-03:00',
    '2026-11-20T10:00:00+24:00',
    '2026-11-20T10:00:00+05:60',
    '2026-00-10T10:00:00Z',
    '2026-11-00T10:00:00Z',
    '2025-02-29T10:00:00Z',
    '0000-01-01T00:00:00Z',
  ])('la fecha inexistente %s', async (fecha) => {
    expect(codigos(await con([`${RESULTADO0}/entregada_en`, fecha]))).toEqual(['FECHA_INVALIDA']);
  });

  it.each(['2024-02-29T10:00:00Z', '2000-02-29T10:00:00Z', '2026-12-31T23:59:59-03:00'])(
    'la fecha existente en el borde %s',
    async (fecha) => {
      expect((await con(['/actividades/0/vence', fecha])).valido).toBe(true);
    },
  );

  it('entrega posterior al corte', async () => {
    const r = await con([`${RESULTADO0}/entregada_en`, '2026-11-21T10:00:00-03:00']);
    expect(codigos(r)).toEqual(['FECHA_POSTERIOR_AL_CORTE']);
    expect(rutas(r)).toEqual(new Set([`${RESULTADO0}/entregada_en`]));
  });

  it('calificación y acceso posteriores al corte', async () => {
    const r = await con(
      [`${RESULTADO0}/calificada_en`, '2026-11-25T10:00:00-03:00'],
      [`${ALUMNO0}/ultimo_acceso_campus`, '2026-11-25T10:00:00-03:00'],
    );
    expect(codigos(r)).toEqual(['FECHA_POSTERIOR_AL_CORTE']);
    expect(r.errores).toHaveLength(2);
  });

  it('tolerancia de 300 segundos', async () => {
    expect((await con([`${RESULTADO0}/entregada_en`, '2026-11-20T10:05:00-03:00'])).valido).toBe(true);
    const r = await con([`${RESULTADO0}/entregada_en`, '2026-11-20T10:05:00.000001-03:00']);
    expect(codigos(r)).toEqual(['FECHA_POSTERIOR_AL_CORTE']);
  });

  it('corte posterior a la generación', async () => {
    const documento = await documentoBase();
    (documento.generado as JsonObjeto).en = '2026-11-19T10:00:00-03:00';
    const r = await validar(await conHash(documento));
    expect(codigos(r)).toEqual(['FECHA_POSTERIOR_AL_CORTE']);
    expect(rutas(r)).toEqual(new Set(['/fecha_corte']));
  });
});

describe('números y textos', () => {
  it('cinco decimales y números enormes', async () => {
    const r = await con([`${RESULTADO0}/nota`, 80.12345]);
    expect(codigos(r)).toEqual(['NUMERO_NO_SOPORTADO']);
    expect(rutas(r)).toEqual(new Set([`${RESULTADO0}/nota`]));
    expect((await con([`${RESULTADO0}/nota`, 80.1234])).valido).toBe(true);
    expect(codigos(await con(['/extensiones', { fuente_x: { n: 1_000_000_001 } }]))).toEqual(['NUMERO_NO_SOPORTADO']);
    expect((await con(['/extensiones', { fuente_x: { n: 1_000_000_000, m: -0.5 } }])).valido).toBe(true);
  });

  it('nombre descompuesto', async () => {
    const r = await con([`${ALUMNO0}/apellido`, 'José']);
    expect(codigos(r)).toEqual(['TEXTO_NO_NORMALIZADO']);
    expect(rutas(r)).toEqual(new Set([`${ALUMNO0}/apellido`]));
    expect((await con([`${ALUMNO0}/apellido`, 'José'])).valido).toBe(true);
  });

  it('caracteres de control y sustitutos sueltos', async () => {
    expect(codigos(await con([`${ALUMNO0}/nombres`, 'Ana\u0007']))).toEqual(['TEXTO_NO_NORMALIZADO']);
    expect(codigos(await con([`${ALUMNO0}/nombres`, 'Ana\u0085']))).toEqual(['TEXTO_NO_NORMALIZADO']);
    expect(codigos(await con([`${ALUMNO0}/nombres`, 'Ana\ud800']))).toEqual(['TEXTO_NO_NORMALIZADO']);
    expect(codigos(await con([`${ALUMNO0}/nombres`, 'Ana \udc00x']))).toEqual(['TEXTO_NO_NORMALIZADO']);
    expect((await con([`${ALUMNO0}/nombres`, 'Ana 😀'])).valido).toBe(true);
  });

  it('tabulación y salto de línea solo en el título de una actividad', async () => {
    expect((await con(['/actividades/0/titulo', 'linea 1\n\tlinea 2'])).valido).toBe(true);
    expect(codigos(await con([`${ALUMNO0}/nombres`, 'Ana\nMaría']))).toEqual(['TEXTO_NO_NORMALIZADO']);
    expect(codigos(await con(['/actividades/0/seccion', 'a\tb']))).toEqual(['TEXTO_NO_NORMALIZADO']);
  });

  it('textos y claves dentro de extensiones', async () => {
    expect(codigos(await con(['/extensiones', { fuente_x: { nota: 'José' } }]))).toEqual(['TEXTO_NO_NORMALIZADO']);
    expect(codigos(await con(['/extensiones', { fuente_x: { 'José': 1 } }]))).toEqual(['TEXTO_NO_NORMALIZADO']);
  });
});

describe('hash y tamaños', () => {
  it('documento alterado después de calcular el hash', async () => {
    const documento = await documentoBase();
    const resultados = (primeraComision(documento).alumnos as JsonObjeto[])[0]?.resultados as JsonObjeto[];
    elemento(resultados, 0).nota = 81;
    const r = await validar(documento);
    expect(codigos(r)).toEqual(['HASH_NO_COINCIDE']);
    expect(rutas(r)).toEqual(new Set(['/generado/hash']));
  });

  it('el hash no depende del bloque generado', async () => {
    const documento = await documentoBase();
    (documento.generado as JsonObjeto).herramienta = 'otra herramienta';
    expect((await validar(documento)).valido).toBe(true);
  });

  it('extensiones desmedidas', async () => {
    expect(codigos(await con(['/extensiones', { fuente_x: { relleno: 'x'.repeat(300 * 1024) } }]))).toEqual([
      'EXTENSIONES_DEMASIADO_GRANDES',
    ]);
    expect((await con(['/extensiones', { fuente_x: { relleno: 'x'.repeat(200 * 1024) } }])).valido).toBe(true);
  });

  it('las extensiones suman entre la raíz y los alumnos', async () => {
    const mitad = { fuente_x: { relleno: 'x'.repeat(140 * 1024) } };
    const r = await con(
      ['/extensiones', mitad],
      [`${ALUMNO0}/extensiones`, mitad],
      ['/comisiones/0/alumnos/1/extensiones', mitad],
    );
    expect(codigos(r)).toEqual(['EXTENSIONES_DEMASIADO_GRANDES']);
  });
});

describe('versionado', () => {
  it.each(['2.0.0', '0.9.0', '1.0', '1', '1.0.0-beta', '01.0.0', 'x', '1.1.0', '1.2.5'])(
    'rechaza la versión %s',
    async (version) => {
      const r = await con(['/version', version]);
      expect(codigos(r)).toEqual(['VERSION_NO_SOPORTADA']);
      expect(rutas(r)).toEqual(new Set(['/version']));
      expect(r.errores[0]?.mensaje).toContain('1.0.x');
    },
  );

  it.each(['1.0.0', '1.0.1', '1.0.17'])('acepta la versión %s', async (version) => {
    expect((await con(['/version', version])).valido).toBe(true);
  });

  it('versión ausente o de otro tipo', async () => {
    const documento = await documentoBase();
    delete documento.version;
    expect(codigos(await validar(documento))).toEqual(['VERSION_NO_SOPORTADA']);
    expect(codigos(await con(['/version', 1]))).toEqual(['VERSION_NO_SOPORTADA']);
  });
});

describe('validarTexto', () => {
  it('devuelve JSON_INVALIDO para un texto que no es JSON', async () => {
    const r = await validarTexto('{no es json');
    expect(r.errores.map((e) => e.codigo)).toEqual(['JSON_INVALIDO']);
    expect(r.errores[0]?.ruta).toBe('');
  });

  it.each(['', 'NaN', '[Infinity]', '{"a": -Infinity}', "{'a': 1}"])('rechaza %j', async (texto) => {
    expect(codigos(await validarTexto(texto))).toEqual(['JSON_INVALIDO']);
  });

  it('equivale a validar', async () => {
    const documento = await documentoBase();
    expect((await validarTexto(JSON.stringify(documento))).valido).toBe(true);
    expect((await validarTexto(JSON.stringify(documento, null, 2))).valido).toBe(true);
  });

  it('un número desbordado se rechaza en el esquema', async () => {
    const texto = JSON.stringify(await documentoBase()).replace('"nota":80', '"nota":1e999');
    expect(codigos(await validarTexto(texto))).toEqual(['ESQUEMA']);
  });

  it('validar no modifica el documento', async () => {
    const documento = await documentoBase();
    const antes = structuredClone(documento);
    await validar(documento);
    expect(documento).toEqual(antes);
  });
});
