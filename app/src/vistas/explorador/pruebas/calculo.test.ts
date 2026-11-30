import { describe, expect, it } from 'vitest';

import { CLAVE_INTERNA, SIN_DATO } from '../fuentes/tipos';
import type { FilaPlana } from '../fuentes/tipos';
import { calcularPivot, crearConjuntoDeFuente } from '../pivot/calcular';
import type { ResultadoPivot } from '../pivot/calcular';
import { configVacia } from '../pivot/config';
import type { ConfigPivot } from '../pivot/config';
import { formatearValor } from '../pivot/formato';

function fila(comision: string, tipo: string, nota: number | null, k: number, extra: Partial<FilaPlana> = {}): FilaPlana {
  return { [CLAVE_INTERNA]: k, comision, tipo_actividad: tipo, nota, es_entregada: nota === null ? 0 : 1, ...extra };
}

// A/tp: 10, 20, 60 (promedio 30, mediana 20) · A/parcial: sin nota · B/tp: 30 · B/parcial: 50, 70, 90
const FILAS: FilaPlana[] = [
  fila('A', 'tp', 10, 1),
  fila('A', 'tp', 20, 2),
  fila('A', 'parcial', null, 1),
  fila('A', 'tp', 60, 1),
  fila('B', 'tp', 30, 3),
  fila('B', 'parcial', 50, 3),
  fila('B', 'parcial', 70, 4),
  fila('B', 'parcial', 90, 5),
];

function tabla(cambios: Partial<ConfigPivot>, filas: FilaPlana[] = FILAS): ResultadoPivot {
  const config: ConfigPivot = { ...configVacia('resultados'), filas: ['comision'], columnas: ['tipo_actividad'], ...cambios };
  return calcularPivot(crearConjuntoDeFuente(filas), config);
}

/** Valor de la celda de una fila y una columna (por su ruta). */
function celda(r: ResultadoPivot, fila: string, columna: string | null, medida = 0): number | null {
  const f = r.filas.find((x) => x.id === fila);
  const i = r.columnas.findIndex((c) => (columna === null ? c.total : !c.total && c.ruta.join('|') === columna) && c.medida === medida);
  if (f === undefined || i === -1) throw new Error(`No existe la celda ${fila} / ${String(columna)}`);
  return f.celdas[i] ?? null;
}

