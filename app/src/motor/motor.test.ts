import { describe, expect, it } from 'vitest';

import { crearConjunto, mediana } from './index';

interface Fila {
  comision: string;
  tipo: string;
  nota: number | null;
  entregada: boolean;
}

// Datos sintéticos con resultados conocidos.
const FILAS: Fila[] = [
  { comision: 'A', tipo: 'tp', nota: 6, entregada: true },
  { comision: 'A', tipo: 'tp', nota: 8, entregada: true },
  { comision: 'A', tipo: 'tp', nota: null, entregada: false },
  { comision: 'A', tipo: 'parcial', nota: 4, entregada: true },
  { comision: 'A', tipo: 'parcial', nota: 10, entregada: true },
  { comision: 'B', tipo: 'tp', nota: 5, entregada: true },
  { comision: 'B', tipo: 'parcial', nota: 7, entregada: true },
  { comision: 'B', tipo: 'parcial', nota: 7, entregada: true },
  { comision: 'B', tipo: 'parcial', nota: 9, entregada: false },
];

const valorDe = (
  r: ReturnType<ReturnType<typeof crearConjunto<Fila>>['agrupar']>,
  comision: string,
  medida: string,
  tipo?: string,
) => r.filas.find((f) => f.clave.comision === comision && (tipo === undefined || f.clave.tipo === tipo))?.valores[
  medida
];

describe('medidas incluidas', () => {
  const por = 'comision';

  it('conteo cuenta filas del grupo', () => {
    const r = crearConjunto(FILAS).agrupar({ por, medidas: [{ tipo: 'conteo' }] });
    expect(valorDe(r, 'A', 'conteo')).toBe(5);
    expect(valorDe(r, 'B', 'conteo')).toBe(4);
  });

  it('conteo con campo cuenta valores no nulos y descarta el resto', () => {
    const r = crearConjunto(FILAS).agrupar({ por, medidas: [{ tipo: 'conteo', campo: 'nota' }] });
    expect(valorDe(r, 'A', 'conteo_nota')).toBe(4);
    expect(r.descartadas.conteo_nota).toBe(1);
  });

  it('suma ignora nulos', () => {
    const r = crearConjunto(FILAS).agrupar({ por, medidas: [{ tipo: 'suma', campo: 'nota' }] });
    expect(valorDe(r, 'A', 'suma_nota')).toBe(28);
    expect(valorDe(r, 'B', 'suma_nota')).toBe(28);
  });

  it('promedio excluye nulos del denominador', () => {
    const r = crearConjunto(FILAS).agrupar({ por, medidas: [{ tipo: 'promedio', campo: 'nota' }] });
    expect(valorDe(r, 'A', 'promedio_nota')).toBe(7);
    expect(valorDe(r, 'B', 'promedio_nota')).toBe(7);
    expect(r.descartadas.promedio_nota).toBe(1);
  });

  it('mediana con cantidad impar y par, sin contar nulos', () => {
    const r = crearConjunto(FILAS).agrupar({ por, medidas: [{ tipo: 'mediana', campo: 'nota' }] });
    expect(valorDe(r, 'A', 'mediana_nota')).toBe(7); // 4,6,8,10
    expect(valorDe(r, 'B', 'mediana_nota')).toBe(7); // 5,7,7,9
    const impar = crearConjunto(FILAS.filter((f) => f.comision === 'B' && f.tipo === 'parcial')).agrupar({
      por: [],
      medidas: [{ tipo: 'mediana', campo: 'nota' }],
    });
    expect(impar.filas[0]?.valores.mediana_nota).toBe(7);
    expect(mediana([])).toBeNull();
    expect(mediana([1, 2, 3, 10])).toBe(2.5);
  });

  it('minimo y maximo', () => {
    const r = crearConjunto(FILAS).agrupar({
      por,
      medidas: [
        { tipo: 'minimo', campo: 'nota' },
        { tipo: 'maximo', campo: 'nota' },
      ],
    });
    expect(valorDe(r, 'A', 'minimo_nota')).toBe(4);
    expect(valorDe(r, 'A', 'maximo_nota')).toBe(10);
    expect(valorDe(r, 'B', 'minimo_nota')).toBe(5);
    expect(valorDe(r, 'B', 'maximo_nota')).toBe(9);
  });

  it('porcentaje de filas sobre el total con una dimensión', () => {
    const r = crearConjunto(FILAS).agrupar({ por, medidas: [{ tipo: 'porcentaje' }] });
    expect(valorDe(r, 'A', 'porcentaje')).toBeCloseTo((5 / 9) * 100, 10);
    expect(valorDe(r, 'B', 'porcentaje')).toBeCloseTo((4 / 9) * 100, 10);
  });

  it('porcentaje sobre el grupo padre con dos dimensiones suma 100 por padre', () => {
    const r = crearConjunto(FILAS).agrupar({
      por: ['comision', 'tipo'],
      medidas: [{ tipo: 'porcentaje' }, { tipo: 'porcentaje', campo: 'nota', nombre: 'pct_nota' }],
    });
    expect(valorDe(r, 'A', 'porcentaje', 'tp')).toBeCloseTo(60, 10);
    expect(valorDe(r, 'A', 'porcentaje', 'parcial')).toBeCloseTo(40, 10);
    expect(valorDe(r, 'B', 'porcentaje', 'tp')).toBeCloseTo(25, 10);
    expect(valorDe(r, 'B', 'porcentaje', 'parcial')).toBeCloseTo(75, 10);
    expect(valorDe(r, 'A', 'pct_nota', 'tp')).toBeCloseTo((14 / 28) * 100, 10);
    expect(valorDe(r, 'B', 'pct_nota', 'parcial')).toBeCloseTo((23 / 28) * 100, 10);
  });

  it('porcentaje con donde: entregas sobre el total del padre', () => {
    const r = crearConjunto(FILAS).agrupar({
      por: ['comision', 'tipo'],
      medidas: [{ tipo: 'porcentaje', donde: (f) => f.entregada, nombre: 'entregas' }],
    });
    // Comisión A: 4 entregadas (2 tp, 2 parcial) → 50 % / 50 %.
    expect(valorDe(r, 'A', 'entregas', 'tp')).toBeCloseTo(50, 10);
    expect(valorDe(r, 'A', 'entregas', 'parcial')).toBeCloseTo(50, 10);
  });

  it('donde acota la medida (conteo de entregadas)', () => {
    const r = crearConjunto(FILAS).agrupar({
      por,
      medidas: [{ tipo: 'conteo', donde: (f) => f.entregada, nombre: 'entregadas' }],
    });
    expect(valorDe(r, 'A', 'entregadas')).toBe(4);
    expect(valorDe(r, 'B', 'entregadas')).toBe(3);
  });

  it('medida personalizada recibe las filas del grupo', () => {
    const r = crearConjunto(FILAS).agrupar({
      por,
      medidas: [
        {
          nombre: 'tasa_entrega',
          reducir: (filas) => filas.filter((f) => f.entregada).length / filas.length,
        },
      ],
    });
    expect(valorDe(r, 'A', 'tasa_entrega')).toBeCloseTo(0.8, 10);
    expect(valorDe(r, 'B', 'tasa_entrega')).toBeCloseTo(0.75, 10);
  });

  it('rechaza nombres de medida repetidos y medidas sin campo', () => {
    const c = crearConjunto(FILAS);
    expect(() => c.agrupar({ por: 'comision', medidas: [{ tipo: 'conteo' }, { tipo: 'conteo' }] })).toThrow(/repetidos/);
    expect(() => c.agrupar({ por: 'comision', medidas: [{ tipo: 'suma' }] })).toThrow(/campo/);
  });
});

