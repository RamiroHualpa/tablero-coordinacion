/**
 * Pruebas del módulo de cálculo (puro): casos armados a mano con resultado exacto, monotonía en N,
 * coincidencia con el evaluador de reglas, bordes del modelo y rendimiento.
 */

import { describe, expect, it } from 'vitest';

import { evaluarCondiciones } from '../../../datos/evaluarCondiciones';
import { leerSeed } from '../../../pruebas/ayudas';
import { leerParametros } from '../../../filtros/serializar';
import {
  calcularDictado,
  cambiosEntreFechas,
  colasDeAlumno,
  diferenciasContraLaPrimera,
  distribucionPoissonBinomial,
  escenarioPorOmision,
  escribirEscenario,
  evaluarExigencia,
  exigenciaVigente,
  leerEscenario,
  prepararDictado,
} from '../calculo';
import type { Escenario, ResultadoDictado } from '../calculo';
import { dictadoSintetico, entradaDelSeed } from './ayudas';
import type { AlumnoSintetico, Situacion } from './ayudas';

const CORTE = '2026-11-20T13:00:00.000Z';
const TPS = [
  { clave: 'tp1', vence: '2026-11-03T02:59:00.000Z' },
  { clave: 'tp2', vence: '2026-11-10T02:59:00.000Z' },
  { clave: 'tp3', vence: '2026-11-17T02:59:00.000Z' },
  { clave: 'tp4', vence: '2026-12-08T02:59:00.000Z' },
];

function escenario(parcial: Partial<Escenario> = {}): Escenario {
  return { ...escenarioPorOmision('2026-11-21'), fechas: ['2026-12-10'], ...parcial };
}

const MANUAL = (aTiempo: number, tardia: number, aprobacion: number): Partial<Escenario> => ({
  ventana: 'manual',
  manual: { aTiempo, tardia, aprobacion },
});

function alumno(resultados: Record<string, Situacion>, extra: Partial<AlumnoSintetico> = {}): AlumnoSintetico {
  return { comision: 0, resultados, ...extra };
}

/** A habilita con tp1-tp3; B tiene 2; C desaprobó tp2; D tiene tp2 sin corregir. */
function dictadoDeMano(extra: Partial<Parameters<typeof dictadoSintetico>[0]> = {}) {
  return dictadoSintetico({
    actividades: TPS,
    comisiones: 1,
    corte: CORTE,
    alumnos: [
      alumno({ tp1: 'aprobada', tp2: 'aprobada', tp3: 'aprobada' }),
      alumno({ tp1: 'aprobada', tp2: 'aprobada' }),
      alumno({ tp1: 'aprobada', tp2: 'desaprobada' }),
      alumno({ tp1: 'aprobada', tp2: 'pendiente' }),
    ],
    ...extra,
  });
}

function unico(r: ResultadoDictado) {
  const fecha = r.fechas[0];
  if (fecha === undefined) throw new Error('sin fechas');
  return fecha;
}

describe('distribución Poisson-binomial', () => {
  it('coincide con el cálculo a mano', () => {
    const d = distribucionPoissonBinomial([0.5, 0.5]);
    expect(d).toHaveLength(3);
    expect(d[0]).toBeCloseTo(0.25, 12);
    expect(d[1]).toBeCloseTo(0.5, 12);
    expect(d[2]).toBeCloseTo(0.25, 12);
  });

  it('suma 1 y las colas bajan con N', () => {
    const ps = [0.2, 0.9, 0.5, 0.05, 1, 0];
    const d = distribucionPoissonBinomial(ps);
    expect(d.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 12);
    const colas = colasDeAlumno(2, ps, 8);
    expect(colas[0]).toBe(1);
    expect(colas[2]).toBe(1);
    for (let n = 1; n < colas.length; n += 1) expect(colas[n] ?? 0).toBeLessThanOrEqual((colas[n - 1] ?? 0) + 1e-12);
    expect(colas[8]).toBe(0);
  });
});

