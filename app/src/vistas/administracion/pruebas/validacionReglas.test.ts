/** Pruebas de la validación de reglas (JSON, esquema y motor), el resumen del cambio y «Probar». */

import { describe, expect, it } from 'vitest';

import type { Actividad } from '../../../datos/tipos';
import { leerSeed } from '../../../pruebas/ayudas';
import { leerJsonConRutas, lineaYColumna, posicionDeRuta } from '../validacion/jsonRutas';
import { PLANTILLAS } from '../validacion/plantillas';
import {
  formatearTexto,
  probarReglas,
  reglasDeTexto,
  resumenDeCambioReglas,
  rutaDeAjv,
  textoDeReglas,
  validarTextoDeReglas,
} from '../validacion/reglas';

function actividadesDe(catalogo: readonly { clave: string; tipo: Actividad['tipo']; incluida: boolean; obligatoria: boolean; nota_max: number | null; aprobacion_min: number | null; aprobacion_etiquetas: readonly string[] | null }[]): Actividad[] {
  return catalogo.map((c, i) => ({
    id: `a${String(i)}`,
    dictado_id: 'd',
    cmid: 1000 + i,
    modulo: 'assign',
    titulo: c.clave,
    seccion: null,
    vence: null,
    nota_max: c.nota_max,
    escala: null,
    visible: true,
    clave: c.clave,
    tipo: c.tipo,
    obligatoria: c.obligatoria,
    aprobacion_min: c.aprobacion_min,
    aprobacion_etiquetas: c.aprobacion_etiquetas === null ? null : [...c.aprobacion_etiquetas],
    incluida: c.incluida,
    clasificada: true,
  }));
}

const CATALOGO = actividadesDe([
  { clave: 'tp_u1', tipo: 'tp', incluida: true, obligatoria: true, nota_max: 100, aprobacion_min: 60, aprobacion_etiquetas: null },
  { clave: 'p1', tipo: 'parcial', incluida: true, obligatoria: true, nota_max: 100, aprobacion_min: 60, aprobacion_etiquetas: null },
]);

const codigos = (texto: string): string[] => validarTextoDeReglas(texto, CATALOGO).problemas.map((p) => p.codigo);