describe('tabla dinámica: cálculo contra valores hechos a mano', () => {
  it('conteo por fila y columna con totales', () => {
    const r = tabla({ medidas: [{ tipo: 'conteo' }] });
    expect(r.columnas.filter((c) => !c.total).map((c) => c.ruta[0])).toEqual(['tp', 'parcial']);
    expect(r.filas.map((f) => f.etiqueta)).toEqual(['A', 'B', 'Total']);
    expect(celda(r, 'dato:A', 'tp')).toBe(3);
    expect(celda(r, 'dato:A', 'parcial')).toBe(1);
    expect(celda(r, 'dato:B', 'tp')).toBe(1);
    expect(celda(r, 'dato:B', 'parcial')).toBe(3);
    expect(celda(r, 'dato:A', null)).toBe(4);
    expect(celda(r, 'total:', 'tp')).toBe(4);
    expect(celda(r, 'total:', null)).toBe(8);
    expect(r.filasEntrada).toBe(8);
  });

  it('el promedio y la mediana de los totales se recalculan sobre las filas, no sobre los promedios', () => {
    const prom = tabla({ medidas: [{ tipo: 'promedio', campo: 'nota' }] });
    expect(celda(prom, 'dato:A', 'tp')).toBeCloseTo(30);
    expect(celda(prom, 'dato:B', 'parcial')).toBeCloseTo(70);
    expect(celda(prom, 'dato:A', null)).toBeCloseTo(30);
    expect(celda(prom, 'dato:B', null)).toBeCloseTo(60);
    // 330 / 7: el promedio de los promedios de fila (45) sería incorrecto.
    expect(celda(prom, 'total:', null)).toBeCloseTo(330 / 7, 6);
    expect(celda(prom, 'total:', null)).not.toBeCloseTo(45);

    const med = tabla({ medidas: [{ tipo: 'mediana', campo: 'nota' }] });
    expect(celda(med, 'dato:A', null)).toBe(20);
    expect(celda(med, 'dato:B', null)).toBe(60);
    // Mediana de 10, 20, 30, 50, 60, 70, 90 = 50 (la mediana de las medianas, 40, sería incorrecta).
    expect(celda(med, 'total:', null)).toBe(50);
  });

  it('los nulos no entran al promedio y se informa cuántos se excluyeron; una celda sin valores queda sin dato', () => {
    const r = tabla({ medidas: [{ tipo: 'promedio', campo: 'nota' }] });
    expect(r.medidas[0]?.excluidos).toBe(1);
    expect(r.medidas[0]?.campo).toBe('Nota');
    expect(celda(r, 'dato:A', 'parcial')).toBeNull();
    expect(formatearValor(null, 'decimal', configVacia().opciones)).toBe('—');
  });

  it('mínimo, máximo y suma', () => {
    const r = tabla({
      medidas: [
        { tipo: 'minimo', campo: 'nota' },
        { tipo: 'maximo', campo: 'nota' },
        { tipo: 'suma', campo: 'nota' },
      ],
    });
    expect(celda(r, 'dato:A', 'tp', 0)).toBe(10);
    expect(celda(r, 'dato:A', 'tp', 1)).toBe(60);
    expect(celda(r, 'dato:A', 'tp', 2)).toBe(90);
    expect(celda(r, 'total:', null, 2)).toBe(330);
  });

  it('alumnos distintos cuenta inscripciones, no filas', () => {
    const r = tabla({ medidas: [{ tipo: 'distintos' }] });
    expect(celda(r, 'dato:A', 'tp')).toBe(2); // k1 y k2 (k1 aparece dos veces)
    expect(celda(r, 'dato:A', null)).toBe(2);
    expect(celda(r, 'total:', null)).toBe(5);
  });

  it('el porcentaje respeta la base: fila, columna o general', () => {
    const fila_ = tabla({ medidas: [{ tipo: 'porcentaje', base: 'fila' }] });
    expect(celda(fila_, 'dato:A', 'tp')).toBe(75);
    expect(celda(fila_, 'dato:A', 'parcial')).toBe(25);
    expect(celda(fila_, 'dato:B', 'tp')).toBe(25);
    // Cada fila suma 100 entre sus columnas.
    for (const id of ['dato:A', 'dato:B']) {
      expect((celda(fila_, id, 'tp') ?? 0) + (celda(fila_, id, 'parcial') ?? 0)).toBeCloseTo(100);
      expect(celda(fila_, id, null)).toBe(100);
    }
    const col = tabla({ medidas: [{ tipo: 'porcentaje', base: 'columna' }] });
    expect(celda(col, 'dato:A', 'tp')).toBe(75);
    expect(celda(col, 'dato:B', 'tp')).toBe(25);
    expect(celda(col, 'total:', 'tp')).toBe(100);
    const gen = tabla({ medidas: [{ tipo: 'porcentaje', base: 'general' }] });
    expect(celda(gen, 'dato:A', 'tp')).toBe(37.5);
    expect(celda(gen, 'total:', null)).toBe(100);
  });

  it('un campo de fracción (0/1) se promedia como porcentaje y se suma como cantidad', () => {
    const r = tabla({ medidas: [{ tipo: 'promedio', campo: 'es_entregada' }, { tipo: 'suma', campo: 'es_entregada' }] });
    // A/tp: 3 de 3 entregadas; A/parcial: 0 de 1.
    expect(celda(r, 'dato:A', 'tp', 0)).toBe(100);
    expect(celda(r, 'dato:A', 'parcial', 0)).toBe(0);
    expect(celda(r, 'dato:A', null, 0)).toBe(75);
    expect(r.medidas[0]?.formato).toBe('porcentaje');
    expect(r.medidas[0]?.etiqueta).toBe('% entregadas');
    expect(celda(r, 'dato:A', null, 1)).toBe(3);
    expect(r.medidas[1]?.formato).toBe('entero');
  });

  it('subtotales por grupo, grupos contraídos y total general', () => {
    const base = { filas: ['comision', 'tipo_actividad'], columnas: [], medidas: [{ tipo: 'conteo' as const }] };
    const r = tabla({ ...base, totales: { totales: true, subtotales: true } });
    expect(r.filas.map((f) => `${f.tipo}:${f.etiqueta}`)).toEqual([
      'dato:tp',
      'dato:parcial',
      'subtotal:Subtotal A',
      'dato:tp',
      'dato:parcial',
      'subtotal:Subtotal B',
      'total:Total',
    ]);
    expect(r.filas.map((f) => f.celdas[0])).toEqual([3, 1, 4, 1, 3, 4, 8]);

    const contraido = tabla({ ...base, totales: { totales: true, subtotales: true }, colapsados: [['A']] });
    expect(contraido.filas.map((f) => `${f.tipo}:${f.etiqueta}`)).toEqual([
      'colapsada:A',
      'dato:tp',
      'dato:parcial',
      'subtotal:Subtotal B',
      'total:Total',
    ]);
    expect(contraido.filas[0]?.celdas[0]).toBe(4);

    const sinSubtotales = tabla({ ...base, totales: { totales: false, subtotales: false } });
    expect(sinSubtotales.filas.map((f) => f.tipo)).toEqual(['dato', 'dato', 'dato', 'dato']);
  });

  it('sin columnas hay una sola columna por medida; sin filas, una fila de totales', () => {
    const sinColumnas = tabla({ columnas: [], medidas: [{ tipo: 'conteo' }, { tipo: 'promedio', campo: 'nota' }] });
    expect(sinColumnas.columnas).toHaveLength(2);
    expect(sinColumnas.columnas.every((c) => !c.total)).toBe(true);
    expect(sinColumnas.filas.find((f) => f.id === 'dato:A')?.celdas[0]).toBe(4);

    const sinFilas = tabla({ filas: [], columnas: ['comision'], medidas: [{ tipo: 'conteo' }] });
    expect(sinFilas.filas).toHaveLength(1);
    expect(sinFilas.filas[0]?.celdas.slice(0, 2)).toEqual([4, 4]);
    expect(sinFilas.filas[0]?.celdas[2]).toBe(8);

    const nada = tabla({ filas: [], columnas: [], medidas: [{ tipo: 'conteo' }] });
    expect(nada.filas[0]?.celdas).toEqual([8]);
  });

  it('orden por etiqueta (por omisión) y por valor dentro de cada grupo, en los dos sentidos', () => {
    const porValor = tabla({
      columnas: [],
      medidas: [{ tipo: 'promedio', campo: 'nota' }],
      orden: { por: 'valor', direccion: 'desc', medida: 0, columna: null },
    });
    expect(porValor.filas.filter((f) => f.tipo === 'dato').map((f) => f.etiqueta)).toEqual(['B', 'A']);
    const ascendente = tabla({
      columnas: [],
      medidas: [{ tipo: 'promedio', campo: 'nota' }],
      orden: { por: 'valor', direccion: 'asc', medida: 0, columna: null },
    });
    expect(ascendente.filas.filter((f) => f.tipo === 'dato').map((f) => f.etiqueta)).toEqual(['A', 'B']);

    // Dentro de cada comisión, los tipos se ordenan por su propio valor.
    const anidado = tabla({
      filas: ['comision', 'tipo_actividad'],
      columnas: [],
      medidas: [{ tipo: 'maximo', campo: 'nota' }],
      orden: { por: 'valor', direccion: 'desc', medida: 0, columna: null },
    });
    expect(anidado.filas.filter((f) => f.tipo === 'dato').map((f) => f.ruta.join('/'))).toEqual(['B/parcial', 'B/tp', 'A/tp', 'A/parcial']);
  });

  it('filtros por valores y por rango se combinan con los predicados globales', () => {
    const soloTp = tabla({ filtros: [{ campo: 'tipo_actividad', tipo: 'valores', valores: ['tp'] }], medidas: [{ tipo: 'conteo' }] });
    expect(soloTp.columnas.filter((c) => !c.total)).toHaveLength(1);
    expect(soloTp.filasEntrada).toBe(4);
    expect(celda(soloTp, 'total:', null)).toBe(4);

    const rango = tabla({ filtros: [{ campo: 'nota', tipo: 'rango', desde: 50, hasta: 70 }], medidas: [{ tipo: 'conteo' }] });
    expect(rango.filasEntrada).toBe(3); // 50, 60 y 70

    const conGlobal = calcularPivot(
      crearConjuntoDeFuente(FILAS),
      { ...configVacia('resultados'), filas: ['comision'], medidas: [{ tipo: 'conteo' }] },
      { extra: [{ dimension: 'comision', en: ['B'] }] },
    );
    expect(conGlobal.filas.map((f) => f.etiqueta)).toEqual(['B', 'Total']);
  });

  it('el periodo relativo se resuelve con el periodo vigente', () => {
    const filas = [fila('A', 'tp', 1, 1, { periodo: '2026-1C' }), fila('A', 'tp', 2, 2, { periodo: '2026-2C' })];
    const config: ConfigPivot = {
      ...configVacia('resultados'),
      medidas: [{ tipo: 'suma', campo: 'nota' }],
      filtros: [{ campo: 'periodo', tipo: 'valores', valores: ['@periodo_actual'] }],
    };
    const conjunto = crearConjuntoDeFuente(filas);
    // La misma vista, abierta en otro periodo, muestra los datos del periodo vigente.
    expect(calcularPivot(conjunto, config, { periodoActual: '2026-2C' }).filas[0]?.celdas[0]).toBe(2);
    expect(calcularPivot(conjunto, config, { periodoActual: '2026-1C' }).filas[0]?.celdas[0]).toBe(1);
  });

  it('un valor faltante forma su propia categoría, al final', () => {
    const r = tabla({ columnas: [], medidas: [{ tipo: 'conteo' }] }, [fila(SIN_DATO, 'tp', 1, 1), fila('B', 'tp', 1, 2), fila('A', 'tp', 1, 3)]);
    expect(r.filas.map((f) => f.etiqueta)).toEqual(['A', 'B', SIN_DATO, 'Total']);
  });

  it('con una fuente vacía devuelve la tabla sin filas de datos', () => {
    const r = tabla({ medidas: [{ tipo: 'conteo' }] }, []);
    expect(r.filasEntrada).toBe(0);
    expect(r.filas.filter((f) => f.tipo === 'dato')).toHaveLength(0);
  });
});