describe('casos con probabilidad 0 y 1 (resultado exacto)', () => {
  it('con ritmo perfecto proyecta a todos menos a quien ya no puede llegar', () => {
    const prep = prepararDictado(dictadoDeMano());
    const r = unico(calcularDictado(prep, escenario({ exigencia: { tipo: 'cantidad', n: 4 }, ...MANUAL(1, 1, 1) })));
    expect(r.estado).toBe('ok');
    expect(r.tpDisponibles.map((t) => t.clave)).toEqual(['tp1', 'tp2', 'tp3', 'tp4']);
    expect(r.total.base).toBe(4);
    expect(r.total.hoy).toBe(0);
    // A (3 + tp4), B (2 + tp3 tardía + tp4) y D (tp2 pendiente + tp3 + tp4) llegan; C desaprobó tp2.
    expect(r.total.proyectado?.central).toBeCloseTo(3, 10);
    expect(r.total.proyectado?.min).toBeCloseTo(3, 10);
    expect(r.total.proyectado?.max).toBeCloseTo(3, 10);
  });

  it('con ritmo nulo solo cuenta lo que ya está corregido (y las pendientes con aprobación 1)', () => {
    const prep = prepararDictado(dictadoDeMano());
    const r = unico(calcularDictado(prep, escenario({ exigencia: { tipo: 'cantidad', n: 3 }, ...MANUAL(0, 0, 1) })));
    expect(r.total.hoy).toBe(1);
    expect(r.total.proyectado?.central).toBeCloseTo(1, 10);
    const r2 = unico(calcularDictado(prep, escenario({ exigencia: { tipo: 'cantidad', n: 2 }, ...MANUAL(0, 0, 1) })));
    // Hoy tienen 2 TP: A, B y C (tp1 y tp2 desaprobada no cuenta: tiene 1) → A y B; D proyecta su pendiente.
    expect(r2.total.hoy).toBe(2);
    expect(r2.total.proyectado?.central).toBeCloseTo(3, 10);
  });

  it('con aprobación 0 una entrega sin corregir no suma', () => {
    const prep = prepararDictado(dictadoDeMano());
    const r = unico(calcularDictado(prep, escenario({ exigencia: { tipo: 'cantidad', n: 2 }, ...MANUAL(1, 1, 0) })));
    expect(r.total.proyectado?.central).toBeCloseTo(2, 10);
  });

  it('el valor esperado es la suma de probabilidades (un solo pendiente con p = 0,5)', () => {
    const entrada = dictadoSintetico({
      actividades: TPS.slice(0, 1),
      comisiones: 1,
      corte: CORTE,
      alumnos: [alumno({ tp1: 'sin_entrega' }), alumno({ tp1: 'sin_entrega' }), alumno({ tp1: 'aprobada' })],
    });
    const r = unico(calcularDictado(prepararDictado(entrada), escenario({ exigencia: { tipo: 'cantidad', n: 1 }, ...MANUAL(0.5, 1, 1) })));
    // tp1 venció antes del corte: usa la tasa tardía (1) × aprobación (1) = 1 para los dos sin entrega.
    expect(r.total.proyectado?.central).toBeCloseTo(3, 10);
    const r2 = unico(calcularDictado(prepararDictado(entrada), escenario({ exigencia: { tipo: 'cantidad', n: 1 }, ...MANUAL(1, 0.5, 1) })));
    expect(r2.total.proyectado?.central).toBeCloseTo(2, 10);
  });
});