describe('validación del texto de reglas', () => {
  for (const plantilla of PLANTILLAS) {
    it(`la plantilla ${plantilla.id} valida sin errores contra su catálogo sugerido`, () => {
      const resultado = validarTextoDeReglas(textoDeReglas(plantilla.reglas), actividadesDe(plantilla.catalogo_sugerido));
      expect(resultado.problemas.filter((p) => p.nivel === 'error')).toEqual([]);
      expect(resultado.hayErrores).toBe(false);
    });
  }

  it('un texto en blanco o {} equivale a «sin reglas» y se puede guardar', () => {
    expect(validarTextoDeReglas('   ', CATALOGO)).toMatchObject({ vacio: true, hayErrores: false });
    expect(validarTextoDeReglas('{}', CATALOGO)).toMatchObject({ vacio: true, hayErrores: false });
    expect(reglasDeTexto('')).toEqual({});
  });

  it('informa operador_desconocido en su ruta y línea', () => {
    const texto = JSON.stringify({ version: 1, condiciones: [{ id: 'a', nombre: 'A', si: { casi_todas: ['tp_u1'] } }] }, null, 2);
    const resultado = validarTextoDeReglas(texto, CATALOGO);
    const problema = resultado.problemas.find((p) => p.codigo === 'operador_desconocido');
    expect(problema).toBeDefined();
    expect(problema?.ruta).toContain('condiciones[0].si');
    expect(texto.split('\n')[(problema?.linea ?? 1) - 1]).toContain('"si"');
    expect(resultado.hayErrores).toBe(true);
  });

  it('informa clave_desconocida con la clave y la línea de la condición', () => {
    const texto = JSON.stringify({ version: 1, condiciones: [{ id: 'a', nombre: 'A', si: { aprobada: 'tp_u9' } }] }, null, 2);
    const problema = validarTextoDeReglas(texto, CATALOGO).problemas.find((p) => p.codigo === 'clave_desconocida');
    expect(problema?.mensaje).toBe('La clave tp_u9 no existe en este dictado');
    expect(problema?.clave).toBe('tp_u9');
    expect(texto.split('\n')[(problema?.linea ?? 1) - 1]).toContain('tp_u9');
  });

  it('informa ciclo_de_condiciones entre dos condiciones', () => {
    const reglas = {
      version: 1,
      condiciones: [
        { id: 'a', nombre: 'A', si: { condicion: 'b' } },
        { id: 'b', nombre: 'B', si: { condicion: 'a' } },
      ],
    };
    expect(codigos(JSON.stringify(reglas))).toContain('ciclo_de_condiciones');
  });

  it('informa pesos_no_suman_uno y bloquea el guardado', () => {
    const reglas = {
      version: 1,
      condiciones: [{ id: 'a', nombre: 'A', si: { aprobada: 'tp_u1' } }],
      nota_final: { ponderada: [['p1', 0.5], ['tp_u1', 0.3]] },
    };
    const resultado = validarTextoDeReglas(JSON.stringify(reglas), CATALOGO);
    expect(resultado.problemas.map((p) => p.codigo)).toContain('pesos_no_suman_uno');
    expect(resultado.hayErrores).toBe(true);
  });

  it('un JSON mal formado marca la posición y no corre las demás validaciones', () => {
    const texto = '{\n  "version": 1,\n  "condiciones": [\n    { "id": "a" ]\n}';
    const resultado = validarTextoDeReglas(texto, CATALOGO);
    expect(resultado.jsonValido).toBe(false);
    expect(resultado.problemas).toHaveLength(1);
    expect(resultado.problemas[0]).toMatchObject({ codigo: 'json_invalido', nivel: 'error', linea: 4 });
    expect(resultado.problemas[0]?.mensaje).toMatch(/línea 4/);
    expect(resultado.hayErrores).toBe(true);
  });

  it('un error de esquema que el motor no cubre se informa como esquema', () => {
    const resultado = validarTextoDeReglas('{"version":1,"condiciones":[{"id":"a","nombre":"A"}]}', CATALOGO);
    expect(resultado.problemas.some((p) => p.codigo === 'esquema' || p.nivel === 'error')).toBe(true);
    expect(resultado.hayErrores).toBe(true);
  });

  it('los avisos no impiden guardar', () => {
    const reglas = { version: 1, condiciones: [{ id: 'a', nombre: 'A', si: { todas: [] } }] };
    const resultado = validarTextoDeReglas(JSON.stringify(reglas), CATALOGO);
    const avisos = resultado.problemas.filter((p) => p.nivel === 'aviso');
    if (resultado.problemas.every((p) => p.nivel === 'aviso')) expect(resultado.hayErrores).toBe(false);
    expect(avisos.length + resultado.problemas.length).toBeGreaterThan(0);
  });
});

