/**
 * Pruebas de la lógica del simulador (pura): extracción y aplicación de parámetros, validación, delta y
 * rendimiento. Los resultados esperados se calculan a mano o con `evaluarCondiciones` sobre reglas escritas
 * aparte, no con el propio simulador.
 */

import { describe, expect, it } from 'vitest';

import { evaluarCondiciones } from '../../../datos/evaluarCondiciones';
import { leerSeed } from '../../../pruebas/ayudas';
import { prepararDictado } from '../../planificacion/calculo';
import { dictadoSintetico, entradaDelSeed } from '../../planificacion/pruebas/ayudas';
import type { AlumnoSintetico, Situacion } from '../../planificacion/pruebas/ayudas';
import { simular } from '../calculo/simular';
import { resumenDeEfecto, resumenDeParametros, textoDePropuesta } from '../calculo/resumen';
import { aplicarActividades, aplicarCambios } from '../parametros/aplicar';
import { extraerParametros } from '../parametros/extraer';
import type { Parametro } from '../parametros/extraer';
import { validarSimulacion } from '../parametros/validar';
import { PLANTILLAS } from '../parametros/plantillas';

const CORTE = '2026-11-20T13:00:00.000Z';
const VENCIMIENTOS = [
  { clave: 'tp1', vence: '2026-11-03T02:59:00.000Z' },
  { clave: 'tp2', vence: '2026-11-10T02:59:00.000Z' },
  { clave: 'tp3', vence: '2026-11-17T02:59:00.000Z' },
  { clave: 'tp4', vence: '2026-11-19T02:59:00.000Z' },
  { clave: 'parcial', vence: '2026-11-18T02:59:00.000Z', tipo: 'parcial' as const },
];

const REGLAS = {
  version: 1,
  condiciones: [
    { id: 'habilitado', nombre: 'Habilitado', si: { cantidad_aprobadas: { tipo: 'tp', min: 3 } } },
    { id: 'promocion', nombre: 'Promociona', si: { todas: [{ condicion: 'habilitado' }, { nota_min: ['parcial', 60] }] } },
  ],
  nota_final: { ponderada: [['tp1', 0.5], ['parcial', 0.5]], redondeo: 'medio_arriba' },
  estado_final: [['promocion', 'Promocionado'], ['habilitado', 'Regular'], ['*', 'Libre']],
};

function alumno(comision: number, resultados: Record<string, Situacion>): AlumnoSintetico {
  return { comision, resultados };
}

const TODAS_LAS = (n: number): Record<string, Situacion> => Object.fromEntries(['tp1', 'tp2', 'tp3', 'tp4'].slice(0, n).map((k) => [k, 'aprobada' as const]));

function dictadoDeMano() {
  return prepararDictado(
    dictadoSintetico({
      actividades: VENCIMIENTOS,
      comisiones: 2,
      corte: CORTE,
      reglas: REGLAS,
      alumnos: [
        alumno(0, { ...TODAS_LAS(4), parcial: 'aprobada' }), // a
        alumno(0, { ...TODAS_LAS(3), parcial: 'aprobada' }), // b
        alumno(1, { ...TODAS_LAS(2), parcial: 'aprobada' }), // c
        alumno(1, { ...TODAS_LAS(2), parcial: 'desaprobada' }), // d
        alumno(1, TODAS_LAS(1)), // e
        alumno(0, {}), // f
      ],
    }),
  );
}

function parametro(parametros: readonly Parametro[], donde: (p: Parametro) => boolean): Parametro {
  const p = parametros.find(donde);
  if (p === undefined) throw new Error('El parámetro no existe');
  return p;
}