describe('criterio y base', () => {
  it('«aprobado o entregado» suma las entregas sin corregir y lo avisa', () => {
    const prep = prepararDictado(dictadoDeMano());
    const solo = unico(calcularDictado(prep, escenario({ exigencia: { tipo: 'cantidad', n: 2 }, ...MANUAL(0, 0, 1) })));
    const con = unico(calcularDictado(prep, escenario({ exigencia: { tipo: 'cantidad', n: 2 }, criterio: 'aprobado_o_entregado', ...MANUAL(0, 0, 1) })));
    expect(solo.total.hoy).toBe(2);
    expect(con.total.hoy).toBe(3);
    expect(con.filas[0]?.dependeDePendientes).toBe(true);
    expect(solo.filas[0]?.dependeDePendientes).toBe(false);
    expect(con.filas[0]?.sinCorregir).toBe(1);
  });

  it('con base «activos» quedan fuera los inactivos y se informan', () => {
    const entrada = dictadoSintetico({
      actividades: TPS.slice(0, 2),
      comisiones: 1,
      corte: CORTE,
      alumnos: [
        alumno({ tp1: 'aprobada', tp2: 'aprobada' }),
        alumno({ tp1: 'aprobada', tp2: 'aprobada' }, { clasificacion: 'en_riesgo' }),
        alumno({}, { clasificacion: 'inactivo' }),
        alumno({}, { clasificacion: 'inactivo' }),
        alumno({}, { clasificacion: null }),
      ],
    });
    const prep = prepararDictado(entrada);
    const matriculados = calcularDictado(prep, escenario({ exigencia: { tipo: 'cantidad', n: 2 }, ...MANUAL(0, 0, 1) }));
    const activos = calcularDictado(prep, escenario({ exigencia: { tipo: 'cantidad', n: 2 }, base: 'activos', ...MANUAL(0, 0, 1) }));
    expect(unico(matriculados).total.base).toBe(5);
    expect(unico(matriculados).total.hoyFraccion).toBeCloseTo(2 / 5, 10);
    expect(unico(activos).total.base).toBe(2);
    expect(unico(activos).total.hoyFraccion).toBe(1);
    expect(activos.alumnosFueraDeBase).toBe(3);
    expect(activos.alumnosSinClasificar).toBe(1);
  });

  it('las bajas no cuentan como matriculados', () => {
    const entrada = dictadoSintetico({
      actividades: TPS.slice(0, 1),
      comisiones: 1,
      corte: CORTE,
      alumnos: [alumno({ tp1: 'aprobada' }), alumno({ tp1: 'aprobada' }, { estado: 'baja' })],
    });
    const r = unico(calcularDictado(prepararDictado(entrada), escenario({ exigencia: { tipo: 'cantidad', n: 1 }, ...MANUAL(0, 0, 1) })));
    expect(r.total.base).toBe(1);
  });
});

describe('exigencia por claves', () => {
  it('habilita a quien aprobó esas claves y las demás no cuentan', () => {
    const prep = prepararDictado(dictadoDeMano());
    const r = unico(
      calcularDictado(prep, escenario({ fechas: ['2026-11-30'], exigencia: { tipo: 'claves', claves: ['tp1', 'tp2', 'tp3'] }, ...MANUAL(0, 0, 1) })),
    );
    expect(r.total.hoy).toBe(1);
    const dos = unico(
      calcularDictado(prep, escenario({ fechas: ['2026-11-30'], exigencia: { tipo: 'claves', claves: ['tp1', 'tp2'] }, ...MANUAL(0, 0, 1) })),
    );
    // A y B tienen tp1 y tp2; C desaprobó tp2; D tiene tp2 pendiente.
    expect(dos.total.hoy).toBe(2);
    expect(dos.total.proyectado?.central).toBeCloseTo(3, 10);
  });

  it('avisa de las claves que vencen después de la fecha o no existen', () => {
    const prep = prepararDictado(dictadoDeMano());
    const r = unico(
      calcularDictado(prep, escenario({ fechas: ['2026-11-30'], exigencia: { tipo: 'claves', claves: ['tp1', 'tp4', 'nada'] } })),
    );
    expect(r.clavesFueraDeFecha).toEqual(['tp4']);
    expect(r.clavesDesconocidas).toEqual(['nada']);
  });
});