describe('nulos y grupos vacíos', () => {
  it('un grupo sin valores válidos da null (conteo da 0) y lo informa', () => {
    const filas = [
      { g: 'x', v: null },
      { g: 'x', v: undefined },
      { g: 'y', v: 3 },
    ];
    const r = crearConjunto(filas).agrupar({
      por: 'g',
      medidas: [
        { tipo: 'suma', campo: 'v' },
        { tipo: 'promedio', campo: 'v' },
        { tipo: 'mediana', campo: 'v' },
        { tipo: 'minimo', campo: 'v' },
        { tipo: 'maximo', campo: 'v' },
        { tipo: 'conteo', campo: 'v' },
      ],
    });
    const x = r.filas.find((f) => f.clave.g === 'x');
    expect(x?.valores).toEqual({
      suma_v: null,
      promedio_v: null,
      mediana_v: null,
      minimo_v: null,
      maximo_v: null,
      conteo_v: 0,
    });
    expect(x?.filas).toBe(2);
    expect(r.descartadas.suma_v).toBe(2);
  });

  it('valores no numéricos (texto, NaN, Infinity) se descartan', () => {
    const r = crearConjunto([{ v: 1 }, { v: '2' }, { v: Number.NaN }, { v: Infinity }, { v: 5 }]).agrupar({
      por: [],
      medidas: [{ tipo: 'suma', campo: 'v' }],
    });
    expect(r.filas[0]?.valores.suma_v).toBe(6);
    expect(r.descartadas.suma_v).toBe(3);
  });

  it('no inventa grupos vacíos: solo combinaciones con filas', () => {
    const r = crearConjunto(FILAS)
      .filtrar([{ dimension: 'comision', en: ['B'] }, (f) => f.tipo === 'tp' || f.nota === 7])
      .agrupar({ por: ['comision', 'tipo'], medidas: [{ tipo: 'conteo' }] });
    expect(r.filas.map((f) => `${String(f.clave.comision)}/${String(f.clave.tipo)}`)).toEqual(['B/parcial', 'B/tp']);
  });

  it('conjunto vacío: sin grupos, o un total con por: []', () => {
    const vacio = crearConjunto(FILAS).filtrar((f) => f.nota === 99);
    expect(vacio.tamano).toBe(0);
    expect(vacio.agrupar({ por: 'comision', medidas: [{ tipo: 'conteo' }] }).filas).toEqual([]);
    const total = vacio.agrupar({
      por: [],
      medidas: [{ tipo: 'conteo' }, { tipo: 'promedio', campo: 'nota' }, { tipo: 'porcentaje' }],
    });
    expect(total.filas).toHaveLength(1);
    expect(total.filas[0]?.valores).toEqual({ conteo: 0, promedio_nota: null, porcentaje: null });
    expect(crearConjunto([]).agrupar({ por: 'x', medidas: [] }).filas).toEqual([]);
  });

  it('dimensión nula forma su propio grupo, al final', () => {
    const r = crearConjunto([{ d: 'b' }, { d: null }, { d: 'a' }, {}]).agrupar({
      por: 'd',
      medidas: [{ tipo: 'conteo' }],
    });
    expect(r.filas.map((f) => [f.clave.d, f.valores.conteo])).toEqual([
      ['a', 1],
      ['b', 1],
      [null, 2],
    ]);
  });
});