describe('extracción de parámetros', () => {
  it('encuentra cantidades, notas mínimas, pesos y actividades; ignora lo que no es editable', () => {
    const { parametros, noEditables } = extraerParametros(REGLAS, dictadoDeMano().catalogo);
    expect(noEditables).toEqual([]);
    const cantidad = parametro(parametros, (p) => p.tipo === 'cantidad_min');
    expect(cantidad.valor).toBe(3);
    expect(cantidad.grupo).toBe('Habilitado');
    expect(parametro(parametros, (p) => p.tipo === 'nota_min').valor).toBe(60);
    expect(parametros.filter((p) => p.tipo === 'peso').map((p) => p.valor)).toEqual([0.5, 0.5]);
    expect(parametros.filter((p) => p.tipo === 'claves')).toHaveLength(1); // el `todas` de promoción
    expect(parametros.filter((p) => p.tipo === 'incluida')).toHaveLength(5);
    expect(parametros.filter((p) => p.tipo === 'aprobacion_min')).toHaveLength(5);
  });

  it('un operador desconocido se informa como no editable', () => {
    const reglas = { version: 1, condiciones: [{ id: 'x', nombre: 'X', si: { todas: [{ futuro: 3 }, { aprobada: 'tp1' }] } }] };
    const { noEditables, parametros } = extraerParametros(reglas, []);
    expect(noEditables).toEqual([{ ruta: 'condiciones.0.si.todas.0', grupo: 'X', operador: 'futuro' }]);
    expect(parametros.find((p) => p.tipo === 'claves')?.valor).toEqual(['tp1']);
  });

  it('con reglas que no son un documento devuelve solo las actividades', () => {
    expect(extraerParametros(null, []).parametros).toEqual([]);
    expect(extraerParametros('hola', []).parametros).toEqual([]);
  });
});

describe('aplicación de cambios', () => {
  it('devuelve un clon y no toca las reglas vigentes ni el catálogo', () => {
    const prep = dictadoDeMano();
    const { parametros } = extraerParametros(REGLAS, prep.catalogo);
    const antes = structuredClone(REGLAS);
    const catalogoAntes = structuredClone(prep.catalogo);
    const cantidad = parametro(parametros, (p) => p.tipo === 'cantidad_min');
    const incluida = parametro(parametros, (p) => p.id === 'act:tp3:incluida');
    const aprob = parametro(parametros, (p) => p.id === 'act:tp2:aprobacion_min');
    const cambios = { [cantidad.id]: 2, [incluida.id]: false, [aprob.id]: 90 };
    const nuevas = aplicarCambios(REGLAS, parametros, cambios) as typeof REGLAS;
    const catalogo = aplicarActividades(prep.catalogo, parametros, cambios);
    expect(REGLAS).toEqual(antes);
    expect(prep.catalogo).toEqual(catalogoAntes);
    expect(nuevas).not.toBe(REGLAS);
    expect(nuevas.condiciones[0]?.si).toEqual({ cantidad_aprobadas: { tipo: 'tp', min: 2 } });
    expect(catalogo.find((a) => a.clave === 'tp3')?.incluida).toBe(false);
    expect(catalogo.find((a) => a.clave === 'tp2')?.aprobacion_min).toBe(90);
    expect(catalogo.find((a) => a.clave === 'tp1')?.aprobacion_min).toBe(60);
  });

  it('agrega y quita claves de una lista sin tocar los demás operandos', () => {
    const reglas = { version: 1, condiciones: [{ id: 'c', nombre: 'C', si: { todas: [{ aprobada: 'tp1' }, { nota_min: ['parcial', 60] }, { aprobada: 'tp2' }] } }] };
    const { parametros } = extraerParametros(reglas, []);
    const lista = parametro(parametros, (p) => p.tipo === 'claves');
    const nuevas = aplicarCambios(reglas, parametros, { [lista.id]: ['tp2', 'tp4'] }) as typeof reglas;
    expect(nuevas.condiciones[0]?.si.todas).toEqual([{ nota_min: ['parcial', 60] }, { aprobada: 'tp2' }, { aprobada: 'tp4' }]);
  });
});