describe('monotonía y coherencia con el evaluador', () => {
  const seed = leerSeed();
  const entrada = entradaDelSeed(seed, 'PROG1');
  const prep = prepararDictado(entrada);

  it('al subir N el porcentaje nunca sube (hoy y proyectado, por comisión y total)', () => {
    for (const ventana of ['4s', '2s', 'todo'] as const) {
      const r = unico(calcularDictado(prep, escenario({ fechas: ['2026-12-12'], ventana })));
      expect(r.estado).toBe('ok');
      const columnas = [...r.filas.map((f) => f.comisionId), 'total'];
      for (const col of columnas) {
        let anteriorHoy = Infinity;
        let anteriorProy = Infinity;
        for (const fila of r.tabla.filas) {
          const celda = col === 'total' ? fila.total : fila.porComision[col];
          expect(celda).toBeDefined();
          const hoy = celda?.hoy ?? 0;
          const proy = celda?.proyectado ?? 0;
          expect(hoy).toBeLessThanOrEqual(anteriorHoy + 1e-12);
          expect(proy).toBeLessThanOrEqual(anteriorProy + 1e-12);
          anteriorHoy = hoy;
          anteriorProy = proy;
        }
      }
    }
  });

  it('con N = 0 habilita a todos y el proyectado nunca baja de «hoy»', () => {
    const r = unico(calcularDictado(prep, escenario({ fechas: ['2026-12-12'] })));
    expect(r.tabla.filas[0]?.total.hoy).toBe(1);
    expect(r.tabla.filas[0]?.total.proyectado).toBeCloseTo(1, 10);
    for (const fila of r.tabla.filas) {
      expect(fila.total.proyectado ?? 0).toBeGreaterThanOrEqual((fila.total.hoy ?? 0) - 1e-12);
      expect(fila.total.min ?? 0).toBeLessThanOrEqual((fila.total.proyectado ?? 0) + 1e-12);
      expect(fila.total.max ?? 0).toBeGreaterThanOrEqual((fila.total.proyectado ?? 0) - 1e-12);
    }
  });

  it('la tabla «hoy» coincide con el evaluador para cada N y comisión', () => {
    const fecha = '2026-12-12';
    const r = unico(calcularDictado(prep, escenario({ fechas: [fecha] })));
    expect(r.tabla.disponibles).toBe(4);
    for (let n = 1; n <= r.tabla.disponibles; n += 1) {
      const cumple = evaluarExigencia(prep, { tipo: 'cantidad', n }, fecha, 'aprobado');
      prep.comisiones.forEach((c, i) => {
        const esperado = prep.alumnos.filter((a, k) => a.comision === i && cumple[k] === true).length;
        const base = prep.alumnos.filter((a) => a.comision === i).length;
        const celda = r.tabla.filas[n]?.porComision[c.id];
        expect(Math.round((celda?.hoy ?? 0) * base)).toBe(esperado);
      });
    }
  });

  it('el escenario por claves reproduce la condición de habilitación de las reglas del dictado', () => {
    const vigente = exigenciaVigente(entrada.dictado.reglas, prep.catalogo);
    expect(vigente?.condicionId).toBe('habilitado_p2');
    expect(vigente?.claves).toEqual(['tp1', 'tp2', 'tp3']);
    expect(vigente?.n).toBe(3);

    const r = unico(
      calcularDictado(prep, escenario({ fechas: ['2026-12-31'], exigencia: { tipo: 'claves', claves: vigente?.claves ?? [] } })),
    );
    const activas = entrada.filas.inscripciones.filter((i) => i.estado === 'activa');
    const evaluado = evaluarCondiciones(
      entrada.dictado,
      entrada.filas.actividades,
      activas.map((i) => ({ id: i.id, resultados: entrada.filas.resultados.filter((x) => x.inscripcion_id === i.id) })),
    );
    expect(evaluado.estado).toBe('ok');
    for (const fila of r.filas) {
      const ids = activas.filter((i) => i.comision_id === fila.comisionId).map((i) => i.id);
      const esperado = ids.filter((id) => evaluado.porAlumno.get(id)?.condiciones.habilitado_p2?.cumple === true).length;
      expect(fila.hoy).toBe(esperado);
      expect(fila.base).toBe(ids.length);
    }
    expect(r.total.hoy).toBeGreaterThan(0);
  });

  it('no hay ninguna salida por alumno', () => {
    const resultado = calcularDictado(prep, escenario({ fechas: ['2026-12-05', '2026-12-12'] }));
    const texto = JSON.stringify(resultado);
    for (const i of entrada.filas.inscripciones) expect(texto).not.toContain(i.id);
    expect(texto).not.toMatch(/probabilidad|puntaje|inscripcion/iu);
  });

  it('la comparación de fechas muestra qué TP se suman y la diferencia contra la primera', () => {
    const r = calcularDictado(prep, escenario({ fechas: ['2026-11-01', '2026-11-25', '2026-12-31'] }));
    const cambios = cambiosEntreFechas(r.fechas);
    expect(cambios[0]?.suma).toEqual([]);
    expect(r.fechas[0]?.tpDisponibles.map((t) => t.clave)).toEqual(['tp1', 'tp2']);
    expect(cambios[1]?.suma.map((t) => t.clave)).toEqual(['tp3', 'tp4']);
    expect(cambios[2]?.suma).toEqual([]);
    expect(cambios[1]?.quita).toEqual([]);
    expect(r.fechas[2]?.tpDisponibles).toHaveLength(4);
    const { puntos } = diferenciasContraLaPrimera(r.fechas, 'total');
    expect(puntos[0]).toBe(0);
    expect(puntos).toHaveLength(3);
  });
});