describe('filtrado y dimensiones', () => {
  it('filtrar por función y por dimensión, encadenable y sin mutar el original', () => {
    const base = crearConjunto(FILAS);
    const b = base.filtrar({ dimension: 'comision', en: ['B'] });
    const bParcial = b.filtrar([(f) => f.tipo === 'parcial']);
    expect(base.tamano).toBe(9);
    expect(b.tamano).toBe(4);
    expect(bParcial.tamano).toBe(3);
    expect(bParcial.filas().map((f) => f.nota)).toEqual([7, 7, 9]);
    expect(bParcial.agrupar({ por: [], medidas: [{ tipo: 'promedio', campo: 'nota' }] }).filas[0]?.valores.promedio_nota).toBeCloseTo(23 / 3, 10);
  });

  it('un predicado de dimensión con valores inexistentes o vacío no deja filas', () => {
    const c = crearConjunto(FILAS);
    expect(c.filtrar({ dimension: 'comision', en: ['Z'] }).tamano).toBe(0);
    expect(c.filtrar({ dimension: 'comision', en: [] }).tamano).toBe(0);
    expect(c.filtrar([]).tamano).toBe(9);
  });

  it('dimensiones derivadas y categorias()', () => {
    const c = crearConjunto(FILAS, { dimensiones: { aprobada: (f) => (f.nota ?? 0) >= 6 } });
    const r = c.agrupar({ por: 'aprobada', medidas: [{ tipo: 'conteo' }] });
    expect(r.filas.map((f) => [f.clave.aprobada, f.valores.conteo])).toEqual([
      [false, 3],
      [true, 6],
    ]);
    expect(c.categorias('comision')).toEqual(['A', 'B']);
    expect(c.filtrar((f) => f.comision === 'B').categorias('tipo')).toEqual(['parcial', 'tp']);
  });

  it('las dimensiones numéricas se ordenan como números', () => {
    const r = crearConjunto([{ s: 10 }, { s: 2 }, { s: 1 }]).agrupar({ por: 's', medidas: [{ tipo: 'conteo' }] });
    expect(r.filas.map((f) => f.clave.s)).toEqual([1, 2, 10]);
  });

  it('informa las filas de entrada', () => {
    const r = crearConjunto(FILAS).filtrar({ dimension: 'comision', en: ['A'] }).agrupar({ por: 'tipo', medidas: [{ tipo: 'conteo' }] });
    expect(r.filasEntrada).toBe(5);
  });
});

describe('rendimiento', () => {
  it('filtra y agrupa 15 000 filas en menos de 100 ms', () => {
    const comisiones = Array.from({ length: 15 }, (_, i) => `C${String(i)}`);
    const tipos = ['tp', 'parcial', 'foro', 'quiz'];
    const filas: Fila[] = Array.from({ length: 15_000 }, (_, i) => ({
      comision: comisiones[i % comisiones.length] ?? "",
      tipo: tipos[i % tipos.length] ?? "",
      nota: i % 11 === 0 ? null : (i * 7) % 11,
      entregada: i % 5 !== 0,
    }));
    const medir = (): number => {
      const t0 = performance.now();
      crearConjunto(filas)
        .filtrar([{ dimension: 'tipo', en: ['tp', 'parcial', 'foro'] }, (f) => f.entregada])
        .agrupar({
          por: ['comision', 'tipo'],
          medidas: [
            { tipo: 'conteo' },
            { tipo: 'promedio', campo: 'nota' },
            { tipo: 'mediana', campo: 'nota' },
            { tipo: 'porcentaje' },
          ],
        });
      return performance.now() - t0;
    };
    medir(); // calentamiento del JIT
    // Reintentos: un pico de CPU de la máquina no debe volver intermitente la prueba.
    let mejor = Infinity;
    for (let intento = 0; intento < 5 && mejor >= 100; intento++) mejor = Math.min(mejor, medir());
    console.info(`motor: 15 000 filas en ${mejor.toFixed(1)} ms`);
    expect(mejor).toBeLessThan(100);
  });
});