describe('simulación', () => {
  it('con las reglas vigentes el delta es 0 en todas las comisiones y no hay diferencias', () => {
    const r = simular(dictadoDeMano(), REGLAS, {});
    expect(r.estado).toBe('ok');
    expect(r.cambiados).toEqual([]);
    expect(r.delta?.sinDiferencias).toBe(true);
    for (const c of r.delta?.condiciones ?? []) {
      expect(c.total.delta).toBe(0);
      expect(c.cambian).toBe(0);
      for (const f of c.filas) expect(f.delta).toBe(0);
    }
    expect(r.delta?.estadoFinal?.total.cambian).toBe(0);
  });

  it('con el seed y sus reglas reales también da 0', () => {
    const prep = prepararDictado(entradaDelSeed(leerSeed(), 'PROG1'));
    const r = simular(prep, prep.reglas, {});
    expect(r.estado).toBe('ok');
    expect(r.delta?.sinDiferencias).toBe(true);
  });

  it('bajar la cantidad de TP de 3 a 2 habilita a quienes tienen 2 (resultado de mano)', () => {
    const prep = dictadoDeMano();
    const { parametros } = extraerParametros(REGLAS, prep.catalogo);
    const cantidad = parametro(parametros, (p) => p.tipo === 'cantidad_min');
    const r = simular(prep, REGLAS, { [cantidad.id]: 2 });
    expect(r.estado).toBe('ok');
    const habilitado = r.delta?.condiciones.find((c) => c.id === 'habilitado');
    expect(habilitado?.total).toMatchObject({ base: 6, vigente: 2, simulada: 4, delta: 2 });
    expect(habilitado?.total.puntos).toBeCloseTo((2 / 6) * 100, 10);
    // Comisión 1 (c, d, e): +2; comisión 2 (a, b, f): sin cambio.
    expect(habilitado?.filas.map((f) => f.delta)).toEqual([0, 2]);
    const promocion = r.delta?.condiciones.find((c) => c.id === 'promocion');
    expect(promocion?.total).toMatchObject({ vigente: 2, simulada: 3, delta: 1 });
    // c pasa de Libre a Promocionado y d de Libre a Regular.
    const matriz = r.delta?.estadoFinal?.total;
    expect(matriz?.cambian).toBe(2);
    expect(matriz?.celdas.Libre?.Promocionado).toBe(1);
    expect(matriz?.celdas.Libre?.Regular).toBe(1);
    expect(matriz?.celdas.Promocionado?.Promocionado).toBe(2);
    const suma = Object.values(matriz?.celdas ?? {}).flatMap((f) => Object.values(f)).reduce((s, x) => s + x, 0);
    expect(suma).toBe(6);
    expect(r.cambiados).toHaveLength(1);
  });

  it('subir la nota mínima del parcial deja sin promoción a quienes sacaron 80', () => {
    const prep = dictadoDeMano();
    const { parametros } = extraerParametros(REGLAS, prep.catalogo);
    const nota = parametro(parametros, (p) => p.tipo === 'nota_min');
    const r = simular(prep, REGLAS, { [nota.id]: 90 });
    expect(r.delta?.condiciones.find((c) => c.id === 'promocion')?.total).toMatchObject({ vigente: 2, simulada: 0, delta: -2 });
    expect(r.delta?.condiciones.find((c) => c.id === 'habilitado')?.total.delta).toBe(0);
    expect(r.delta?.estadoFinal?.total.celdas.Promocionado?.Regular).toBe(2);
  });

  it('el cambio de cantidad coincide con evaluar reglas escritas a mano sobre el seed', () => {
    const seed = leerSeed();
    const entrada = entradaDelSeed(seed, 'PROG1');
    const prep = prepararDictado(entrada);
    const { parametros } = extraerParametros(prep.reglas, prep.catalogo);
    const lista = parametro(parametros, (p) => p.tipo === 'claves' && p.camino.join('.') === 'condiciones.0.si.todas');
    const r = simular(prep, prep.reglas, { [lista.id]: ['tp1', 'tp2'] });
    const escritas = structuredClone(entrada.dictado.reglas) as { condiciones: { si: unknown }[] };
    const primera = escritas.condiciones[0];
    if (primera === undefined) throw new Error('sin condiciones');
    primera.si = { todas: [{ aprobada: 'tp1' }, { aprobada: 'tp2' }] };
    const activas = entrada.filas.inscripciones.filter((i) => i.estado === 'activa');
    const alumnos = activas.map((i) => ({ id: i.id, resultados: entrada.filas.resultados.filter((x) => x.inscripcion_id === i.id) }));
    const independiente = evaluarCondiciones({ reglas: escritas }, entrada.filas.actividades, alumnos);
    expect(independiente.estado).toBe('ok');
    const esperado = (id: string): number => activas.filter((i) => independiente.porAlumno.get(i.id)?.condiciones[id]?.cumple === true).length;
    for (const c of r.delta?.condiciones ?? []) expect(c.total.simulada).toBe(esperado(c.id));
    expect(r.delta?.condiciones.find((c) => c.id === 'habilitado_p2')?.total.delta).toBeGreaterThanOrEqual(0);
  });

  it('quitar una actividad (incluida = false) equivale a sacarla de la lista', () => {
    const prep = prepararDictado(entradaDelSeed(leerSeed(), 'PROG1'));
    const { parametros } = extraerParametros(prep.reglas, prep.catalogo);
    const lista = parametro(parametros, (p) => p.tipo === 'claves' && p.camino.join('.') === 'condiciones.0.si.todas');
    const incluida = parametro(parametros, (p) => p.id === 'act:tp3:incluida');
    const a = simular(prep, prep.reglas, { [lista.id]: ['tp1', 'tp2'] });
    const b = simular(prep, prep.reglas, { [incluida.id]: false });
    expect(b.delta?.condiciones.find((c) => c.id === 'habilitado_p2')?.total.simulada).toBe(
      a.delta?.condiciones.find((c) => c.id === 'habilitado_p2')?.total.simulada,
    );
  });

  it('subir la aprobación mínima de una actividad baja a los habilitados (sin tocar la tabla)', () => {
    const prep = prepararDictado(entradaDelSeed(leerSeed(), 'PROG1'));
    const { parametros } = extraerParametros(prep.reglas, prep.catalogo);
    const aprob = parametro(parametros, (p) => p.id === 'act:tp1:aprobacion_min');
    const r = simular(prep, prep.reglas, { [aprob.id]: 100 });
    expect(r.delta?.condiciones.find((c) => c.id === 'habilitado_p2')?.total.delta).toBeLessThan(0);
    expect(prep.catalogo.find((a) => a.clave === 'tp1')?.aprobacion_min).toBe(60);
  });

  it('pesos que no suman: avisa, bloquea la nota final y sigue calculando las condiciones', () => {
    const prep = dictadoDeMano();
    const { parametros } = extraerParametros(REGLAS, prep.catalogo);
    const peso = parametro(parametros, (p) => p.tipo === 'peso');
    const cantidad = parametro(parametros, (p) => p.tipo === 'cantidad_min');
    const r = simular(prep, REGLAS, { [peso.id]: 0.8, [cantidad.id]: 2 });
    expect(r.estado).toBe('ok');
    expect(r.simulada.pesosNoSuman).toBe(true);
    expect(r.simulada.paraEvaluar).not.toBeNull();
    expect(r.simulada.paraEvaluar).not.toHaveProperty('nota_final');
    expect((r.reglasSimuladas as typeof REGLAS).nota_final.ponderada[0]?.[1]).toBe(0.8);
    expect(r.delta?.condiciones.find((c) => c.id === 'habilitado')?.total.delta).toBe(2);
  });

  it('reglas simuladas inválidas: no calcula y no se pueden copiar como válidas', () => {
    const prep = dictadoDeMano();
    const reglas = { version: 1, condiciones: [{ id: 'c', nombre: 'C', si: { todas: [{ aprobada: 'tp1' }, { aprobada: 'tp2' }] } }] };
    const { parametros } = extraerParametros(reglas, prep.catalogo);
    const lista = parametro(parametros, (p) => p.tipo === 'claves');
    const r = simular(prep, reglas, { [lista.id]: [] });
    expect(r.estado).toBe('simuladas_invalidas');
    expect(r.delta).toBeNull();
    expect(r.simulada.errores.length + r.simulada.erroresEsquema.length).toBeGreaterThan(0);
  });

  it('reglas vigentes inválidas: lo informa y no simula', () => {
    const r = simular(dictadoDeMano(), { version: 2, condiciones: [] }, {});
    expect(r.estado).toBe('vigentes_invalidas');
    expect(r.delta).toBeNull();
  });

  it('las reglas simuladas válidas cumplen el JSON Schema del change 6', () => {
    const prep = dictadoDeMano();
    const { parametros } = extraerParametros(REGLAS, prep.catalogo);
    const nota = parametro(parametros, (p) => p.tipo === 'nota_min');
    const r = simular(prep, REGLAS, { [nota.id]: 70 });
    expect(r.simulada.estado).toBe('ok');
    expect(r.simulada.erroresEsquema).toEqual([]);
    const reparsed: unknown = JSON.parse(JSON.stringify(r.reglasSimuladas));
    expect(validarSimulacion(reparsed, prep.catalogo).estado).toBe('ok');
    // Un documento fuera del esquema se rechaza.
    expect(validarSimulacion({ version: 1, condiciones: [{ id: 'X', nombre: 'x', si: { aprobada: 'tp1' } }] }, prep.catalogo).estado).toBe('invalida');
  });

  it('la salida del delta no trae nombres ni identificadores de alumnos', () => {
    const prep = prepararDictado(entradaDelSeed(leerSeed(), 'PROG1'));
    const r = simular(prep, prep.reglas, {});
    const texto = JSON.stringify(r.delta);
    for (const i of leerSeed().tablas.inscripcion.slice(0, 30)) expect(texto).not.toContain(i.id);
  });
});