describe('bordes del modelo', () => {
  it('fecha anterior al corte: solo el estado actual, sin proyección', () => {
    const prep = prepararDictado(dictadoDeMano());
    const r = unico(calcularDictado(prep, escenario({ fechas: ['2026-11-10'], exigencia: { tipo: 'cantidad', n: 2 } })));
    expect(r.estado).toBe('fecha_anterior_al_corte');
    expect(r.total.proyectado).toBeNull();
    expect(r.filas[0]?.proyectado).toBeNull();
    expect(r.tpDisponibles.map((t) => t.clave)).toEqual(['tp1', 'tp2']);
    expect(r.total.hoy).toBe(2);
  });

  it('ventana sin vencimientos: usa todo el periodo y lo informa', () => {
    const prep = prepararDictado(
      dictadoSintetico({
        actividades: [{ clave: 'tp1', vence: '2026-10-02T02:59:00.000Z' }, { clave: 'tp2', vence: '2026-12-08T02:59:00.000Z' }],
        comisiones: 1,
        corte: CORTE,
        alumnos: [alumno({ tp1: 'aprobada' }), alumno({ tp1: 'sin_entrega' })],
      }),
    );
    const r = calcularDictado(prep, escenario({ ventana: '2s', exigencia: { tipo: 'cantidad', n: 1 } }));
    expect(r.supuestos?.ventanaPedida).toBe('2s');
    expect(r.supuestos?.ventanaUsada).toBe('todo');
    expect(r.supuestos?.aviso).toMatch(/todo el periodo/u);
    expect(unico(r).estado).toBe('ok');
  });

  it('sin ningún TP vencido: no se proyecta, solo el estado de hoy', () => {
    const entrada = dictadoSintetico({
      actividades: [{ clave: 'tp1', vence: '2026-12-01T02:59:00.000Z' }],
      comisiones: 1,
      corte: CORTE,
      alumnos: [alumno({ tp1: 'aprobada' }), alumno({})],
    });
    const r = calcularDictado(prepararDictado(entrada), escenario({ exigencia: { tipo: 'cantidad', n: 1 } }));
    expect(unico(r).estado).toBe('sin_vencimientos');
    expect(unico(r).total.proyectado).toBeNull();
    expect(unico(r).total.hoy).toBe(1);
  });

  it('un segmento chico toma la tasa de la comisión o del dictado', () => {
    const prep = prepararDictado(entradaDelSeed(leerSeed(), 'PROG1'));
    const r = calcularDictado(prep, escenario({ fechas: ['2026-12-12'] }));
    const filas = r.supuestos?.filas ?? [];
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.some((f) => f.tasas.aTiempo.fuente !== 'segmento')).toBe(true);
    expect(filas.some((f) => f.tasas.aTiempo.fuente === 'comision')).toBe(true);
    for (const f of filas) {
      if (f.tasas.aTiempo.fuente === 'segmento') expect(f.tasas.aTiempo.observaciones).toBeGreaterThanOrEqual(10);
    }
  });

  it('dictado sin TP clasificados: no calcula nada', () => {
    const prep = prepararDictado(entradaDelSeed(leerSeed(), 'PROG2'));
    const r = calcularDictado(prep, escenario());
    expect(r.sinClasificar).toBe(true);
    expect(r.fechas).toEqual([]);
  });

  it('una comisión con datos viejos se excluye del total (no cuenta como cero)', () => {
    const entrada = dictadoSintetico({
      actividades: TPS.slice(0, 1),
      comisiones: 2,
      corte: CORTE,
      ahora: new Date('2026-12-15T00:00:00Z'),
      alumnos: [alumno({ tp1: 'aprobada' }), alumno({ tp1: 'aprobada' }, { comision: 1 })],
    });
    // La comisión 2 tiene un corte anterior (más de 7 días antes de «hoy»).
    const vieja = entrada.filas.estados.find((e) => e.comision_id === 'com-0001');
    if (vieja !== undefined) vieja.fecha_corte = '2026-12-01T13:00:00.000Z';
    const fresca = entrada.filas.estados.find((e) => e.comision_id === 'com-0000');
    if (fresca !== undefined) fresca.fecha_corte = '2026-12-14T13:00:00.000Z';
    const r = unico(calcularDictado(prepararDictado(entrada), escenario({ fechas: ['2026-12-20'], exigencia: { tipo: 'cantidad', n: 1 }, ...MANUAL(0, 0, 1) })));
    expect(r.filas.map((f) => f.excluida)).toEqual([null, 'desactualizada']);
    expect(r.total.comisiones).toBe(1);
    expect(r.total.comisionesExcluidas).toBe(1);
    expect(r.total.base).toBe(1);
  });

  it('la exigencia mayor a los TP disponibles no habilita a nadie y se avisa', () => {
    const prep = prepararDictado(dictadoDeMano());
    const r = unico(calcularDictado(prep, escenario({ exigencia: { tipo: 'cantidad', n: 9 }, ...MANUAL(1, 1, 1) })));
    expect(r.exigenciaSuperaDisponibles).toBe(true);
    expect(r.total.hoy).toBe(0);
    expect(r.total.proyectado?.central).toBe(0);
  });

  it('el rango usa la peor y la mejor semana', () => {
    // Semana 1: todos entregan y aprueban; semana 2: casi nadie.
    const entrada = dictadoSintetico({
      actividades: [
        { clave: 'tp1', vence: '2026-11-03T02:59:00.000Z' },
        { clave: 'tp2', vence: '2026-11-10T02:59:00.000Z' },
        { clave: 'tp3', vence: '2026-12-08T02:59:00.000Z' },
      ],
      comisiones: 1,
      corte: CORTE,
      alumnos: Array.from({ length: 12 }, (_x, i) => alumno(i < 11 ? { tp1: 'aprobada', tp2: 'sin_entrega' } : { tp1: 'aprobada', tp2: 'aprobada' })),
    });
    const r = calcularDictado(prepararDictado(entrada), escenario({ ventana: 'todo', exigencia: { tipo: 'cantidad', n: 3 } }));
    const f = unico(r);
    expect(r.supuestos?.hayRango).toBe(true);
    expect(f.total.proyectado).not.toBeNull();
    expect((f.total.proyectado?.max ?? 0) - (f.total.proyectado?.min ?? 0)).toBeGreaterThan(0);
  });

  it('es determinista', () => {
    const prep = prepararDictado(entradaDelSeed(leerSeed(), 'PROG1'));
    const a = JSON.stringify(calcularDictado(prep, escenario({ fechas: ['2026-12-05', '2026-12-12'] })));
    const b = JSON.stringify(calcularDictado(prep, escenario({ fechas: ['2026-12-05', '2026-12-12'] })));
    expect(a).toBe(b);
  });
});