describe('tabla dinámica: rendimiento', () => {
  it('100 000 filas: la tabla habitual se calcula en menos de 500 ms y la que lleva mediana en menos de 2 s', () => {
    const comisiones = Array.from({ length: 20 }, (_, i) => `PROG${String(1 + (i % 4))} · Comisión ${String(i + 1)}`);
    const tipos = ['tp', 'parcial', 'recuperatorio', 'tpi', 'cierre_unidad', 'cuestionario', 'otro'];
    const semanas = Array.from({ length: 16 }, (_, i) => `2026-W${String(30 + i)}`);
    const filas: FilaPlana[] = [];
    let semilla = 12345;
    const azar = (): number => {
      semilla = (semilla * 1_103_515_245 + 12_345) % 2_147_483_648;
      return semilla / 2_147_483_648;
    };
    for (let i = 0; i < 100_000; i++) {
      filas.push({
        [CLAVE_INTERNA]: i % 3000,
        comision: comisiones[i % comisiones.length] ?? '',
        tipo_actividad: tipos[Math.floor(azar() * tipos.length)] ?? '',
        semana_vencimiento: semanas[Math.floor(azar() * semanas.length)] ?? '',
        nota: azar() < 0.2 ? null : Math.round(azar() * 100),
        es_entregada: azar() < 0.7 ? 1 : 0,
      });
    }
    // Lo habitual: dos dimensiones de fila, una de columna, una medida, totales y subtotales.
    const habitual: ConfigPivot = {
        ...configVacia('resultados'),
        filas: ['comision', 'semana_vencimiento'],
        columnas: ['tipo_actividad'],
        medidas: [{ tipo: 'promedio', campo: 'nota' }],
        totales: { totales: true, subtotales: true },
    };
    // Lo más pesado: dos medidas, una de ellas la mediana (ordena los valores de cada grupo).
    const pesada: ConfigPivot = {
        ...configVacia('resultados'),
        filas: ['comision', 'semana_vencimiento'],
        columnas: ['tipo_actividad'],
        medidas: [{ tipo: 'promedio', campo: 'nota' }, { tipo: 'mediana', campo: 'nota' }],
        totales: { totales: true, subtotales: true },
    };
    const conjunto = crearConjuntoDeFuente(filas);
    const mejorDeTres = (config: ConfigPivot): number => {
      // La primera pasada indexa las dimensiones (una vez por fuente); se mide el mejor de tres cálculos.
      calcularPivot(conjunto, config);
      const tiempos: number[] = [];
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        const r = calcularPivot(conjunto, config);
        tiempos.push(performance.now() - t0);
        expect(r.filasEntrada).toBe(100_000);
      }
      return Math.min(...tiempos);
    };
    expect(mejorDeTres(habitual)).toBeLessThan(500);
    // La mediana no se recompone: vuelve a recorrer las filas de cada nivel. Con la máquina cargada se da más margen.
    expect(mejorDeTres(pesada)).toBeLessThan(2000);
  });
});