describe('propuesta y plantillas', () => {
  it('el texto de la propuesta lleva el motivo, los cambios y el efecto agregado', () => {
    const prep = dictadoDeMano();
    const { parametros } = extraerParametros(REGLAS, prep.catalogo);
    const cantidad = parametro(parametros, (p) => p.tipo === 'cantidad_min');
    const cambios = { [cantidad.id]: 2 };
    const r = simular(prep, REGLAS, cambios);
    const texto = textoDePropuesta('Deserción del 17 % en C4-03', r.cambiados, cambios, r.delta);
    expect(texto).toContain('Deserción del 17 % en C4-03');
    expect(texto).toMatch(/Habilitado · Cantidad mínima de actividades «tp» aprobadas: 3 → 2/u);
    expect(texto).toMatch(/Habilitado: 2 → 4 alumnos \(\+2, \+33,3 pp\)/u);
    expect(texto).toContain('no se modificaron');
    expect(resumenDeParametros(r.cambiados, cambios)).toHaveLength(1);
    expect(r.delta === null ? [] : resumenDeEfecto(r.delta).length).toBeGreaterThan(1);
  });

  it('hay plantillas del change 6 y todas son documentos válidos', () => {
    expect(PLANTILLAS.length).toBeGreaterThanOrEqual(4);
    for (const p of PLANTILLAS) {
      expect(validarSimulacion(p.reglas, []).erroresEsquema).toEqual([]);
    }
  });
});