describe('escenario en la URL', () => {
  it('ida y vuelta', () => {
    const e = escenario({
      materia: 'PROG1',
      fechas: ['2026-12-05', '2026-12-12'],
      exigencia: { tipo: 'cantidad', n: 5 },
      criterio: 'aprobado_o_entregado',
      base: 'activos',
      ventana: 'manual',
      manual: { aTiempo: 0.8, tardia: 0.2, aprobacion: 0.9 },
    });
    const crudos = escribirEscenario(e);
    const otra = leerEscenario(crudos, '2026-11-21');
    expect(otra).toEqual(e);
    const claves = escribirEscenario({ ...e, exigencia: { tipo: 'claves', claves: ['tp_u1', 'tp_u2'] } });
    expect(leerEscenario(claves, '2026-11-21').exigencia).toEqual({ tipo: 'claves', claves: ['tp_u1', 'tp_u2'] });
  });

  it('lo inválido cae a los valores por omisión y se limita a 3 fechas', () => {
    const e = leerEscenario(leerParametros('?f=2026-13-45,hola,2026-12-01,2026-12-02,2026-12-03,2026-12-04&n=-2&c=xx&b=nada&v=9s&t=1,2'), '2026-11-21');
    expect(e.fechas).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(e.exigencia).toBeNull();
    expect(e.criterio).toBe('aprobado');
    expect(e.base).toBe('matriculados');
    expect(e.ventana).toBe('4s');
    expect(leerEscenario(leerParametros(''), '2026-11-21').fechas).toEqual(['2026-12-05']);
  });

  it('no escribe los valores por omisión ni pisa otros parámetros', () => {
    const crudos = escribirEscenario(escenario({ fechas: ['2026-12-05'] }), new Map([['carrera', 'TUP']]));
    expect([...crudos.keys()].sort()).toEqual(['carrera', 'f']);
  });
});