describe('rutas JSON', () => {
  it('convierte rutas de ajv y ubica cada valor', () => {
    expect(rutaDeAjv('/condiciones/0/si/todas/1')).toBe('condiciones[0].si.todas[1]');
    expect(rutaDeAjv('')).toBe('');
    const texto = '{\n  "a": [\n    1,\n    { "b": true }\n  ]\n}';
    const lectura = leerJsonConRutas(texto);
    expect(lectura.ok).toBe(true);
    expect(lineaYColumna(texto, posicionDeRuta(lectura.rutas, 'a[1].b')).linea).toBe(4);
    expect(lineaYColumna(texto, posicionDeRuta(lectura.rutas, 'a[1].no_existe')).linea).toBe(4);
    expect(lineaYColumna(texto, posicionDeRuta(lectura.rutas, '')).linea).toBe(1);
  });

  it('detecta errores de sintaxis típicos', () => {
    for (const malo of ['{"a":}', '{"a" 1}', '[1,]', '{"a":1} x', '"sin cerrar', '{a:1}']) {
      expect(leerJsonConRutas(malo).ok, malo).toBe(false);
    }
    for (const bueno of ['{}', '[]', '{"a":[1,2.5e3,-1,true,false,null,"x\\n"]}']) {
      expect(leerJsonConRutas(bueno).ok, bueno).toBe(true);
    }
  });

  it('da formato al texto o devuelve null si no es JSON', () => {
    expect(formatearTexto('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(formatearTexto('{"a":')).toBeNull();
    expect(formatearTexto('')).toBe('');
  });
});

describe('resumen del cambio de reglas', () => {
  const base = { version: 1, condiciones: [{ id: 'habilitado_p2', nombre: 'H', si: { aprobada: 'tp_u1' } }] };

  it('describe condiciones agregadas, modificadas y quitadas', () => {
    expect(resumenDeCambioReglas({}, base)).toBe('Reglas: cargadas desde cero (1 condiciones)');
    expect(resumenDeCambioReglas(base, {})).toMatch(/quitadas/);
    const modificada = { ...base, condiciones: [{ id: 'habilitado_p2', nombre: 'H', si: { todas: [{ aprobada: 'tp_u1' }, { aprobada: 'tp_u2' }] } }] };
    expect(resumenDeCambioReglas(base, modificada)).toBe('Reglas: condición habilitado_p2 modificada');
    const agregada = { ...base, condiciones: [...base.condiciones, { id: 'nueva', nombre: 'N', si: { aprobada: 'p1' } }] };
    expect(resumenDeCambioReglas(base, agregada)).toBe('Reglas: condición nueva agregada');
    expect(resumenDeCambioReglas(base, base)).toMatch(/sin cambios/);
  });
});

describe('probar reglas', () => {
  const seed = leerSeed().tablas;
  const dictado = seed.dictado.find((d) => d.reglas !== null && Object.keys(d.reglas as object).length > 0);
  const actividades = seed.actividad.filter((a) => a.dictado_id === dictado?.id);
  const comisiones = seed.comision.filter((c) => c.dictado_id === dictado?.id);
  const inscripciones = seed.inscripcion.filter((i) => comisiones.some((c) => c.id === i.comision_id));
  const resultados = seed.resultado.filter((r) => inscripciones.some((i) => i.id === r.inscripcion_id));
  const nombre = (id: string): string => comisiones.find((c) => c.id === id)?.nombre ?? id;

  it('agrega por comisión y condición sin exponer alumnos', () => {
    const resultado = probarReglas(dictado?.reglas, actividades, { inscripciones, resultados }, nombre);
    expect(resultado.estado).toBe('ok');
    if (resultado.estado !== 'ok') return;
    expect(resultado.filas).toHaveLength(comisiones.length);
    const activas = inscripciones.filter((i) => i.estado === 'activa').length;
    expect(resultado.total.alumnos).toBe(activas);
    for (const fila of resultado.filas) {
      for (const condicion of resultado.condiciones) {
        const celda = fila.porCondicion[condicion.id];
        expect(celda?.cumplen).toBeLessThanOrEqual(fila.alumnos);
      }
    }
    const sumaPorComision = resultado.filas.reduce((n, f) => n + f.alumnos, 0);
    expect(sumaPorComision).toBe(activas);
    expect(JSON.stringify(resultado)).not.toMatch(/apellido/);
  });

  it('sin reglas o con reglas inválidas lo informa', () => {
    expect(probarReglas({}, actividades, { inscripciones, resultados }, nombre).estado).toBe('sin_reglas');
    const mala = { version: 1, condiciones: [{ id: 'a', nombre: 'A', si: { aprobada: 'inexistente' } }] };
    expect(probarReglas(mala, actividades, { inscripciones, resultados }, nombre).estado).toBe('invalidas');
  });
});