describe('rendimiento', () => {
  it('recalcular con 500 alumnos y 20 comisiones lleva menos de 300 ms (mejor de 3)', () => {
    const situaciones: Situacion[] = ['aprobada', 'aprobada', 'desaprobada', 'pendiente', 'sin_entrega'];
    let semilla = 11;
    const azar = (): number => {
      semilla = (semilla * 1664525 + 1013904223) % 4294967296;
      return semilla / 4294967296;
    };
    const alumnos: AlumnoSintetico[] = Array.from({ length: 500 }, (_x, i) => ({
      comision: i % 20,
      resultados: Object.fromEntries(VENCIMIENTOS.map((a) => [a.clave, situaciones[Math.floor(azar() * situaciones.length)] ?? 'sin_entrega'])),
    }));
    const prep = prepararDictado(dictadoSintetico({ actividades: VENCIMIENTOS, comisiones: 20, corte: CORTE, reglas: REGLAS, alumnos }));
    const { parametros } = extraerParametros(REGLAS, prep.catalogo);
    const cantidad = parametro(parametros, (p) => p.tipo === 'cantidad_min');
    let mejor = Infinity;
    for (let intento = 0; intento < 3; intento += 1) {
      const t0 = performance.now();
      const r = simular(prep, REGLAS, { [cantidad.id]: 2 + (intento % 2) });
      mejor = Math.min(mejor, performance.now() - t0);
      expect(r.estado).toBe('ok');
      expect(r.delta?.condiciones[0]?.total.base).toBe(500);
    }
    expect(mejor).toBeLessThan(300);
  });
});