describe('rendimiento', () => {
  function aleatorio(semilla: number): () => number {
    let s = semilla;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it('un dictado de 20 comisiones y 500 alumnos se calcula en menos de 300 ms (mejor de 3)', () => {
    const azar = aleatorio(7);
    const situaciones: Situacion[] = ['aprobada', 'aprobada', 'aprobada_tarde', 'desaprobada', 'pendiente', 'borrador', 'sin_entrega'];
    const actividades = Array.from({ length: 10 }, (_x, i) => ({ clave: `tp${String(i + 1)}`, vence: new Date(Date.UTC(2026, 8, 20 + i * 7, 2, 59)).toISOString() }));
    const alumnos: AlumnoSintetico[] = Array.from({ length: 500 }, (_x, i) => ({
      comision: i % 20,
      clasificacion: (['activo', 'activo', 'en_riesgo', 'inactivo'] as const)[Math.floor(azar() * 4)] ?? 'activo',
      resultados: Object.fromEntries(actividades.map((a) => [a.clave, situaciones[Math.floor(azar() * situaciones.length)] ?? 'sin_entrega'])),
    }));
    const entrada = dictadoSintetico({ actividades, comisiones: 20, alumnos, corte: '2026-11-20T13:00:00.000Z' });
    const e = escenario({ fechas: ['2026-12-05', '2026-12-12', '2026-12-19'], exigencia: { tipo: 'cantidad', n: 6 }, criterio: 'aprobado_o_entregado' });
    let mejor = Infinity;
    for (let intento = 0; intento < 3; intento += 1) {
      const t0 = performance.now();
      const r = calcularDictado(prepararDictado(entrada), e);
      mejor = Math.min(mejor, performance.now() - t0);
      expect(r.fechas).toHaveLength(3);
      expect(r.fechas[0]?.total.base).toBe(500);
    }
    expect(mejor).toBeLessThan(300);
  });
});
